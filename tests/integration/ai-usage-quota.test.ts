/**
 * Integration — the AIUsage ledger finally has its writer, and the gate
 * really refuses (wave 0.27.0-C; the audit found the table with ZERO writers
 * and the cap column dead). Pinned against the REAL database:
 *  1. recordAiUsage upserts one row per user × UTC month, incrementing;
 *  2. tokens accumulate only when the provider reports them;
 *  3. getUserQuotaState enforces the exact boundary (used < cap allowed,
 *     used ≥ cap refused) and 0 = uncapped;
 *  4. runModelJson refuses a capped-out user with kind "user_quota" BEFORE
 *     any provider attempt (no binding exists in vitest — an uncapped user
 *     still gets the honest no_binding, unchanged).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { ZodType } from "zod";
import { z } from "zod";
import { currentPeriod, recordAiUsage, getUserQuotaState } from "@/lib/ai/quota";
import { runModelJson } from "@/lib/ai/run";
import type { LlmMessage } from "@/lib/ai/helpers";

const stamp = Date.now();
let userA: { id: string };
let userB: { id: string };
let userC: { id: string };

const schema: ZodType<{ answer: string }> = z.object({ answer: z.string() });
const messages: LlmMessage[] = [{ role: "user" as const, content: "سؤال آزمون" }];

beforeAll(async () => {
  userA = await db.user.create({
    data: { email: `quota-a-${stamp}@focusos.local`, name: "Quota A", passwordHash: "x" },
  });
  userB = await db.user.create({
    data: { email: `quota-b-${stamp}@focusos.local`, name: "Quota B", passwordHash: "x" },
  });
  userC = await db.user.create({
    data: { email: `quota-c-${stamp}@focusos.local`, name: "Quota C", passwordHash: "x" },
  });
});

describe("AIUsage ledger writes (the missing writer)", () => {
  it("the first outcome creates the monthly row, later ones increment", async () => {
    await recordAiUsage(userA.id, 100, 50);
    await recordAiUsage(userA.id, 30, 20);
    const row = await db.aIUsage.findUniqueOrThrow({
      where: { userId_period: { userId: userA.id, period: currentPeriod() } },
    });
    expect(row.requestCount).toBe(2);
    expect(row.tokensIn).toBe(130);
    expect(row.tokensOut).toBe(70);
  });

  it("null token reports accumulate as zeros, never NaN", async () => {
    await recordAiUsage(userB.id, null, null);
    const row = await db.aIUsage.findUniqueOrThrow({
      where: { userId_period: { userId: userB.id, period: currentPeriod() } },
    });
    expect(row.requestCount).toBe(1);
    expect(row.tokensIn).toBe(0);
    expect(row.tokensOut).toBe(0);
  });

  it("users never share a ledger row", async () => {
    await recordAiUsage(userA.id, 10, 10);
    const rows = await db.aIUsage.findMany({ where: { userId: { in: [userA.id, userB.id] } } });
    expect(rows.length).toBe(2);
    for (const row of rows) {
      expect(row.userId).toBeTruthy();
    }
  });
});

describe("the cap gate (boundary + enforcement)", () => {
  it("0 = uncapped: the honest default for every existing account", async () => {
    const state = await getUserQuotaState(userA.id);
    expect(state.uncapped).toBe(true);
    expect(state.allowed).toBe(true);
  });

  it("a positive cap enforces the exact boundary", async () => {
    // A FRESH user — the ledger rows of the earlier describes stay untouched.
    await db.userSettings.upsert({
      where: { userId: userC.id },
      create: { userId: userC.id, aiMonthlyRequestCap: 2 },
      update: { aiMonthlyRequestCap: 2 },
    });
    // 1 used → allowed; 2 used → refused.
    await recordAiUsage(userC.id, null, null);
    const first = await getUserQuotaState(userC.id);
    expect(first.used).toBe(1);
    expect(first.allowed).toBe(true);
    await recordAiUsage(userC.id, null, null);
    const second = await getUserQuotaState(userC.id);
    expect(second.used).toBe(2);
    expect(second.allowed).toBe(false);
    expect(second.uncapped).toBe(false);
  });

  it("runModelJson refuses a capped-out user with kind user_quota — zero provider attempts", async () => {
    const result = await runModelJson(messages, schema, {
      endpoint: "test",
      userId: userC.id,
    });
    expect("failure" in result && result.failure.kind === "user_quota").toBe(true);
    if ("failure" in result) {
      expect(result.failure.detail).toContain("monthly cap 2");
    }
  });

  it("an uncapped user without any binding still gets the honest no_binding", async () => {
    const result = await runModelJson(messages, schema, {
      endpoint: "test",
      userId: userA.id,
    });
    expect("failure" in result && result.failure.kind === "no_binding").toBe(true);
  });

  it("a cap reduction re-arms the gate immediately (the state is read live)", async () => {
    await db.userSettings.upsert({
      where: { userId: userA.id },
      create: { userId: userA.id, aiMonthlyRequestCap: 1 },
      update: { aiMonthlyRequestCap: 1 },
    });
    await recordAiUsage(userA.id, null, null);
    const state = await getUserQuotaState(userA.id);
    expect(state.allowed).toBe(false);
    // The gate reflects it in the runner too.
    const result = await runModelJson(messages, schema, {
      endpoint: "test",
      userId: userA.id,
    });
    expect("failure" in result && result.failure.kind === "user_quota").toBe(true);
    await db.userSettings.update({ where: { userId: userA.id }, data: { aiMonthlyRequestCap: 0 } });
    const reopened = await getUserQuotaState(userA.id);
    expect(reopened.allowed).toBe(true);
  });
});
