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
}): SuggestResult {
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
        reasons.push(d <= 7 ? "مربوط به Milestone نزدیک" : "مربوط به Milestone جاری");
      } else {
        score += 24;
        reasons.push("Milestone موعدش گذشته است");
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
    return {
      taskId: t.id,
      title: t.title,
      plannedMinutes: t.estimatedMinutes,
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
    if (planned + s.plannedMinutes <= input.capacityMinutes) {
      suggestions.push(s);
      planned += s.plannedMinutes;
    } else {
      skippedDueToCapacity++;
    }
  }
  return { suggestions, plannedMinutes: planned, skippedDueToCapacity };
}
