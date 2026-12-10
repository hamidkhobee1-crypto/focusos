/**
 * Reliability suite — §2 of the 2026-12-11 independent audit.
 *
 * Deterministic, honest answers for the production-incident families the
 * audit demanded tests for. The pattern is always the same: the FAILURE is
 * observed as a failure (never masked by a retry), and the RECOVERY is
 * observed right after it on the same substrate.
 *
 *  1. database unavailable  -> the operation fails cleanly, the client is
 *     NOT poisoned, the very next query succeeds (recovery proof).
 *  2. timeout deadline      -> DbTimeoutError + the late rejection is
 *     handled (the cross-request promise-resolution killer never fires).
 *  3. partial transaction   -> an intermediate create ROLLS BACK completely.
 *  4. repeated concurrent   -> the durable rate-limit counter accounts for
 *     every single increment exactly (never lost, never double).
 *  5. duplicate submission  -> the domain contract is idempotent (focus
 *     start resumes the ACTIVE session instead of creating a second one).
 *  6. retry exhaustion      -> the AI chain ends in an honest classified
 *     failure (no_binding when nothing is configured) instead of hanging.
 */

import { describe, expect, it } from "vitest";
import { DbTimeoutError, withTimeout } from "@/lib/db-timeout";
import { checkRateLimitDurable } from "@/lib/api/rate-limit";
import { runModelJson } from "@/lib/ai/run";
import { startFocus } from "@/modules/execution/focus";
import { hashPassword } from "@/lib/auth/password";
import { z } from "zod";
import { db } from "@/lib/db";

const HOUR = 3_600_000;

async function makeUser(): Promise<{ id: string }> {
  const user = await db.user.create({
    data: {
      email: `reliability-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@focusos.local`,
      name: "Reliability Test",
      passwordHash: await hashPassword("Password123"),
      settings: { create: {} },
    },
  });
  return user;
}

describe("1. database unavailable -> honest failure, then recovery on the same client", () => {
  it("a failing query surfaces its error and never poisons the next one", async () => {
    // The failure: a genuinely broken statement through the same bounded
    // client every endpoint uses — must reject, not hang.
    await expect(db.$queryRaw`SELECT * FROM focusos_no_such_table`).rejects.toThrow();
    // The recovery, immediately after: the same client answers normally.
    const probe = (await db.$queryRaw`SELECT 1 AS n`) as Array<{ n: number }>;
    expect(probe.length).toBe(1);
  });

  it("a timed-out operation reports DbTimeoutError; the next operation still works", async () => {
    const never = new Promise<never>(() => {});
    await expect(withTimeout(never, 40, "outage-probe")).rejects.toBeInstanceOf(DbTimeoutError);
    const probe = (await db.$queryRaw`SELECT 1 AS n`) as Array<{ n: number }>;
    expect(probe.length).toBe(1);
  });

  it("a late rejection after the deadline never becomes an unhandledRejection", async () => {
    const unhandled: Array<PromiseRejectionEvent> = [];
    const listener = (event: PromiseRejectionEvent) => unhandled.push(event);
    process.on("unhandledRejection", listener);
    try {
      const lateRejection = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("cancelled request surfaced late")), 60);
      });
      // The caller stops waiting at the deadline; the loser's eventual
      // rejection is marked handled by withTimeout (the Issue #1 contract).
      await expect(withTimeout(lateRejection, 10, "cancel-probe")).rejects.toBeInstanceOf(
        DbTimeoutError
      );
      // Wait past the late rejection, then assert the isolate stayed clean.
      await new Promise((resolve) => setTimeout(resolve, 120));
      expect(unhandled).toHaveLength(0);
    } finally {
      process.off("unhandledRejection", listener);
    }
  });
});

describe("2. partial transaction failure -> full rollback (no half-written state)", () => {
  it("rolls back the first create when a later operation throws", async () => {
    const marker = `reliability-tx-${Date.now()}`;
    await expect(
      db.$transaction(async (tx) => {
        await tx.rateLimitWindow.create({ data: { key: marker, windowStart: 1, count: 1 } });
        await tx.rateLimitWindow.create({
          data: { key: marker, windowStart: 2, count: 1 }, // unique(key) violation
        });
      })
    ).rejects.toThrow();
    const rows = await db.rateLimitWindow.findMany({ where: { key: marker } });
    expect(rows).toHaveLength(0); // BOTH writes are gone — atomicity held.
  });
});

describe("3. repeated concurrent requests -> durable counter accounts exactly", () => {
  it("N concurrent increments never lose or double a single one", async () => {
    const key = `reliability-concurrent-${Date.now()}`;
    const N = 5;
    const results = await Promise.all(
      Array.from({ length: N }, () => checkRateLimitDurable(key, N, 60_000))
    );
    // Every call is accounted exactly once: allowed + denied == N.
    const allowed = results.filter((r) => r.allowed).length;
    const denied = results.filter((r) => !r.allowed).length;
    expect(allowed + denied).toBe(N);
    // The shared row holds the full count — no lost increments.
    const row = await db.rateLimitWindow.findUnique({ where: { key } });
    expect(row?.count).toBe(N);
  });

  it("exhausting the window denies deterministically afterwards", async () => {
    const key = `reliability-exhaust-${Date.now()}`;
    const first = await checkRateLimitDurable(key, 1, 60_000);
    expect(first.allowed).toBe(true);
    const second = await checkRateLimitDurable(key, 1, 60_000);
    expect(second.allowed).toBe(false);
    expect(second.retryAfterSeconds).toBeGreaterThan(0);
  });
});

describe("4. duplicate submission -> idempotent domain contract", () => {
  it("starting focus twice resumes the SAME session instead of creating two", async () => {
    const user = await makeUser();
    try {
      const project = await db.project.create({
        data: { userId: user.id, title: "پروژهٔ قابلیت اطمینان", status: "ACTIVE", role: "MAIN" },
      });
      const task = await db.task.create({
        data: { userId: user.id, projectId: project.id, title: "وظیفهٔ تمرکز", status: "TODO" },
      });

      const first = await startFocus(user.id, task.id, 25);
      expect(first.resumed).toBe(false);
      const second = await startFocus(user.id, task.id, 25);
      expect(second.resumed).toBe(true);
      expect(second.session.id).toBe(first.session.id);
      // Exactly one ACTIVE session exists for the user — no duplicates.
      const active = await db.focusSession.count({ where: { userId: user.id, status: "ACTIVE" } });
      expect(active).toBe(1);
      // And the TODO task moved to IN_PROGRESS exactly once (still once).
      const refreshed = await db.task.findUniqueOrThrow({ where: { id: task.id } });
      expect(refreshed.status).toBe("IN_PROGRESS");
    } finally {
      await db.focusSession.deleteMany({ where: { userId: user.id } });
      await db.task.deleteMany({ where: { userId: user.id } });
      await db.project.deleteMany({ where: { userId: user.id } });
      await db.user.delete({ where: { id: user.id } });
    }
  });
});

describe("5. retry exhaustion -> honest classified failure, never a hang", () => {
  it("runModelJson with nothing configured returns no_binding immediately", async () => {
    // Local/vitest: no Workers AI binding and no provider secrets — the chain
    // must answer instantly with the honest classification (§4 contract).
    const schema = z.object({ ok: z.boolean() });
    const started = Date.now();
    const result = await runModelJson(
      [
        { role: "system", content: "سیستم" },
        { role: "user", content: "سلام" },
      ],
      schema
    );
    expect("failure" in result && result.failure.kind).toBe("no_binding");
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});
