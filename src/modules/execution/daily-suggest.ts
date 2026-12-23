/**
 * Daily execution engine — pure, deterministic, unit-tested.
 *
 * Priority policy (in order):
 *  1. Blocking tasks — tasks others depend on (unblocking unlocks progress)
 *  2. Tasks on the nearest upcoming milestone
 *  3. High-value tasks (priority weight)
 *  4. Near-due tasks
 *  5. Must fit within the day's declared capacity
 * The engine NEVER invents work: it only ranks the user's real open tasks and
 * always yields at most `maxItems` suggestions (default 3 — "سه اقدام مهم").
 */

export interface SuggestionTask {
  id: string;
  title: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  status: string;
  estimatedMinutes: number;
  dueDate: string | null; // ISO
  milestoneDueDate: string | null; // ISO
  dependentsCount: number; // how many open tasks depend on this one
}

export interface Suggestion {
  taskId: string;
  title: string;
  plannedMinutes: number;
  score: number;
  reasons: string[];
}

export interface SuggestResult {
  suggestions: Suggestion[];
  plannedMinutes: number;
  skippedDueToCapacity: number;
}

/**
 * Failure Intelligence feedback (wave 0.27.1) — the planner's honest memory
 * of the past window. Everything is OPTIONAL: absent feedback means the
 * engine behaves exactly as before, so the classic policy is untouched.
 *  - capacityScale < 1: the engine stops trying to fill the day's declared
 *    capacity when the past-window miss rate says the plans are consistently
 *    over-full (the DECLARED capacity on the plan row is never rewritten —
 *    the engine simply stops overfilling it, and every suggestion carries
 *    the reason why).
 *  - chronicTasks: taskIds planned on 3+ distinct past days and completed
 *    zero times. These are never silently dropped (auto-hiding an avoided
 *    task would be the engine lying by omission): each becomes a SMALL SLICE
 *    (at most 15 minutes) with the honest reason attached, and a small +8
 *    score nudge so the loop stays visible instead of sinking out of sight.
 */
export interface FailureFeedback {
  capacityScale: number; // 1 = unchanged; 0.7 = day planned to 70% of declared capacity
  missRate: number; // 0..1, past-window miss rate
  chronicTasks: Record<string, number>; // taskId -> missedDays (doneCount === 0 only)
}

const CHRONIC_SLICE_MINUTES = 15;
const CHRONIC_SCORE_NUDGE = 8;

const PRIORITY_WEIGHT: Record<SuggestionTask["priority"], number> = {
  CRITICAL: 40,
  HIGH: 25,
  MEDIUM: 10,
  LOW: 0,
};

const OPEN_STATUSES = new Set(["TODO", "IN_PROGRESS", "REVIEW"]);

function dayDiff(fromIso: string, toIso: string): number {
  const from = Date.parse(fromIso);
  const to = Date.parse(toIso);
  return Math.round((to - from) / 86_400_000);
}

export function suggestDailyTasks(input: {
  tasks: SuggestionTask[];
  capacityMinutes: number;
  todayIso: string; // YYYY-MM-DD
  maxItems?: number;
  /** Failure Intelligence feedback — absent/undefined = classic behavior. */
  failureFeedback?: FailureFeedback;
}): SuggestResult {
  const fb = input.failureFeedback;
  // The declared capacity is NEVER rewritten — the effective fill target is
  // what shrinks, and only when the real miss ledger says the plans keep
  // over-running the day.
  const effectiveCapacity =
    fb && fb.capacityScale < 1
      ? Math.max(0, Math.round(input.capacityMinutes * fb.capacityScale))
      : input.capacityMinutes;
  const maxItems = input.maxItems ?? 3;
  const open = input.tasks.filter((t) => OPEN_STATUSES.has(t.status));
  const scored: Suggestion[] = open.map((t) => {
    let score = 0;
    const reasons: string[] = [];
    if (t.dependentsCount > 0) {
      score += 50 + Math.min(20, t.dependentsCount * 10);
      reasons.push(`${t.dependentsCount} وظیفه روی این کار مسدود است`);
    }
    if (t.milestoneDueDate) {
      const d = dayDiff(input.todayIso, t.milestoneDueDate.slice(0, 10));
      if (d >= 0) {
        const prox = d <= 3 ? 30 : d <= 7 ? 20 : d <= 14 ? 10 : 4;
        score += prox;
        reasons.push(d <= 7 ? "مربوط به نقطهٔ عطف نزدیک" : "مربوط به نقطهٔ عطف جاری");
      } else {
        score += 24;
        reasons.push("نقطهٔ عطف موعدش گذشته است");
      }
    }
    score += PRIORITY_WEIGHT[t.priority];
    if (t.priority === "CRITICAL") reasons.push("اولویت بحرانی");
    else if (t.priority === "HIGH") reasons.push("اولویت بالا");
    if (t.dueDate) {
      const d = dayDiff(input.todayIso, t.dueDate.slice(0, 10));
      if (d < 0) {
        score += 35;
        reasons.push("موعد انجام گذشته است");
      } else if (d <= 1) {
        score += 25;
        reasons.push("موعد نزدیک است");
      } else if (d <= 7) {
        score += 12;
      }
    }
    let plannedMinutes = t.estimatedMinutes;
    // Failure Intelligence — the chronic avoider. The task is NEVER dropped
    // (that would be the engine hiding the truth): it comes back as a small
    // slice with its real history attached, so the user decides with facts.
    const chronicMissedDays = fb ? (fb.chronicTasks[t.id] ?? 0) : 0;
    if (chronicMissedDays > 0) {
      plannedMinutes = Math.min(plannedMinutes, CHRONIC_SLICE_MINUTES);
      score += CHRONIC_SCORE_NUDGE;
      reasons.push(
        `این کار در ${chronicMissedDays} روزِ گذشته برنامه‌ریزی شد و انجام نشد — امروز فقط یک قطعهٔ کوچک پیشنهاد می‌شود`
      );
    }
    // The capacity-haircut reason travels with EVERY suggestion generated
    // under a reduced effective target (Decision #64: the engine's reasons
    // are per-item, never hidden in code comments).
    if (fb && fb.capacityScale < 1) {
      reasons.push(
        `نرخ عدم انجام ${Math.round(fb.missRate * 100)}٪ در روزهای گذشته — ظرفیت مؤثر امروز ${Math.round(fb.capacityScale * 100)}٪ در نظر گرفته شد`
      );
    }
    return {
      taskId: t.id,
      title: t.title,
      plannedMinutes,
      score: Math.round(score * 10) / 10,
      reasons,
    };
  });

  scored.sort((a, b) => b.score - a.score || a.plannedMinutes - b.plannedMinutes);

  const suggestions: Suggestion[] = [];
  let planned = 0;
  let skippedDueToCapacity = 0;
  for (const s of scored) {
    if (suggestions.length >= maxItems) break;
    if (suggestions.length === 0) {
      // The single most important task is always proposed, even if it exceeds capacity.
      suggestions.push(s);
      planned += s.plannedMinutes;
      continue;
    }
    if (planned + s.plannedMinutes <= effectiveCapacity) {
      suggestions.push(s);
      planned += s.plannedMinutes;
    } else {
      skippedDueToCapacity++;
    }
  }
  return { suggestions, plannedMinutes: planned, skippedDueToCapacity };
}
