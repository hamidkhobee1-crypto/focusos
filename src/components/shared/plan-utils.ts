import type { DailyPlan } from "./api-types";

/**
 * Normalizes the /api/planner/today response into a DailyPlan or null.
 * Tolerates both a bare plan object and a wrapped { plan } envelope.
 */
export function extractPlan(data: unknown): DailyPlan | null {
  if (!data || typeof data !== "object") return null;
  const outer = data as Record<string, unknown>;
  const candidate =
    "plan" in outer && outer.plan && typeof outer.plan === "object"
      ? (outer.plan as Record<string, unknown>)
      : outer;
  if (typeof candidate.id !== "string" || typeof candidate.date !== "string") return null;
  const rawItems = Array.isArray(candidate.items) ? candidate.items : [];
  const items = rawItems.filter(
    (it): it is NonNullable<DailyPlan["items"][number]> =>
      !!it && typeof it === "object" && typeof (it as Record<string, unknown>).id === "string"
  );
  return {
    id: candidate.id,
    date: candidate.date,
    capacityMinutes: typeof candidate.capacityMinutes === "number" ? candidate.capacityMinutes : 0,
    isRestDay: candidate.isRestDay === true,
    reflection: typeof candidate.reflection === "string" ? candidate.reflection : "",
    items,
  };
}
