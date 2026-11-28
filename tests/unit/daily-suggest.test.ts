/**
 * Unit tests — daily suggestion engine.
 */
import { describe, expect, it } from "vitest";
import { suggestDailyTasks, type SuggestionTask } from "@/modules/execution/daily-suggest";

const TODAY = "2026-11-28";

function task(partial: Partial<SuggestionTask> & { id: string }): SuggestionTask {
  return {
    title: `task-${partial.id}`,
    priority: "MEDIUM",
    status: "TODO",
    estimatedMinutes: 30,
    dueDate: null,
    milestoneDueDate: null,
    dependentsCount: 0,
    ...partial,
  };
}

describe("daily suggest", () => {
  it("never exceeds maxItems (default 3)", () => {
    const tasks = Array.from({ length: 10 }, (_, i) => task({ id: `t${i}` }));
    const r = suggestDailyTasks({ tasks, capacityMinutes: 600, todayIso: TODAY });
    expect(r.suggestions.length).toBe(3);
  });

  it("ranks blocking tasks first", () => {
    const plain = task({ id: "plain" });
    const blocker = task({ id: "blocker", dependentsCount: 2 });
    const r = suggestDailyTasks({ tasks: [plain, blocker], capacityMinutes: 600, todayIso: TODAY });
    expect(r.suggestions[0]!.taskId).toBe("blocker");
    expect(r.suggestions[0]!.reasons.join(" ")).toContain("مسدود");
  });

  it("respects capacity except for the single most important task", () => {
    const big = task({ id: "big", estimatedMinutes: 300, priority: "CRITICAL" });
    const medium = task({ id: "m1", estimatedMinutes: 60, priority: "HIGH" });
    const r = suggestDailyTasks({ tasks: [big, medium], capacityMinutes: 360, todayIso: TODAY });
    expect(r.suggestions.map((s) => s.taskId)).toEqual(["big", "m1"]);
    expect(r.plannedMinutes).toBe(360);
  });

  it("skips tasks that do not fit when the plan is full", () => {
    const first = task({ id: "first", estimatedMinutes: 300, priority: "CRITICAL" });
    const noFit = task({ id: "nofit", estimatedMinutes: 200, priority: "CRITICAL" });
    const r = suggestDailyTasks({ tasks: [first, noFit], capacityMinutes: 360, todayIso: TODAY });
    expect(r.suggestions).toHaveLength(1);
    expect(r.skippedDueToCapacity).toBe(1);
  });

  it("rewards milestone proximity and overdue due dates", () => {
    const nearMilestone = task({ id: "ms", milestoneDueDate: `${TODAY}T00:00:00Z` });
    const overdue = task({ id: "od", dueDate: `2026-11-25T00:00:00Z` });
    const fresh = task({ id: "fresh" });
    const r = suggestDailyTasks({ tasks: [fresh, overdue, nearMilestone], capacityMinutes: 600, todayIso: TODAY });
    const ids = r.suggestions.map((s) => s.taskId);
    expect(ids).toContain("ms");
    expect(ids).toContain("od");
    expect(r.suggestions[0]!.score).toBeGreaterThan(r.suggestions[2]!.score);
  });

  it("ignores done/cancelled/blocked tasks", () => {
    const done = task({ id: "d", status: "DONE", priority: "CRITICAL" });
    const blockedStatus = task({ id: "b", status: "BLOCKED", priority: "CRITICAL" });
    const todo = task({ id: "t", priority: "LOW" });
    const r = suggestDailyTasks({ tasks: [done, blockedStatus, todo], capacityMinutes: 600, todayIso: TODAY });
    expect(r.suggestions.map((s) => s.taskId)).toEqual(["t"]);
  });
});
