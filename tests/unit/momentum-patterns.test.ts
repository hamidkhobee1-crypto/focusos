/**
 * Unit — the §5.4 momentum ledger (P2-W8). Two pure surfaces:
 *  - momentumFromRows: real row facts → the silence/switching/scope stats;
 *  - deriveFailurePatterns: the three §5.4 detectors + the pinned audit
 *    defect this wave closes — a COMPLETELY SILENT account must never again
 *    receive the HEALTHY badge (every miss denominator was zero, the old
 *    engine read that as health; silence is a finding, not health).
 * Every evidence string must carry its real numbers; every recommendation
 * must be one small realistic action (§5.4), never a motivational phrase.
 */
import { describe, expect, it } from "vitest";
import {
  deriveFailurePatterns,
  momentumFromRows,
  SILENCE_MIN_ACCOUNT_DAYS,
  SWITCH_DISTINCT_TASKS,
  SWITCH_MIN_DAYS,
  SWITCH_MIN_SHARE,
  SCOPE_CREATED_MIN,
  SCOPE_RATIO,
  type FailureAggregates,
  type MomentumStats,
} from "@/modules/execution/failure-intelligence";

const NOW = new Date("2026-12-23T10:00:00.000Z");
const CREATED = new Date("2026-08-01T09:00:00.000Z"); // 144 days old

function momentumBase(overrides: Partial<MomentumStats> = {}): MomentumStats {
  return {
    donePlanItems: 12,
    timeEntries: 6,
    completedTasks: 4,
    markers: 22,
    lastActivityAt: "2026-12-23T07:30:00.000Z",
    silenceDays: 0,
    accountAgeDays: 144,
    switchingDays: 0,
    touchDays: 5,
    scope: null,
    smallestOpenTask: null,
    ...overrides,
  };
}

function aggregatesBase(momentum: MomentumStats): FailureAggregates {
  return {
    windowDays: 30,
    from: "2026-11-24",
    today: "2026-12-23",
    momentum,
    plans: { daysWithPlan: 0, restDays: 0, planned: 0, done: 0, missed: 0, missRate: 0 },
    bySource: {
      SYSTEM: { planned: 0, done: 0, missed: 0 },
      USER: { planned: 0, done: 0, missed: 0 },
    },
    chronicMissedTasks: [],
    tasks: { total: 5, blocked: 0, cancelled: 0, overdue: 0 },
    agent: { rejected: 0, executed: 0, pending: 0, pendingStale: 0 },
    attempts: { failed: 0, topCategories: [] },
    trend: { firstHalfMissRate: 0, secondHalfMissRate: 0, direction: "STABLE" },
  };
}

describe("momentumFromRows — the silence ledger from real row facts", () => {
  it("lastActivityAt is the newest of the four real activity instants", () => {
    const m = momentumFromRows({
      now: NOW,
      accountCreatedAt: CREATED,
      windowDonePlanItems: 1,
      windowTimeEntries: [],
      windowCompletedTasks: 1,
      lastPlanItemDoneAt: new Date("2026-12-20T10:00:00.000Z"),
      lastDonePlanDayAt: new Date("2026-12-22T20:30:00.000Z"),
      lastTimeEntryAt: new Date("2026-12-21T10:00:00.000Z"),
      lastDoneTaskAt: new Date("2026-12-19T10:00:00.000Z"),
      scope: null,
      smallestOpenTask: null,
    });
    expect(m.lastActivityAt).toBe("2026-12-22T20:30:00.000Z");
    expect(m.markers).toBe(2);
  });

  it("silenceDays counts full silent days; active-today yields 0", () => {
    const common = {
      now: NOW,
      accountCreatedAt: CREATED,
      windowDonePlanItems: 0,
      windowTimeEntries: [],
      windowCompletedTasks: 0,
      lastDonePlanDayAt: null,
      scope: null,
      smallestOpenTask: null,
    };
    const activeToday = momentumFromRows({
      ...common,
      lastPlanItemDoneAt: new Date("2026-12-23T06:00:00.000Z"),
      lastTimeEntryAt: null,
      lastDoneTaskAt: null,
    });
    expect(activeToday.silenceDays).toBe(0);
    const twentyDaysSilent = momentumFromRows({
      ...common,
      lastPlanItemDoneAt: null,
      lastTimeEntryAt: new Date("2026-12-03T10:00:00.000Z"),
      lastDoneTaskAt: null,
    });
    expect(twentyDaysSilent.silenceDays).toBe(20);
  });

  it("never-active account: reference is the account creation, lastActivityAt stays null", () => {
    const m = momentumFromRows({
      now: NOW,
      accountCreatedAt: CREATED,
      windowDonePlanItems: 0,
      windowTimeEntries: [],
      windowCompletedTasks: 0,
      lastPlanItemDoneAt: null,
      lastDonePlanDayAt: null,
      lastTimeEntryAt: null,
      lastDoneTaskAt: null,
      scope: null,
      smallestOpenTask: null,
    });
    expect(m.lastActivityAt).toBeNull();
    expect(m.accountAgeDays).toBe(144);
    expect(m.silenceDays).toBe(144);
    expect(m.markers).toBe(0);
  });

  it("switching: a day with ≥4 DISTINCT touched tasks counts, one with 3 does not", () => {
    const day = "2026-12-20";
    const entry = (taskId: string, hour: number) => ({
      taskId,
      startedAt: new Date(`${day}T0${hour}:00:00.000Z`),
    });
    const m = momentumFromRows({
      now: NOW,
      accountCreatedAt: CREATED,
      windowDonePlanItems: 0,
      windowCompletedTasks: 0,
      windowTimeEntries: [
        entry("t1", 1),
        entry("t2", 2),
        entry("t3", 3),
        entry("t4", 4), // 4 distinct tasks on 2026-12-20 → switching day
        { taskId: "t5", startedAt: new Date("2026-12-21T05:00:00.000Z") },
        { taskId: "t5", startedAt: new Date("2026-12-21T06:00:00.000Z") }, // same task twice — still ONE touched task
      ],
      lastPlanItemDoneAt: new Date("2026-12-22T10:00:00.000Z"),
      lastDonePlanDayAt: new Date("2026-12-22T20:00:00.000Z"),
      lastTimeEntryAt: new Date("2026-12-21T06:00:00.000Z"),
      lastDoneTaskAt: null,
      scope: null,
      smallestOpenTask: null,
    });
    expect(m.touchDays).toBe(2);
    expect(m.switchingDays).toBe(1);
    expect(m.timeEntries).toBe(6);
  });

  it("entries without a task (manual/legacy rows) are activity, never switching evidence", () => {
    const m = momentumFromRows({
      now: NOW,
      accountCreatedAt: CREATED,
      windowDonePlanItems: 0,
      windowCompletedTasks: 0,
      windowTimeEntries: [{ taskId: null, startedAt: new Date("2026-12-20T05:00:00.000Z") }],
      lastPlanItemDoneAt: null,
      lastDonePlanDayAt: null,
      lastTimeEntryAt: new Date("2026-12-20T05:00:00.000Z"),
      lastDoneTaskAt: null,
      scope: null,
      smallestOpenTask: null,
    });
    expect(m.timeEntries).toBe(1);
    expect(m.touchDays).toBe(0);
    expect(m.switchingDays).toBe(0);
  });

  it("scope and smallestOpenTask pass through untouched; inputs are never mutated", () => {
    const entries = [
      { taskId: "a", startedAt: new Date("2026-12-20T05:00:00.000Z") },
      { taskId: "b", startedAt: new Date("2026-12-20T06:00:00.000Z") },
    ];
    const snapshot = JSON.stringify(entries);
    const scope = { projectId: "p1", created: 9, completed: 2 };
    const step = { title: "مصالح", estimatedMinutes: 15 };
    const m = momentumFromRows({
      now: NOW,
      accountCreatedAt: CREATED,
      windowDonePlanItems: 3,
      windowTimeEntries: entries,
      windowCompletedTasks: 1,
      lastPlanItemDoneAt: new Date("2026-12-22T10:00:00.000Z"),
      lastDonePlanDayAt: null,
      lastTimeEntryAt: new Date("2026-12-20T06:00:00.000Z"),
      lastDoneTaskAt: new Date("2026-12-19T10:00:00.000Z"),
      scope,
      smallestOpenTask: step,
    });
    expect(JSON.stringify(entries)).toBe(snapshot); // no mutation
    expect(m.scope).toEqual(scope);
    expect(m.smallestOpenTask).toEqual(step);
    expect(m.markers).toBe(3 + 2 + 1);
  });
});

describe("deriveFailurePatterns §5.4 — unusual inactivity is a finding, never health", () => {
  it("INACTIVITY_SILENCE: was active once, then ≥7 full days of total silence → HIGH with a concrete step", () => {
    const m = momentumBase({
      donePlanItems: 0,
      timeEntries: 0,
      completedTasks: 0,
      markers: 0,
      lastActivityAt: "2026-12-03T10:00:00.000Z",
      silenceDays: 20,
      smallestOpenTask: { title: "مصالح تخریب", estimatedMinutes: 15 },
    });
    const p = deriveFailurePatterns(aggregatesBase(m));
    expect(p[0].id).toBe("INACTIVITY_SILENCE");
    expect(p[0].severity).toBe("HIGH");
    expect(p[0].evidence).toContain("20");
    expect(p[0].evidence).toContain("144");
    expect(p[0].recommendation).toContain("مصالح تخریب");
    expect(p[0].recommendation).toContain("15");
  });

  it("INACTIVITY_SILENCE without any open task falls back to the register's first action, honestly", () => {
    const m = momentumBase({
      donePlanItems: 0,
      timeEntries: 0,
      completedTasks: 0,
      markers: 0,
      lastActivityAt: "2026-11-01T10:00:00.000Z",
      silenceDays: 52,
      smallestOpenTask: null,
    });
    const p = deriveFailurePatterns(aggregatesBase(m));
    expect(p[0].id).toBe("INACTIVITY_SILENCE");
    expect(p[0].recommendation).toContain("رجیستر ناتمام‌ها");
  });

  it("SILENT_START: old enough, never a single real marker → LOW, not HIGH, not HEALTHY", () => {
    const m = momentumBase({
      donePlanItems: 0,
      timeEntries: 0,
      completedTasks: 0,
      markers: 0,
      lastActivityAt: null,
      silenceDays: 144,
    });
    const p = deriveFailurePatterns(aggregatesBase(m));
    expect(p).toHaveLength(1);
    expect(p[0].id).toBe("SILENT_START");
    expect(p[0].severity).toBe("LOW");
  });

  it("EMPTY_LEDGER: a brand-new quiet account is an empty ledger, not health", () => {
    const m = momentumBase({
      donePlanItems: 0,
      timeEntries: 0,
      completedTasks: 0,
      markers: 0,
      lastActivityAt: null,
      silenceDays: 5,
      accountAgeDays: 5,
    });
    const p = deriveFailurePatterns(aggregatesBase(m));
    expect(p).toHaveLength(1);
    expect(p[0].id).toBe("EMPTY_LEDGER");
    expect(p[0].severity).toBe("INFO");
    expect(p[0].evidence).toContain("5");
  });

  it("THE PINNED DEFECT: zero markers NEVER yield HEALTHY at any account age", () => {
    for (const age of [0, 5, 13, 14, 30, 400]) {
      const m = momentumBase({
        donePlanItems: 0,
        timeEntries: 0,
        completedTasks: 0,
        markers: 0,
        lastActivityAt: null,
        silenceDays: age,
        accountAgeDays: age,
      });
      const ids = deriveFailurePatterns(aggregatesBase(m)).map((p) => p.id);
      expect(ids).not.toContain("HEALTHY");
      expect(ids).toHaveLength(1); // exactly one honest silence verdict
    }
  });

  it("HEALTHY still exists and still fires ONLY for a truly clean ACTIVE account", () => {
    const p = deriveFailurePatterns(aggregatesBase(momentumBase()));
    expect(p).toHaveLength(1);
    expect(p[0].id).toBe("HEALTHY");
    expect(p[0].evidence).toContain("22");
  });

  it("the silence threshold is the named constant, not a magic number", () => {
    expect(SILENCE_MIN_ACCOUNT_DAYS).toBe(14);
    const boundary = (age: number) =>
      deriveFailurePatterns(
        aggregatesBase(
          momentumBase({
            donePlanItems: 0,
            timeEntries: 0,
            completedTasks: 0,
            markers: 0,
            lastActivityAt: null,
            silenceDays: age,
            accountAgeDays: age,
          })
        )
      )[0].id;
    expect(boundary(13)).toBe("EMPTY_LEDGER");
    expect(boundary(SILENCE_MIN_ACCOUNT_DAYS)).toBe("SILENT_START");
  });
});

describe("deriveFailurePatterns §5.4 — repeated task switching", () => {
  it("fires when switching days repeat AND dominate the real touch days", () => {
    const m = momentumBase({ switchingDays: 4, touchDays: 6 }); // 4 ≥ 3, 4/6 ≥ 0.5
    const p = deriveFailurePatterns(aggregatesBase(m));
    const s = p.find((x) => x.id === "TASK_SWITCHING");
    expect(s).toBeDefined();
    expect(s?.severity).toBe("MEDIUM");
    expect(s?.evidence).toContain("4");
    expect(s?.evidence).toContain("6");
  });

  it("does NOT fire on a single scattered day or a minority share", () => {
    expect(
      deriveFailurePatterns(aggregatesBase(momentumBase({ switchingDays: 1, touchDays: 6 }))).find(
        (x) => x.id === "TASK_SWITCHING"
      )
    ).toBeUndefined();
    expect(
      deriveFailurePatterns(aggregatesBase(momentumBase({ switchingDays: 2, touchDays: 10 }))).find(
        (x) => x.id === "TASK_SWITCHING"
      )
    ).toBeUndefined();
    expect(SWITCH_MIN_DAYS).toBe(3);
    expect(SWITCH_DISTINCT_TASKS).toBe(4);
    expect(SWITCH_MIN_SHARE).toBe(0.5);
  });

  it("the boundary is inclusive: exactly SWITCH_MIN_DAYS at exactly the share fires", () => {
    const m = momentumBase({ switchingDays: SWITCH_MIN_DAYS, touchDays: 6 }); // 3/6 = 0.5
    expect(deriveFailurePatterns(aggregatesBase(m)).find((x) => x.id === "TASK_SWITCHING")).toBeDefined();
  });

  it("no time entries at all → no switching claim (no invented denominator)", () => {
    const m = momentumBase({ switchingDays: 0, touchDays: 0, markers: 12 });
    expect(deriveFailurePatterns(aggregatesBase(m)).find((x) => x.id === "TASK_SWITCHING")).toBeUndefined();
  });
});

describe("deriveFailurePatterns §5.4 — repeated scope expansion", () => {
  it("fires on the treadmill signature: enough created, twice as much as completed", () => {
    const m = momentumBase({ scope: { projectId: "p1", created: 10, completed: 3 } });
    const p = deriveFailurePatterns(aggregatesBase(m));
    const s = p.find((x) => x.id === "SCOPE_EXPANSION");
    expect(s).toBeDefined();
    expect(s?.severity).toBe("MEDIUM");
    expect(s?.evidence).toContain("10");
    expect(s?.evidence).toContain("3");
    expect(s?.recommendation).toContain("جلسهٔ دفاع هفتگی");
  });

  it("does NOT fire below the created threshold or when completion keeps pace", () => {
    expect(
      deriveFailurePatterns(
        aggregatesBase(momentumBase({ scope: { projectId: "p1", created: SCOPE_CREATED_MIN - 1, completed: 0 } }))
      ).find((x) => x.id === "SCOPE_EXPANSION")
    ).toBeUndefined();
    expect(
      deriveFailurePatterns(
        aggregatesBase(momentumBase({ scope: { projectId: "p1", created: 10, completed: 6 } }))
      ).find((x) => x.id === "SCOPE_EXPANSION")
    ).toBeUndefined(); // 12 > 10 — completion keeps pace
    expect(SCOPE_RATIO).toBe(2);
  });

  it("no active project → no scope claim", () => {
    const m = momentumBase({ scope: null });
    expect(deriveFailurePatterns(aggregatesBase(m)).find((x) => x.id === "SCOPE_EXPANSION")).toBeUndefined();
  });
});

describe("deriveFailurePatterns §5.4 — determinism and honest composition", () => {
  it("the same aggregates always produce the same pattern list (stable order)", () => {
    const m = momentumBase({
      donePlanItems: 0,
      timeEntries: 0,
      completedTasks: 0,
      markers: 0,
      lastActivityAt: "2026-12-01T10:00:00.000Z",
      silenceDays: 22,
      switchingDays: 0,
      touchDays: 0,
      scope: { projectId: "p1", created: 9, completed: 1 },
    });
    const first = deriveFailurePatterns(aggregatesBase(m)).map((p) => p.id);
    const second = deriveFailurePatterns(aggregatesBase(m)).map((p) => p.id);
    expect(first).toEqual(second);
    expect(first).toContain("INACTIVITY_SILENCE");
    expect(first).toContain("SCOPE_EXPANSION");
    // severity ordering: HIGH before MEDIUM
    const all = deriveFailurePatterns(aggregatesBase(m));
    expect(all.findIndex((p) => p.id === "INACTIVITY_SILENCE")).toBeLessThan(
      all.findIndex((p) => p.id === "SCOPE_EXPANSION")
    );
  });

  it("every pattern carries non-trivial evidence and an actionable recommendation", () => {
    const m = momentumBase({
      scope: { projectId: "p1", created: 12, completed: 1 },
      switchingDays: 5,
      touchDays: 8,
    });
    for (const p of deriveFailurePatterns(aggregatesBase(m))) {
      expect(p.evidence.length).toBeGreaterThan(20);
      expect(p.recommendation.length).toBeGreaterThan(20);
    }
  });
});
