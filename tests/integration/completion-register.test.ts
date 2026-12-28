/**
 * Integration — the Completion Guardian's register (P2, wave 0.34.0).
 *
 * Honesty pins:
 * - the register is DERIVED from real rows through the REAL engines: the
 *   ladder items reuse computeRevenueVerification, the escalation items
 *   reuse adaptiveSummary — the register is a mirror, not a second opinion;
 * - ownership: user B's register never contains user A's open loops;
 * - derivation: completing the real act (the same INVOICED row edited to
 *   ACTUAL/COMPLETED — the 0.30.0 same-row rule) makes the item vanish;
 *   there is no stored register to drift;
 * - the register is strictly read-only: every row's updatedAt and the
 *   table counts survive a getCompletionRegister call byte-for-byte;
 * - an empty user gets the honest empty register — zeros, not placeholders.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { getCompletionRegister } from "@/modules/completion/register";
import { RECEIVABLE_STALE_DAYS, DAY_MS } from "@/modules/completion/guardian";

let userA: { id: string };
let userB: { id: string };
const stamp = Date.now();
const NOW = new Date();
const staleOccurredAt = new Date(NOW.getTime() - (RECEIVABLE_STALE_DAYS + 10) * DAY_MS);
const pastDate = new Date(NOW.getTime() - 9 * DAY_MS);

async function makeUser(tag: string) {
  return db.user.create({
    data: {
      email: `completion-${stamp}-${tag}-${Math.floor(Math.random() * 10_000)}@focusos.local`,
      name: `Completion ${tag}`,
      passwordHash: await hashPassword("Password123"),
      settings: { create: {} },
    },
  });
}

beforeAll(async () => {
  userA = await makeUser("A");
  userB = await makeUser("B");

  // User A's open loops: a stale INVOICED payment attributed to a customer,
  // an overdue task on a project with a past-due milestone, a never-started
  // planned experiment, and an ACTED opportunity with zero evidence (L1).
  const project = await db.project.create({
    data: { userId: userA.id, title: `پروژهٔ نگهبان ${stamp}`, status: "ACTIVE", role: "MAIN" },
  });
  await db.financialTransaction.create({
    data: {
      userId: userA.id,
      type: "INCOME",
      kind: "INVOICED",
      status: "COMPLETED",
      amount: 1_200_000,
      currency: "TOMAN",
      occurredAt: staleOccurredAt,
      description: "فاکتور طراحی",
      projectId: project.id,
    },
  });
  await db.projectMilestone.create({
    data: { userId: userA.id, projectId: project.id, title: "تحویل نسخهٔ اول", dueDate: pastDate, status: "OPEN" },
  });
  await db.task.create({
    data: { userId: userA.id, projectId: project.id, title: "بازنویسی صفحهٔ فروش", dueDate: pastDate, status: "TODO" },
  });
  await db.experiment.create({
    data: {
      userId: userA.id,
      projectId: project.id,
      title: "آزمایش قیمت‌گذاری",
      status: "PLANNED",
      createdAt: new Date(NOW.getTime() - 40 * DAY_MS),
    },
  });
  await db.opportunity.create({
    data: { userId: userA.id, title: "فرصت بی‌شواهد", status: "ACTED" },
  });
});

describe("getCompletionRegister — دفتر ناتمام‌ها", () => {
  it("an empty user gets the honest empty register", async () => {
    const r = await getCompletionRegister(userB.id);
    expect(r.counts.total).toBe(0);
    expect(r.items).toEqual([]);
    expect(r.staleReceivablesMinorByCurrency).toEqual({});
  });

  it("derives user A's real open loops with real amounts and real links", async () => {
    const r = await getCompletionRegister(userA.id);
    const byId = new Map(r.items.map((i) => [i.id, i]));

    const invoice = byId.get("RECEIVABLE_STALE:" + (await staleTxId()));
    expect(invoice).toBeTruthy();
    expect(invoice!.amountMinor).toBe(1_200_000);
    expect(invoice!.severity).toBe("HIGH");
    expect(invoice!.detail).toContain("1200000");

    expect(byId.get("MILESTONE_OVERDUE:")).toBeUndefined(); // ids are row-specific — never a bare prefix
    expect(r.counts.byKind.MILESTONE_OVERDUE).toBe(1);
    expect(r.counts.byKind.TASK_OVERDUE).toBe(1);
    expect(r.counts.byKind.EXPERIMENT_PLANNED_STALE).toBe(1);
    expect(r.counts.byKind.LADDER_STALLED).toBe(1);
    const ladder = r.items.find((i) => i.kind === "LADDER_STALLED");
    expect(ladder!.detail).toContain("فرصت بی‌شواهد");
    expect(r.staleReceivablesMinorByCurrency.TOMAN).toBe(1_200_000);
  });

  it("ownership: none of user A's open loops ever leak into user B's register", async () => {
    const r = await getCompletionRegister(userB.id);
    expect(r.counts.total).toBe(0);
    expect(r.items.some((i) => i.detail.includes("فاکتور طراحی"))).toBe(false);
    expect(r.items.some((i) => i.detail.includes("فرصت بی‌شواهد"))).toBe(false);
  });

  it("derived, never stored: completing the real act (same row → ACTUAL/COMPLETED) removes the item", async () => {
    const txId = await staleTxId();
    const before = await getCompletionRegister(userA.id);
    expect(before.items.some((i) => i.id === `RECEIVABLE_STALE:${txId}`)).toBe(true);

    // The user's real completing act — edit the SAME row's kind/status
    // (the 0.30.0 rule), exactly as the finance UI does.
    await db.financialTransaction.update({
      where: { id: txId },
      data: { kind: "ACTUAL", status: "COMPLETED" },
    });

    const after = await getCompletionRegister(userA.id);
    expect(after.items.some((i) => i.id === `RECEIVABLE_STALE:${txId}`)).toBe(false);
    expect(after.staleReceivablesMinorByCurrency.TOMAN ?? 0).toBe(0);
    // the rest of the register is untouched — only the completed loop closed
    expect(after.counts.byKind.MILESTONE_OVERDUE).toBe(before.counts.byKind.MILESTONE_OVERDUE);
    expect(after.counts.byKind.TASK_OVERDUE).toBe(before.counts.byKind.TASK_OVERDUE);
  });

  it("strictly read-only: table counts and updatedAt survive a full register call", async () => {
    const countsBefore = {
      transactions: await db.financialTransaction.count({ where: { userId: userA.id } }),
      tasks: await db.task.count({ where: { userId: userA.id } }),
      milestones: await db.projectMilestone.count({ where: { userId: userA.id } }),
      experiments: await db.experiment.count({ where: { userId: userA.id } }),
      opportunities: await db.opportunity.count({ where: { userId: userA.id } }),
      attempts: await db.strategyAttempt.count({ where: { userId: userA.id } }),
      decisions: await db.adaptiveReviewDecision.count({ where: { userId: userA.id } }),
    };
    const txRows = await db.financialTransaction.findMany({ where: { userId: userA.id } });
    const taskRows = await db.task.findMany({ where: { userId: userA.id } });
    const updatedAts = {
      tx: txRows.map((r) => r.updatedAt.toISOString()).sort(),
      task: taskRows.map((r) => r.updatedAt.toISOString()).sort(),
    };

    await getCompletionRegister(userA.id);

    expect(await db.financialTransaction.count({ where: { userId: userA.id } })).toBe(countsBefore.transactions);
    expect(await db.task.count({ where: { userId: userA.id } })).toBe(countsBefore.tasks);
    expect(await db.projectMilestone.count({ where: { userId: userA.id } })).toBe(countsBefore.milestones);
    expect(await db.experiment.count({ where: { userId: userA.id } })).toBe(countsBefore.experiments);
    expect(await db.opportunity.count({ where: { userId: userA.id } })).toBe(countsBefore.opportunities);
    expect(await db.strategyAttempt.count({ where: { userId: userA.id } })).toBe(countsBefore.attempts);
    expect(await db.adaptiveReviewDecision.count({ where: { userId: userA.id } })).toBe(countsBefore.decisions);
    const txAfter = await db.financialTransaction.findMany({ where: { userId: userA.id } });
    const taskAfter = await db.task.findMany({ where: { userId: userA.id } });
    expect(txAfter.map((r) => r.updatedAt.toISOString()).sort()).toEqual(updatedAts.tx);
    expect(taskAfter.map((r) => r.updatedAt.toISOString()).sort()).toEqual(updatedAts.task);
  });

  it("reuses the REAL adaptive escalation: three failed strategies make the item appear", async () => {
    const project = await db.project.create({
      data: { userId: userB.id, title: `پروژهٔ escalate ${stamp}`, status: "ACTIVE", role: "MAIN" },
    });
    const task = await db.task.create({
      data: { userId: userB.id, projectId: project.id, title: "وظیفهٔ متوقف", status: "IN_PROGRESS" },
    });
    const strategyTitles = ["راهبرد شبکه‌های اجتماعی", "راهبرد ایمیل مستقیم", "راهبرد تماس تلفنی"];
    for (let i = 0; i < 3; i++) {
      await db.strategyAttempt.create({
        data: {
          userId: userB.id,
          taskId: task.id,
          projectId: project.id,
          strategyTitle: strategyTitles[i],
          strategyKey: `strategy-${stamp}-${i}`,
          hypothesis: "h",
          startedAt: new Date(NOW.getTime() - (10 - i) * DAY_MS),
          endedAt: new Date(NOW.getTime() - (9 - i) * DAY_MS),
          outcome: "FAILED",
          failureCategory: "EXECUTION_SLIPPED",
          failureReason: "r",
          failureConfidence: "LOW",
          failureTemporality: "TEMPORARY",
        },
      });
    }
    const r = await getCompletionRegister(userB.id);
    const item = r.items.find((i) => i.id === `ESCALATED_DECISION:${task.id}`);
    expect(item).toBeTruthy();
    expect(item!.severity).toBe("HIGH");
    expect(item!.detail).toContain("وظیفهٔ متوقف");
    expect(item!.detail).toContain("3 خوشهٔ شکست");
    expect(item!.href).toBe("/adaptive");
  });
});

async function staleTxId(): Promise<string> {
  const row = await db.financialTransaction.findFirst({
    where: { userId: userA.id, kind: "INVOICED" },
    select: { id: true },
  });
  return row!.id;
}
