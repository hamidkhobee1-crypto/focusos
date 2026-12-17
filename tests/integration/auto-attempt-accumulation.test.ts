/**
 * Integration — wave #84: «استفادهٔ واقعی از «اجرا و یادگیری» برای انباشت
 * دادهٔ حقیقی». The ledger now records REAL executions by itself: a genuine
 * task transition INTO IN_PROGRESS writes one factual auto attempt inside
 * the same transaction, and the accumulation is honest end-to-end:
 *
 *  1. the auto record's fields say exactly what happened (factual marker
 *     texts, no invented hypothesis, no measured outcome);
 *  2. the one-OPEN invariant holds idempotently across repeated starts;
 *  3. a deliberate strategy start SUPERSEDES the auto record honestly
 *     (UNRESOLVED + the supersede note) — the manual flow is never blocked;
 *  4. a deliberate open attempt still 409s a second deliberate start
 *     (wave-#82 rule untouched);
 *  5. auto/UNRESOLVED rows never count as failure — no avoid chip, no
 *     escalation, the caps stay exactly as wave-#82/#83 pinned them;
 *  6. weeklyLearning reports the real autoOpened count;
 *  7. the PATCH route wiring is pinned by source (the transition guard +
 *     the same transaction) and ownership stays on the route's own lookup;
 *  8. a too-short title is skipped honestly (the manual-start floor).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import {
  autoCloseForTask,
  ensureAutoOpenedAttempt,
  listAttempts,
  memoryAdviceForTasks,
  startAttempt,
  weeklyLearning,
} from "@/modules/execution/attempts";

const ROOT = resolve(__dirname, "../..");

let A: { id: string };

beforeAll(async () => {
  const stamp = Date.now();
  A = await db.user.create({
    data: {
      email: `auto-attempt-${stamp}@test.local`,
      name: "Auto Attempt User",
      passwordHash: await hashPassword(`auto-pass-${stamp}a1`),
    },
  });
});

async function makeTask(userId: string, title: string) {
  const project = await db.project.create({
    data: { userId, title: `پروژهٔ ${title}`, role: "MAIN", status: "ACTIVE" },
  });
  const task = await db.task.create({
    data: { userId, projectId: project.id, title, priority: "MEDIUM", status: "TODO" },
  });
  return { project, task };
}

describe("wave #84 — the real execution records itself (real DB)", () => {
  it("a real IN_PROGRESS start writes one factual auto attempt with honest fields", async () => {
    const { task } = await makeTask(A.id, "تماس با سه تأمین‌گر");
    const created = await db.$transaction((tx) =>
      ensureAutoOpenedAttempt(tx, A.id, task)
    );
    expect(created).toBe(true);

    const row = await db.strategyAttempt.findFirstOrThrow({
      where: { taskId: task.id, userId: A.id },
    });
    expect(row.autoOpened).toBe(true);
    expect(row.outcome).toBeNull();
    expect(row.strategyTitle).toBe("تماس با سه تأمین‌گر");
    expect(row.hypothesis).toContain("ثبت خودکار شروع واقعی");
    expect(row.approach).toContain("ثبت خودکار");
    expect(row.endedAt).toBeNull();
  });

  it("the one-OPEN invariant holds idempotently across repeated starts", async () => {
    const { task } = await makeTask(A.id, "عکاسی از ده محصول");
    await db.$transaction((tx) => ensureAutoOpenedAttempt(tx, A.id, task));
    const again = await db.$transaction((tx) => ensureAutoOpenedAttempt(tx, A.id, task));
    expect(again).toBe(false);
    const openRows = await db.strategyAttempt.findMany({
      where: { taskId: task.id, userId: A.id, outcome: null },
    });
    expect(openRows).toHaveLength(1);
  });

  it("a deliberate strategy start SUPERSEDES the auto record honestly (never 409)", async () => {
    const { task } = await makeTask(A.id, "ساخت صفحهٔ فروش");
    await db.$transaction((tx) => ensureAutoOpenedAttempt(tx, A.id, task));
    const autoRow = await db.strategyAttempt.findFirstOrThrow({
      where: { taskId: task.id, userId: A.id, autoOpened: true },
    });

    const started = await startAttempt(A.id, task.id, {
      strategyTitle: "کمپین تخفیف launch در دیجی‌کالا",
      hypothesis: "تخفیف launch نرخ تبدیل صفحه را بالا می‌برد",
      approach: "صفحه + کمپین رسمی",
      toolsUsed: "دیجی‌کالا",
    });

    const refreshedAuto = await db.strategyAttempt.findUniqueOrThrow({
      where: { id: autoRow.id },
    });
    expect(refreshedAuto.outcome).toBe("UNRESOLVED");
    expect(refreshedAuto.endedAt).not.toBeNull();
    expect(refreshedAuto.resultNote).toContain("با آغاز یک راهبرد آگاهانه بسته شد");

    const ledger = await listAttempts(A.id, { taskId: task.id });
    const open = ledger.records.filter((r) => r.outcome === null);
    expect(open).toHaveLength(1);
    expect(open[0].id).toBe(started.attempt.id);
    expect(open[0].autoOpened).toBe(false);
  });

  it("a deliberate open attempt still refuses a second deliberate start (409)", async () => {
    const { task } = await makeTask(A.id, "بستن قرارداد نمایشگاه");
    await startAttempt(A.id, task.id, { strategyTitle: "غرفهٔ اشتراکی نمایشگاه" });
    await expect(
      startAttempt(A.id, task.id, { strategyTitle: "غرفهٔ مستقل نمایشگاه" })
    ).rejects.toMatchObject({ code: "OPEN_ATTEMPT_EXISTS" });
  });

  it("auto/UNRESOLVED rows never count as failure — no avoid chip, no escalation", async () => {
    const { task } = await makeTask(A.id, "ارسال بیست پیام Cold Outreach");
    for (let i = 0; i < 3; i++) {
      // Three REAL execution cycles: start (auto record) → the task's own
      // flow closes it (UNRESOLVED, outcome never measured) → restart.
      await db.$transaction((tx) => ensureAutoOpenedAttempt(tx, A.id, task));
      const closed = await db.$transaction((tx) => autoCloseForTask(tx, task.id));
      expect(closed).toBe(1);
    }
    const advice = await memoryAdviceForTasks(A.id, [task.id]);
    // The honest absence rule (wave #83, unchanged): an UNRESOLVED-only
    // history gives NO advice entry at all — nothing to avoid, nothing to
    // prefer, never a fabricated suggestion.
    expect(advice.get(task.id)).toBeUndefined();
    const ledger = await listAttempts(A.id, { taskId: task.id });
    expect(ledger.records).toHaveLength(3);
    expect(ledger.records.every((r) => r.outcome === "UNRESOLVED")).toBe(true);
    expect(ledger.records.every((r) => r.autoOpened)).toBe(true);

    // The caps are untouched: a deliberate start is NOT blocked by the
    // auto history (no HUMAN_REVIEW_REQUIRED, no STRATEGY_CAP_REACHED).
    const started = await startAttempt(A.id, task.id, {
      strategyTitle: "پیام‌های شخصی‌سازی‌شدهٔ لینکدین",
    });
    expect(started.attempt.outcome).toBeNull();
  });

  it("weeklyLearning reports the real autoOpened count inside the honest totals", async () => {
    const { task } = await makeTask(A.id, "به‌روزرسانی صفحهٔ محصول");
    await db.$transaction((tx) => ensureAutoOpenedAttempt(tx, A.id, task));
    await db.$transaction((tx) => autoCloseForTask(tx, task.id));
    await startAttempt(A.id, task.id, { strategyTitle: "بازنویسی توضیحات محصول" });
    await db.strategyAttempt.updateMany({
      where: { taskId: task.id, autoOpened: true },
      data: { outcome: "UNRESOLVED", endedAt: new Date(), resultNote: "بسته‌شده" },
    });

    const weekly = await weeklyLearning(A.id);
    expect(weekly.attemptsThisWeek.autoOpened).toBeGreaterThanOrEqual(1);
    expect(weekly.attemptsThisWeek.autoOpened).toBeLessThanOrEqual(
      weekly.attemptsThisWeek.total
    );
    expect(weekly.advisory).toBe(true);
  });

  it("the PATCH route wiring is pinned: same transaction, transition-guarded, ownership kept", () => {
    const src = readFileSync(resolve(ROOT, "src/app/api/tasks/[id]/route.ts"), "utf8");
    expect(src).toContain("ensureAutoOpenedAttempt");
    expect(src).toContain('body.status === "IN_PROGRESS" && task.status !== "IN_PROGRESS"');
    // The hook runs INSIDE the PATCH transaction (after the task update, in
    // the same db.$transaction block that also writes pause records).
    const txIndex = src.indexOf("await db.$transaction");
    const hookIndex = src.indexOf("ensureAutoOpenedAttempt(tx, user.id, patched)");
    expect(txIndex).toBeGreaterThan(-1);
    expect(hookIndex).toBeGreaterThan(txIndex);
    // The task lookup that guards ownership precedes the transaction.
    const lookup = src.indexOf('findFirst({ where: { id, userId: user.id } })');
    expect(lookup).toBeGreaterThan(-1);
    expect(lookup).toBeLessThan(txIndex);
  });

  it("a too-short title is skipped honestly (the manual-start floor)", async () => {
    const { task } = await makeTask(A.id, "اب");
    const created = await db.$transaction((tx) =>
      ensureAutoOpenedAttempt(tx, A.id, task)
    );
    expect(created).toBe(false);
    const rows = await db.strategyAttempt.findMany({
      where: { taskId: task.id, userId: A.id },
    });
    expect(rows).toHaveLength(0);
  });
});
