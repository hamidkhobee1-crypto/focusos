/**
 * Idea scoring engine v2 — pure, deterministic, unit-tested.
 *
 * ── 8 weighted criteria (weights sum exactly 100) ──
 * Final Score = Σ(criterion score × criterion weight) / 100
 * Each criterion is 0..100 where higher ALWAYS means a better condition.
 *
 * ── Three INDEPENDENT scores (never merged into one number) ──
 *  - attractiveness : market/idea-side appeal
 *  - profileFit     : match with the user's real conditions (skills/capital/time)
 *  - evidence       : how much real evidence backs the idea (research links,
 *                     experiments, linked evidence, user-confirmed fields)
 *
 * ── Unknowns are honest ──
 * Criteria listed in unknownCriteria (e.g. rows migrated from v1, or not yet
 * assessed) are shown as «نامشخص» in the UI. For the single comparable
 * finalScore they count as neutral 50 — documented, never presented as a
 * real assessment. Independent scores EXCLUDE unknown criteria and
 * renormalize their weights over the known ones.
 */

export type CriterionKey =
  | "revenue"
  | "problemIntensity"
  | "technicalFeasibility"
  | "lowCapital"
  | "automation"
  | "customerReach"
  | "testSpeed"
  | "competitiveEdge";

export interface CriterionDef {
  key: CriterionKey;
  weight: number;
  label: string; // Persian UI label
  hint: string;
}

export const CRITERIA: readonly CriterionDef[] = [
  { key: "revenue", weight: 20, label: "پتانسیل درآمد", hint: "احتمال و اندازه‌ی درآمد واقعی این ایده چقدر است؟" },
  { key: "problemIntensity", weight: 15, label: "شدت مسئله", hint: "دردی که حل می‌کند چقدر مزاحم و پرهزینه است؟ (درد شدیدتر = امتیاز بالاتر)" },
  { key: "technicalFeasibility", weight: 15, label: "امکان اجرای فنی", hint: "با مهارت‌ها و ابزارهای موجود، اجرای فنی چقدر واقع‌بینانه است؟" },
  { key: "lowCapital", weight: 15, label: "نیاز به سرمایه کم", hint: "برای رسیدن به اولین نتیجه چقدر سرمایه لازم است؟ (کمتر = امتیاز بالاتر)" },
  { key: "automation", weight: 10, label: "قابلیت خودکارسازی", hint: "چه سهمی از کار قابل خودکارسازی است؟" },
  { key: "customerReach", weight: 10, label: "سهولت دسترسی به مشتری", hint: "رسیدن به اولین مشتری چقدر آسان است؟ (آسان‌تر = امتیاز بالاتر)" },
  { key: "testSpeed", weight: 10, label: "سرعت آزمون", hint: "چقدر سریع می‌شود ایده را در دنیای واقعی آزمود؟ (سریع‌تر = امتیاز بالاتر)" },
  { key: "competitiveEdge", weight: 5, label: "مزیت رقابتی", hint: "چرا کاربر به‌جای گزینه‌های موجود این را انتخاب کند؟" },
] as const;

const WEIGHT_SUM = CRITERIA.reduce((sum, c) => sum + c.weight, 0);
if (WEIGHT_SUM !== 100) {
  // Fail fast at module load — weights must always total exactly 100.
  throw new Error(`Criterion weights must sum to 100, got ${WEIGHT_SUM}`);
}

export interface CriterionScores {
  revenue: number;
  problemIntensity: number;
  technicalFeasibility: number;
  lowCapital: number;
  automation: number;
  customerReach: number;
  testSpeed: number;
  competitiveEdge: number;
}

/** Keys + weights of each independent dimension (sums of CRITERIA weights). */
export const ATTRACTIVENESS_MIX: ReadonlyArray<readonly [CriterionKey, number]> = [
  ["revenue", 0.4],
  ["problemIntensity", 0.3],
  ["customerReach", 0.2],
  ["competitiveEdge", 0.1],
];
/** The criterion keys whose sliders feed the attractiveness dimension (wave #77). */
export const ATTRACTIVENESS_KEYS: readonly CriterionKey[] = ATTRACTIVENESS_MIX.map(([k]) => k);
const PROFILE_FIT_MIX: Array<[CriterionKey, number]> = [
  ["technicalFeasibility", 0.3],
  ["lowCapital", 0.25],
  ["testSpeed", 0.25],
  ["automation", 0.2],
];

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
  unknown: boolean;
}

export interface ScoringResult {
  finalScore: number; // 0..100, one decimal
  breakdown: ScoreBreakdownItem[];
  weightSum: number;
}

const NEUTRAL = 50; // documented neutral value for unknown criteria

/** Weighted average over known criteria only; unknown weights are redistributed. */
function dimensionScore(
  mix: ReadonlyArray<readonly [CriterionKey, number]>,
  scores: CriterionScores,
  unknown: ReadonlySet<CriterionKey>
): number {
  let weighted = 0;
  let total = 0;
  for (const [key, w] of mix) {
    if (unknown.has(key)) continue;
    weighted += scores[key] * w;
    total += w;
  }
  if (total === 0) return 0; // all inputs unknown → 0 + flagged in unknownCriteria
  return Math.round((weighted / total) * 10) / 10;
}

/**
 * Live attractiveness for the same mix the saved independent score uses —
 * exported for the scoring page's what-if risk preview (wave #77): the
 * client computes it with the EXACT server math, never a parallel formula.
 */
export function computeAttractiveness(
  scores: CriterionScores,
  unknownCriteria: CriterionKey[] = []
): number {
  return dimensionScore(ATTRACTIVENESS_MIX, scores, new Set(unknownCriteria));
}

export function computeFinalScore(
  scores: CriterionScores,
  unknownCriteria: CriterionKey[] = []
): ScoringResult {
  const unknown = new Set(unknownCriteria);
  for (const c of CRITERIA) {
    assertInRange(c.key, scores[c.key]);
  }
  const breakdown: ScoreBreakdownItem[] = [];
  let weighted = 0;
  for (const c of CRITERIA) {
    const effective = unknown.has(c.key) ? NEUTRAL : scores[c.key];
    const contribution = effective * c.weight;
    weighted += contribution;
    breakdown.push({
      key: c.key,
      label: c.label,
      score: scores[c.key],
      weight: c.weight,
      contribution,
      unknown: unknown.has(c.key),
    });
  }
  const finalScore = Math.round((weighted / WEIGHT_SUM) * 10) / 10;
  return { finalScore, breakdown, weightSum: WEIGHT_SUM };
}

/* ------------------------- three independent scores ------------------------- */

export interface EvidenceContext {
  /** Number of research links attached to the idea. */
  researchLinkCount: number;
  /** Linked experiment outcome: none yet / validated / rejected / undetermined. */
  experimentResult: "NONE" | "VALIDATED" | "REJECTED" | "UNDETERMINED";
  /** Evidence items linked to the idea's project (or idea itself). */
  evidenceCount: number;
  /** Fields the user explicitly confirmed or edited after AI extraction. */
  confirmedFieldCount: number;
  /** MANUAL = user scored it personally. */
  source: string;
}

/**
 * Evidence validity score — a documented deterministic heuristic over the
 * user's OWN recorded evidence. It measures "how much verifiable material
 * backs this idea", not market truth. AI analysis is never evidence.
 */
export function computeEvidenceScore(ctx: EvidenceContext): number {
  let s = 0;
  if (ctx.researchLinkCount >= 1) s += 30;
  if (ctx.experimentResult === "VALIDATED") s += 25;
  else if (ctx.experimentResult === "REJECTED") s += 15;
  else if (ctx.experimentResult === "UNDETERMINED") s += 10;
  // Tiering, one readable branch (decision #37): ≥3 evidence items earn 25,
  // 1-2 earn 20. The old form had an unreachable `else if (>=3) +25` plus a
  // compensating `+5` — same net numbers, but a trap for the next editor.
  if (ctx.evidenceCount >= 3) s += 25;
  else if (ctx.evidenceCount >= 1) s += 20;
  if (ctx.confirmedFieldCount >= 3) s += 15;
  if (ctx.source === "MANUAL") s += 10;
  return Math.min(100, s);
}

export interface IndependentScores {
  /** جاذبه‌ی ایده — market-side appeal (0..100) */
  attractiveness: number;
  /** تناسب با شرایط کاربر — fit with skills/capital/time (0..100) */
  profileFit: number;
  /** اعتبار شواهد — how much real evidence backs it (0..100) */
  evidence: number;
}

export function computeIndependentScores(
  scores: CriterionScores,
  evidence: EvidenceContext,
  unknownCriteria: CriterionKey[] = []
): IndependentScores {
  const unknown = new Set(unknownCriteria);
  return {
    attractiveness: dimensionScore(ATTRACTIVENESS_MIX, scores, unknown),
    profileFit: dimensionScore(PROFILE_FIT_MIX, scores, unknown),
    evidence: computeEvidenceScore(evidence),
  };
}

/* ------------------------------- idea buckets ------------------------------- */

export type IdeaBucket =
  | "EXECUTE_FIRST"
  | "NEEDS_RESEARCH"
  | "MERGE_CANDIDATE"
  | "FUTURE_FIT"
  | "HIGH_RISK"
  | "ARCHIVED";

export const BUCKET_LABELS: Record<IdeaBucket, string> = {
  EXECUTE_FIRST: "اولویت اجرا",
  NEEDS_RESEARCH: "نیازمند تحقیق بیشتر",
  MERGE_CANDIDATE: "کاندید ادغام",
  FUTURE_FIT: "مناسب آینده",
  HIGH_RISK: "پرریسک",
  ARCHIVED: "آرشیو",
};

export interface BucketInput {
  status: string; // BACKLOG | ARCHIVED
  attractiveness: number;
  profileFit: number;
  evidence: number;
  /** Highest lexical similarity with another own idea (0..1), if any. */
  topSimilarity?: number;
}

export interface BucketResult {
  bucket: IdeaBucket;
  reason: string; // Persian, explainable
}

/**
 * The HIGH_RISK equation as the single documented constant pair — wave #77
 * makes it importable so the UI's live risk preview can never drift from
 * the classifier: attractive (≥65) but almost no real evidence (≤25).
 */
export const HIGH_RISK_RULE = { attractivenessMin: 65, evidenceMax: 25 } as const;

/** The risk predicate itself — one source of truth for classifier and UI. */
export function isHighRiskState(attractiveness: number, evidence: number): boolean {
  return (
    attractiveness >= HIGH_RISK_RULE.attractivenessMin &&
    evidence <= HIGH_RISK_RULE.evidenceMax
  );
}

/**
 * Deterministic, documented classification. Order matters:
 *  1. ARCHIVED              — user archived it
 *  2. MERGE_CANDIDATE       — ≥60% lexical overlap with another own idea
 *  3. HIGH_RISK             — attractive (≥65) but almost no evidence (≤25)
 *  4. EXECUTE_FIRST         — strong fit (≥65) + attractive (≥60) + evidence (≥40)
 *  5. FUTURE_FIT            — attractive (≥55) but poor fit (<50)
 *  6. NEEDS_RESEARCH        — everything else (default)
 */
export function classifyBucket(input: BucketInput): BucketResult {
  if (input.status === "ARCHIVED") {
    return { bucket: "ARCHIVED", reason: "کاربر این ایده را آرشیو کرده است." };
  }
  if ((input.topSimilarity ?? 0) >= 0.6) {
    return {
      bucket: "MERGE_CANDIDATE",
      reason: `با یکی از ایده‌های قبلی هم‌پوشانی بالایی دارد (${Math.round((input.topSimilarity ?? 0) * 100)}٪) — ادغام یا تفکیک را بررسی کنید.`,
    };
  }
  if (isHighRiskState(input.attractiveness, input.evidence)) {
    return {
      bucket: "HIGH_RISK",
      reason: "جاذبه‌ی بالا اما شواهد واقعی تقریباً صفر است — قبل از هر اقدام، تحقیق و آزمایش الزامی است.",
    };
  }
  if (input.profileFit >= 65 && input.attractiveness >= 60 && input.evidence >= 40) {
    return {
      bucket: "EXECUTE_FIRST",
      reason: "هم‌تراز با شرایط شما، جاذبه‌ی کافی و شواهد پشتیبان دارد — کاندید اجرا.",
    };
  }
  if (input.attractiveness >= 55 && input.profileFit < 50) {
    return {
      bucket: "FUTURE_FIT",
      reason: "ایده جذاب است اما الان با مهارت/سرمایه/زمان شما هم‌خوان نیست — به آینده موکول شود.",
    };
  }
  return {
    bucket: "NEEDS_RESEARCH",
    reason: "هنوز شواهد یا تناسب کافی برای تصمیم اجرا وجود ندارد — تحقیق بیشتر لازم است.",
  };
}

/* ------------------------- v1 → v2 migration mapping ------------------------- */

export interface LegacySixScores {
  revenue: number;
  feasibility: number;
  capital: number;
  automation: number;
  customerReach: number;
  speed: number;
}

/**
 * Map a legacy 6-criterion score row onto the 8-criterion v2 shape.
 * problemIntensity / competitiveEdge were never assessed in v1 → neutral 50
 * plus an explicit unknown flag (never presented as a real judgment).
 */
export function migrateSixToEight(
  legacy: LegacySixScores
): { scores: CriterionScores; unknownCriteria: CriterionKey[] } {
  return {
    scores: {
      revenue: legacy.revenue,
      problemIntensity: NEUTRAL,
      technicalFeasibility: legacy.feasibility,
      lowCapital: legacy.capital,
      automation: legacy.automation,
      customerReach: legacy.customerReach,
      testSpeed: legacy.speed,
      competitiveEdge: NEUTRAL,
    },
    unknownCriteria: ["problemIntensity", "competitiveEdge"],
  };
}

/** Tier labels for UI display only — thresholds documented, deterministic. */
export function scoreTier(finalScore: number): { label: string; tone: "good" | "ok" | "weak" } {
  if (finalScore >= 70) return { label: "امتیاز بالا — کاندید تبدیل به پروژه", tone: "good" };
  if (finalScore >= 50) return { label: "امتیاز متوسط — نیاز به تحقیق بیشتر", tone: "ok" };
  return { label: "امتیاز پایین — در صف انتظار بماند", tone: "weak" };
}
