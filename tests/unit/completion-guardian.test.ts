/**
 * Unit tests — the Completion Guardian's pure register (P2, wave 0.34.0).
 *
 * The register is a DERIVED mirror of what is unfinished: deterministic,
 * threshold-driven, sourced only from the rows handed to it, and silent
 * about anything that is fine. Every honesty invariant of the module is
 * pinned here:
 *  - the published severity order never flickers (HIGH first, then age);
 *  - the fixed thresholds gate every kind (younger open loops stay out);
 *  - legacy rows (kind absent/null) read as ACTUAL through the calc.ts
 *    contract — a pending legacy receivable is still open money;
 *  - predictions (ESTIMATED/POTENTIAL) are never rot — they are explicitly
 *    unreal by design;
 *  - absent names stay absent («بدون طرف حساب ثبت‌شده») — never invented;
 *  - an empty input is an honest empty register, not a placeholder.
 */
import { describe, expect, it } from "vitest";
import {
  buildCompletionRegister,
  DAY_MS,
  EXPERIMENT_PLANNED_STALE_DAYS,
  EXPERIMENT_RUNNING_STALE_DAYS,
  LEAD_STALE_DAYS,
  RECEIVABLE_STALE_DAYS,
  type CompletionRegisterInput,
} from "@/modules/completion/guardian";

const NOW = new Date("2026-12-28T10:00:00.000Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY_MS);

function base(over: Partial<CompletionRegisterInput> = {}): CompletionRegisterInput {
  return { now: NOW, ...over };
}

describe("buildCompletionRegister — MONEY chain", () => {
  it("an INVOICED payment past the grace window becomes a HIGH money item with the real amount", () => {
    const r = buildCompletionRegister(
      base({
        receivables: [
          {
            id: "tx1",
            kind: "INVOICED",
            status: "COMPLETED",
            amount: 2_500_000,
            currency: "TOMAN",
            occurredAt: daysAgo(RECEIVABLE_STALE_DAYS + 3),
            customerName: "شرکت نمونه",
          },
        ],
      }),
    );
    expect(r.counts.byKind.RECEIVABLE_STALE).toBe(1);
    const item = r.items[0];
    expect(item.severity).toBe("HIGH");
    expect(item.chain).toBe("MONEY");
    expect(item.amountMinor).toBe(2_500_000);
    expect(item.detail).toContain("شرکت نمونه");
    expect(item.detail).toContain("2500000"); // the raw amount flows through — the card formats it
    expect(r.staleReceivablesMinorByCurrency.TOMAN).toBe(2_500_000);
  });

  it("open money younger than the grace window is in-flight work, not rot", () => {
    const r = buildCompletionRegister(
      base({
        receivables: [
          { id: "c1", kind: "COMMITTED", status: "COMPLETED", amount: 100, currency: "TOMAN", occurredAt: daysAgo(2) },
          { id: "i1", kind: "INVOICED", status: "COMPLETED", amount: 100, currency: "TOMAN", occurredAt: daysAgo(RECEIVABLE_STALE_DAYS - 1) },
          { id: "a1", kind: "ACTUAL", status: "PENDING", amount: 100, currency: "TOMAN", occurredAt: daysAgo(1) },
        ],
      }),
    );
    expect(r.counts.total).toBe(0);
    expect(r.staleReceivablesMinorByCurrency).toEqual({});
  });

  it("legacy rows (kind absent or null) read as ACTUAL — a pending legacy receivable is still open money", () => {
    const absent = buildCompletionRegister(
      base({
        receivables: [{ id: "l1", status: "PENDING", amount: 500, currency: "TOMAN", occurredAt: daysAgo(30) }],
      }),
    );
    const explicitNull = buildCompletionRegister(
      base({
        receivables: [
          { id: "l2", kind: null, status: "PENDING", amount: 500, currency: "TOMAN", occurredAt: daysAgo(30) },
        ],
      }),
    );
    expect(absent.counts.byKind.RECEIVABLE_STALE).toBe(1);
    expect(explicitNull.counts.byKind.RECEIVABLE_STALE).toBe(1);
  });

  it("predictions are never rot, and a settled ACTUAL row is never rot", () => {
    const r = buildCompletionRegister(
      base({
        receivables: [
          { id: "e1", kind: "ESTIMATED", status: "COMPLETED", amount: 9, currency: "TOMAN", occurredAt: daysAgo(90) },
          { id: "p1", kind: "POTENTIAL", status: "PENDING", amount: 9, currency: "TOMAN", occurredAt: daysAgo(90) },
          { id: "ok", kind: "ACTUAL", status: "COMPLETED", amount: 9, currency: "TOMAN", occurredAt: daysAgo(90) },
        ],
      }),
    );
    expect(r.counts.total).toBe(0);
  });

  it("stale sums group per currency instead of adding units across currencies", () => {
    const r = buildCompletionRegister(
      base({
        receivables: [
          { id: "t1", kind: "COMMITTED", status: "COMPLETED", amount: 100, currency: "TOMAN", occurredAt: daysAgo(20) },
          { id: "t2", kind: "COMMITTED", status: "COMPLETED", amount: 250, currency: "TOMAN", occurredAt: daysAgo(15) },
          { id: "u1", kind: "INVOICED", status: "COMPLETED", amount: 40, currency: "USD", occurredAt: daysAgo(12) },
        ],
      }),
    );
    expect(r.staleReceivablesMinorByCurrency).toEqual({ TOMAN: 350, USD: 40 });
  });

  it("a stale receivable with no counterparty at all names the absence honestly", () => {
    const r = buildCompletionRegister(
      base({
        receivables: [
          { id: "x1", kind: "INVOICED", status: "COMPLETED", amount: 10, currency: "TOMAN", occurredAt: daysAgo(30), description: "  " },
        ],
      }),
    );
    expect(r.items[0].detail).toContain("بدون طرف حساب ثبت‌شده");
  });
});

describe("buildCompletionRegister — EXECUTION chain", () => {
  it("a PLANNED experiment past the threshold and a RUNNING one without a result both surface", () => {
    const r = buildCompletionRegister(
      base({
        experiments: [
          { id: "p1", title: "آزمایش قدیمی", status: "PLANNED", createdAt: daysAgo(EXPERIMENT_PLANNED_STALE_DAYS + 2), hasResult: false },
          { id: "r1", title: "آزمایش در جریان", status: "RUNNING", createdAt: daysAgo(1), startedAt: daysAgo(EXPERIMENT_RUNNING_STALE_DAYS + 5), hasResult: false },
        ],
      }),
    );
    expect(r.counts.byKind.EXPERIMENT_PLANNED_STALE).toBe(1);
    expect(r.counts.byKind.EXPERIMENT_RUNNING_STALE).toBe(1);
    expect(r.counts.byKind.EXPERIMENT_RUNNING_STALE && r.items.find((i) => i.id === "EXPERIMENT_RUNNING_STALE:r1")?.severity).toBe("MEDIUM");
  });

  it("a RUNNING experiment that already recorded a result never surfaces", () => {
    const r = buildCompletionRegister(
      base({
        experiments: [
          { id: "r1", title: "نتیجه‌دار", status: "RUNNING", createdAt: daysAgo(60), startedAt: daysAgo(55), hasResult: true },
        ],
      }),
    );
    expect(r.counts.total).toBe(0);
  });

  it("milestones and tasks only surface when their dueDate is really past", () => {
    const r = buildCompletionRegister(
      base({
        milestones: [
          { id: "m1", title: "نقطهٔ عطف", projectId: "p1", projectName: "پروژه", dueDate: daysAgo(4) },
          { id: "m2", title: "آینده", projectId: "p1", projectName: "پروژه", dueDate: daysAgo(-3) },
        ],
        tasks: [
          { id: "t1", title: "وظیفه", dueDate: daysAgo(6) },
          { id: "t2", title: "آینده", dueDate: daysAgo(-1) },
        ],
      }),
    );
    expect(r.counts.byKind.MILESTONE_OVERDUE).toBe(1);
    expect(r.counts.byKind.TASK_OVERDUE).toBe(1);
    expect(r.items.find((i) => i.id === "MILESTONE_OVERDUE:m1")?.href).toBe("/projects/p1");
    expect(r.items.find((i) => i.id === "TASK_OVERDUE:t1")?.href).toBe("/tasks");
  });

  it("an escalated task is HIGH and points at the real adaptive page", () => {
    const r = buildCompletionRegister(
      base({ escalatedTasks: [{ taskId: "t9", taskTitle: "وظیفهٔ متوقف", failedStrategyClusters: 2 }] }),
    );
    expect(r.items[0].severity).toBe("HIGH");
    expect(r.items[0].href).toBe("/adaptive");
    expect(r.items[0].detail).toContain("2 خوشهٔ شکست");
  });
});

describe("buildCompletionRegister — MARKET chain", () => {
  it("a never-contacted lead and a frozen lead both surface past the threshold", () => {
    const r = buildCompletionRegister(
      base({
        customers: [
          { id: "c1", displayName: "سرنخ نو", status: "LEAD", createdAt: daysAgo(LEAD_STALE_DAYS + 1), firstContactAt: null, receivedCount: 0 },
          { id: "c2", displayName: "سرنخ خواب", status: "LEAD", createdAt: daysAgo(60), firstContactAt: daysAgo(LEAD_STALE_DAYS + 4), receivedCount: 0 },
          { id: "c3", displayName: "سرنخ تازه", status: "LEAD", createdAt: daysAgo(3), firstContactAt: null, receivedCount: 0 },
        ],
      }),
    );
    expect(r.counts.byKind.LEAD_NEVER_CONTACTED).toBe(1);
    expect(r.counts.byKind.LEAD_FROZEN).toBe(1);
    expect(r.counts.byKind.LEAD_NEVER_CONTACTED && r.items.find((i) => i.id === "LEAD_NEVER_CONTACTED:c1")?.href).toBe("/finance?tab=customers");
  });

  it("an ACTIVE customer with zero received payments surfaces; one with real money never does", () => {
    const r = buildCompletionRegister(
      base({
        customers: [
          { id: "a1", displayName: "فعالِ بی‌پرداخت", status: "ACTIVE", createdAt: daysAgo(50), firstContactAt: daysAgo(40), receivedCount: 0 },
          { id: "a2", displayName: "فعالِ پرداخت‌کرده", status: "ACTIVE", createdAt: daysAgo(50), firstContactAt: daysAgo(40), receivedCount: 2 },
        ],
      }),
    );
    expect(r.counts.byKind.CUSTOMER_ACTIVE_UNPAID).toBe(1);
    expect(r.items[0].id).toBe("CUSTOMER_ACTIVE_UNPAID:a1");
  });

  it("a ladder at L1/L2 with missing rungs surfaces; a climbing ladder (L3+) stays silent", () => {
    const r = buildCompletionRegister(
      base({
        ladders: [
          { id: "o1", title: "فرصت ساکن", level: 1, levelLabel: "L1", missing: ["هیچ شواهدی ثبت نشده است"] },
          { id: "o2", title: "فرصت در حال بالا رفتن", level: 3, levelLabel: "L3", missing: ["something"] },
          { id: "o3", title: "سالم", level: 2, levelLabel: "L2", missing: [] },
        ],
      }),
    );
    expect(r.counts.byKind.LADDER_STALLED).toBe(1);
    expect(r.items[0].detail).toContain("فرصت ساکن");
    expect(r.items[0].detail).toContain("هیچ شواهدی ثبت نشده است");
  });
});

describe("buildCompletionRegister — ordering, honesty, emptiness", () => {
  it("the published order holds: HIGH first, then by age, ids break exact ties", () => {
    const r = buildCompletionRegister(
      base({
        escalatedTasks: [{ taskId: "t1", taskTitle: "متوقف", failedStrategyClusters: 1 }],
        receivables: [
          { id: "new", kind: "INVOICED", status: "COMPLETED", amount: 1, currency: "TOMAN", occurredAt: daysAgo(8) },
          { id: "old", kind: "INVOICED", status: "COMPLETED", amount: 1, currency: "TOMAN", occurredAt: daysAgo(40) },
        ],
        milestones: [{ id: "m1", title: "عطف", projectId: "p", projectName: "پروژه", dueDate: daysAgo(2) }],
        customers: [
          { id: "a1", displayName: "فعال", status: "ACTIVE", createdAt: daysAgo(9), receivedCount: 0 },
        ],
        ladders: [{ id: "o1", title: "فرصت", level: 1, levelLabel: "L1", missing: ["گام"] }],
      }),
    );
    const kinds = r.items.map((i) => i.kind);
    // HIGH block: day-based rot first, worst age first (old invoice 34 days
    // over → milestone & newer invoice tie at 2, ids break it), the
    // day-less escalation closes the HIGH block; then MEDIUM, then LOW.
    expect(kinds.slice(0, 4)).toEqual([
      "RECEIVABLE_STALE",
      "MILESTONE_OVERDUE",
      "RECEIVABLE_STALE",
      "ESCALATED_DECISION",
    ]);
    expect(kinds[4]).toBe("CUSTOMER_ACTIVE_UNPAID");
    expect(kinds[5]).toBe("LADDER_STALLED");
    expect(r.items[0].id).toBe("RECEIVABLE_STALE:old"); // older first inside the same severity
  });

  it("deterministic: the same input always yields the exact same register", () => {
    const input = base({
      receivables: [{ id: "x", kind: "COMMITTED", status: "COMPLETED", amount: 5, currency: "TOMAN", occurredAt: daysAgo(11) }],
      tasks: [{ id: "tk", title: "وظیفه", dueDate: daysAgo(3) }],
    });
    expect(buildCompletionRegister(input)).toEqual(buildCompletionRegister({ ...input }));
  });

  it("an empty input is an honest empty register — zeros, no placeholders", () => {
    const r = buildCompletionRegister(base());
    expect(r.items).toEqual([]);
    expect(r.counts.total).toBe(0);
    expect(r.counts.bySeverity).toEqual({ HIGH: 0, MEDIUM: 0, LOW: 0 });
    expect(r.staleReceivablesMinorByCurrency).toEqual({});
    expect(r.now).toBe(NOW.toISOString());
  });
});
