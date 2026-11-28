/**
 * Idea scoring engine — pure, deterministic, unit-tested.
 *
 * Final Score = Σ(criterion score × criterion weight) / 100
 * Each criterion is 0..100 where higher ALWAYS means a better condition
 * (for capital: less capital needed → higher score; for customer reach:
 * easier to reach customers → higher score; for speed: faster result → higher).
 */

export type CriterionKey =
  | "revenue"
  | "feasibility"
  | "capital"
  | "automation"
  | "customerReach"
  | "speed";

export interface CriterionDef {
  key: CriterionKey;
  weight: number;
  label: string; // Persian UI label
  hint: string;
}

export const CRITERIA: readonly CriterionDef[] = [
  { key: "revenue", weight: 25, label: "قابلیت درآمدزایی", hint: "احتمال و اندازه‌ی درآمد واقعی این ایده چقدر است؟" },
  { key: "feasibility", weight: 20, label: "امکان اجرای فنی", hint: "با مهارت‌ها و ابزارهای موجود، اجرای فنی چقدر واقع‌بینانه است؟" },
  { key: "capital", weight: 15, label: "نیاز به سرمایه کم", hint: "برای رسیدن به اولین نتیجه چقدر سرمایه لازم است؟ (کمتر = امتیاز بالاتر)" },
  { key: "automation", weight: 15, label: "قابلیت خودکارسازی", hint: "چه سهمی از کار قابل خودکارسازی است؟" },
  { key: "customerReach", weight: 10, label: "سهولت جذب مشتری", hint: "رسیدن به اولین مشتری چقدر آسان است؟ (آسان‌تر = امتیاز بالاتر)" },
  { key: "speed", weight: 15, label: "سرعت رسیدن به نتیجه", hint: "داشتن اولین نتیجه‌ی قابل سنجش چقدر طول می‌کشد؟ (سریع‌تر = امتیاز بالاتر)" },
] as const;

const WEIGHT_SUM = CRITERIA.reduce((sum, c) => sum + c.weight, 0);
if (WEIGHT_SUM !== 100) {
  // Fail fast at module load — weights must always total exactly 100.
  throw new Error(`Criterion weights must sum to 100, got ${WEIGHT_SUM}`);
}

export interface CriterionScores {
  revenue: number;
  feasibility: number;
  capital: number;
  automation: number;
  customerReach: number;
  speed: number;
}

export class ScoreValidationError extends Error {}

function assertInRange(key: CriterionKey, value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 100) {
    throw new ScoreValidationError(`امتیاز معیار ${key} باید عددی صحیح بین ۰ تا ۱۰۰ باشد.`);
  }
}

export interface ScoreBreakdownItem {
  key: CriterionKey;
  label: string;
  score: number;
  weight: number;
  contribution: number;
}

export interface ScoringResult {
  finalScore: number; // 0..100, one decimal
  breakdown: ScoreBreakdownItem[];
  weightSum: number;
}

export function computeFinalScore(scores: CriterionScores): ScoringResult {
  const breakdown: ScoreBreakdownItem[] = [];
  let weighted = 0;
  for (const c of CRITERIA) {
    assertInRange(c.key, scores[c.key]);
    const contribution = scores[c.key] * c.weight;
    weighted += contribution;
    breakdown.push({
      key: c.key,
      label: c.label,
      score: scores[c.key],
      weight: c.weight,
      contribution,
    });
  }
  const finalScore = Math.round((weighted / WEIGHT_SUM) * 10) / 10;
  return { finalScore, breakdown, weightSum: WEIGHT_SUM };
}

/** Tier labels for UI display only — thresholds documented, deterministic. */
export function scoreTier(finalScore: number): { label: string; tone: "good" | "ok" | "weak" } {
  if (finalScore >= 70) return { label: "امتیاز بالا — کاندید تبدیل به پروژه", tone: "good" };
  if (finalScore >= 50) return { label: "امتیاز متوسط — نیاز به تحقیق بیشتر", tone: "ok" };
  return { label: "امتیاز پایین — در صف انتظار بماند", tone: "weak" };
}
