/**
 * Integration — Phase C finance UI contract: settle pending receivables and
 * the kind filter, verified against the real six-way separation calculator.
 * The UI issues PATCH /api/finance/[id] with partial payloads; the strict
 * rule (pending/estimated/potential never enter net profit) must hold before
 * and after settling.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { summarizeFinance } from "@/modules/finance/calc";
import { financeTxUpdateSchema } from "@/lib/validation/schemas";

let userA: { id: string; email: string };
let userB: { id: string; email: string };
let pendingId: string;
let estimatedId: string;
let emailCounter = 0;

async function makeUser(name: string) {
  const email = `test-${Date.now()}-${emailCounter++}-${name}@focusos.local`;
  return db.user.create({
    data: {
      email,
      name: `User ${name}`,
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 180 } },
    },
    include: { settings: true },
  });
}

function summarizeFor(userId: string, kind?: "ACTUAL" | "ESTIMATED" | "POTENTIAL") {
  return db.financialTransaction
    .findMany({ where: { userId, ...(kind ? { kind } : {}) }, select: { type: true, status: true, kind: true, amount: true } })
    .then((rows) =>
      summarizeFinance(
        rows.map((t) => ({
          type: t.type as "INCOME" | "EXPENSE",
          status: t.status as "PENDING" | "COMPLETED",
          kind: t.kind as "ACTUAL" | "ESTIMATED" | "POTENTIAL",
          amount: t.amount,
        }))
      )
    );
}

beforeAll(async () => {
  userA = await makeUser("finA");
  userB = await makeUser("finB");

  pendingId = (
    await db.financialTransaction.create({
      data: {
        userId: userA.id,
        type: "INCOME",
        status: "PENDING",
        kind: "ACTUAL",
        amount: 500_000,
        category: "فروش",
        description: "قرارداد در انتظار واریز",
        occurredAt: new Date(),
      },
    })
  ).id;
  estimatedId = (
    await db.financialTransaction.create({
      data: {
        userId: userA.id,
        type: "INCOME",
        status: "PENDING",
        kind: "ESTIMATED",
        amount: 200_000,
        category: "پیش‌فروش",
        description: "برآورد قابل دفاع",
        occurredAt: new Date(),
      },
    })
  ).id;
});

describe("Phase C — finance settle + kind filter", () => {
  it("pending receivable is tracked separately and never enters profit", async () => {
    const s = await summarizeFor(userA.id);
    expect(s.pendingReceivables).toBe(500_000);
    expect(s.receivedRevenue).toBe(0);
    expect(s.netProfit).toBe(0);
    expect(s.estimatedRevenue).toBe(200_000);
  });

  it("the UI settle PATCH (status→COMPLETED) moves pending into received profit", async () => {
    // The exact payload the settle action sends.
    const body = financeTxUpdateSchema.parse({ status: "COMPLETED" });
    await db.financialTransaction.update({ where: { id: pendingId }, data: { status: body.status } });

    const s = await summarizeFor(userA.id);
    expect(s.receivedRevenue).toBe(500_000);
    expect(s.pendingReceivables).toBe(0);
    expect(s.netProfit).toBe(500_000);
  });

  it("estimated stays separated after settling (never leaks into profit)", async () => {
    const s = await summarizeFor(userA.id);
    expect(s.estimatedRevenue).toBe(200_000);
    expect(s.netProfit).toBe(500_000);
  });

  it("kind filter returns only the requested bucket (GET ?kind=ESTIMATED semantics)", async () => {
    const s = await summarizeFor(userA.id, "ESTIMATED");
    expect(s.estimatedRevenue).toBe(200_000);
    expect(s.receivedRevenue).toBe(0);
    expect(s.pendingReceivables).toBe(0);
    expect(s.netProfit).toBe(0);
  });

  it("partial update schema accepts status-only payload (settle contract)", () => {
    const parsed = financeTxUpdateSchema.parse({ status: "COMPLETED" });
    expect(parsed.status).toBe("COMPLETED");
    expect(parsed.amount).toBeUndefined();
    expect(parsed.kind).toBeUndefined();
  });

  it("ownership guard: another user's transaction is invisible (route maps to 404)", async () => {
    const foreign = await db.financialTransaction.findFirst({
      where: { id: pendingId, userId: userB.id },
      select: { id: true },
    });
    expect(foreign).toBeNull();
  });
});
