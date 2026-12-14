/**
 * Wave #56 — the idea comparison board (میز مقایسهٔ ایده‌ها) — pure,
 * deterministic, unit-tested. The user's core decision ("which idea do I
 * actually run?") gets an honest side-by-side view of the ALREADY-STORED
 * scoring-v2 rows; nothing here recomputes, re-weights or invents numbers.
 *
 * Honesty contract (same DNA as the scoring engine and the radar):
 * - The board renders stored values only. Unknown criteria (migrated rows /
 *   never-assessed) render «نامشخص» and can never win a row — the neutral-50
 *   value stored in the DB is deliberately NOT shown as if it were judged.
 * - "Best in a row" only exists when a STRICT unique maximum among known
 *   values exists; an exact tie leaves the row unmarked — the board never
 *   fabricates a winner.
 * - topId follows the same rule on the final score; a tie yields no top idea
 *   and the advisory says so plainly.
 * - Everything is ADVISORY: the advisory line states that the comparison is
 *   built from the user's own recorded scores and is not market evidence.
 *
 * Pure functions only — no DB, no network. The endpoint
 * (GET /api/ideas/compare) supplies the stored rows; the client selects 2–4
 * ideas and this builder shapes the table.
 */

import { CRITERIA, type CriterionKey } from "@/modules/scoring/engine";

/** Selection bounds — 2 ideas to compare, 4 maximum (readable table). */
export const COMPARISON_MIN = 2;
export const COMPARISON_MAX = 4;

export interface ComparisonIdeaInput {
  id: string;
  title: string;
  /** The stored v2 criterion scores (0..100 ints). */
  scores: Record<CriterionKey, number>;
  /** Criteria that were never really assessed — rendered «نامشخص». */
  unknownCriteria: readonly string[];
  /** The stored final score (the engine's own output, never recomputed here). */
  finalScore: number;
  /** The three stored independent scores. */
  attractiveness: number;
  profileFit: number;
  evidence: number;
}

export interface ComparisonCell {
  /** null = unknown/not assessed — must never be displayed as a number. */
  value: number | null;
  unknown: boolean;
  /** Best in row — only on a strict unique max among known values. */
  best: boolean;
}

export interface ComparisonRow {
  key: string;
  label: string;
  /** Criterion weight in percent; 0 for independent/final rows. */
  weight: number;
  cells: ComparisonCell[];
}

export interface ComparisonResult {
  columns: Array<{ id: string; title: string; finalScore: number }>;
  /** 8 weighted criteria + 3 independent scores, in engine order. */
  rows: ComparisonRow[];
  finalRow: ComparisonRow;
  /** Highest final score — null on an exact tie (no fabricated winner). */
  topId: string | null;
  tie: boolean;
  advisory: string;
}

const INDEPENDENT_DEFS: Array<{ key: "attractiveness" | "profileFit" | "evidence"; label: string; pick: (i: ComparisonIdeaInput) => number }> = [
  { key: "attractiveness", label: "جاذبه‌ی ایده", pick: (i) => i.attractiveness },
  { key: "profileFit", label: "تناسب با شرایط شما", pick: (i) => i.profileFit },
  { key: "evidence", label: "اعتبار شواهد", pick: (i) => i.evidence },
];

const ADVISORY_TAIL = "این مقایسه فقط بر پایهٔ امتیازهای ثبت‌شدهٔ خودتان است؛ مشورتی است و مدرک بازار یا جایگزین آزمون واقعی نیست.";

/**
 * Shape the comparison table. Order-preserving (the caller decides column
 * order); duplicate ids are dropped defensively (first occurrence wins).
 * Returns null outside 2..4 ideas — the caller renders its own honest hint.
 */
export function buildIdeaComparison(
  inputs: readonly ComparisonIdeaInput[]
): ComparisonResult | null {
  if (inputs.length < COMPARISON_MIN || inputs.length > COMPARISON_MAX) return null;

  const seen = new Set<string>();
  const ideas: ComparisonIdeaInput[] = [];
  for (const input of inputs) {
    if (seen.has(input.id)) continue;
    seen.add(input.id);
    ideas.push(input);
  }
  if (ideas.length < COMPARISON_MIN) return null;

  const cellsFor = (pick: (i: ComparisonIdeaInput) => number, unknownOf: (i: ComparisonIdeaInput) => boolean): ComparisonCell[] => {
    const values = ideas.map((idea) => ({
      idea,
      unknown: unknownOf(idea),
      value: pick(idea),
    }));
    // Best = STRICT unique max among the KNOWN values only.
    let bestIndex = -1;
    let bestValue = -Infinity;
    let tie = false;
    values.forEach((v, index) => {
      if (v.unknown) return;
      if (v.value > bestValue) {
        bestValue = v.value;
        bestIndex = index;
        tie = false;
      } else if (v.value === bestValue) {
        tie = true;
      }
    });
    return values.map((v, index) => ({
      value: v.unknown ? null : v.value,
      unknown: v.unknown,
      best: !tie && index === bestIndex,
    }));
  };

  const rows: ComparisonRow[] = [];
  for (const def of CRITERIA) {
    rows.push({
      key: def.key,
      label: def.label,
      weight: def.weight,
      cells: cellsFor(
        (i) => i.scores[def.key],
        (i) => i.unknownCriteria.includes(def.key)
      ),
    });
  }
  for (const def of INDEPENDENT_DEFS) {
    rows.push({
      key: def.key,
      label: def.label,
      weight: 0,
      cells: cellsFor(def.pick, () => false),
    });
  }
  const finalRow: ComparisonRow = {
    key: "finalScore",
    label: "امتیاز نهایی",
    weight: 0,
    cells: cellsFor((i) => i.finalScore, () => false),
  };

  // Top idea: strict unique max of the stored final score — a tie selects
  // nobody (the board never picks a winner out of nowhere).
  let topId: string | null = null;
  let topValue = -Infinity;
  let tie = false;
  ideas.forEach((idea) => {
    if (idea.finalScore > topValue) {
      topValue = idea.finalScore;
      topId = idea.id;
      tie = false;
    } else if (idea.finalScore === topValue) {
      tie = true;
    }
  });
  if (tie) topId = null;

  const topTitle = tie
    ? null
    : ideas.find((i) => i.id === topId)?.title ?? null;
  const advisory = tie
    ? `امتیاز نهایی این ایده‌ها برابر است — مقایسه‌گر عمداً برنده‌ای انتخاب نمی‌کند؛ با شواهد بیشتر تصمیم بگیرید. ${ADVISORY_TAIL}`
    : `بر پایهٔ امتیاز نهایی، «${topTitle}» بالاترین امتیاز را دارد؛ با این حال این فقط رتبه‌بندی اعداد ثبت‌شده است نه حکم نهایی. ${ADVISORY_TAIL}`;

  return {
    columns: ideas.map((i) => ({ id: i.id, title: i.title, finalScore: i.finalScore })),
    rows,
    finalRow,
    topId,
    tie,
    advisory,
  };
}

/**
 * Parse the stored unknownCriteria JSON defensively — a corrupt row degrades
 * to an empty list (no unknowns claimed), never a guess.
 */
export function parseUnknownCriteria(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string");
  } catch {
    return [];
  }
}

/* ---------------------------------------------------------------------------
 * Wave #59 — the deep-profile half of the comparison board (مقایسهٔ عمیق).
 *
 * Wave #57 gave every idea a structured deep profile (revenue paths,
 * features, competitor analysis with pros/cons); wave #56 gave the decision
 * "which idea do I run next?" a side-by-side board built ONLY from stored
 * scores. This module joins the two: the board's second table renders the
 * STORED deep rows of the selected ideas.
 *
 * Honesty contract (same DNA as the scoring table above, one rule tighter):
 * - Stored content is rendered verbatim (clamped to the schema caps by the
 *   defensive parser) — nothing is inferred, summarized or invented.
 * - A qualitative list cannot be ranked: this table has NO best-marking and
 *   NO winner — richer registration is not a better idea, and the advisory
 *   says so plainly.
 * - An empty cell means «not recorded yet», never «does not exist».
 * - The defensive parser mirrors the wire truth: corrupt JSON degrades to
 *   empty arrays, malformed entries are dropped, string fields are clamped
 *   to the same caps the form enforced — never a crash, never a guess.
 * ------------------------------------------------------------------------- */

/** Same caps the idea form schema enforces (max 8 rows per array). */
export const DEEP_ARRAY_CAP = 8;
/** How many stored entries a table cell shows before «N مورد دیگر». */
export const DEEP_CELL_VISIBLE = 3;

export interface DeepRevenuePathView {
  model: string;
  pricing: string;
  notes: string;
}
export interface DeepFeatureView {
  title: string;
  detail: string;
}
export interface DeepCompetitorView {
  name: string;
  url: string;
  capabilities: string;
  pros: string;
  cons: string;
}
/** Wave 67 — the comprehensive registration profile families. */
export interface DeepStrengthView {
  point: string;
  why: string;
}
export interface DeepWeaknessView {
  point: string;
  fix: string;
}
export interface DeepProductionStepView {
  stage: string;
  detail: string;
}
export interface DeepAdvertisingChannelView {
  channel: string;
  tactic: string;
  notes: string;
}
export interface DeepAcquisitionChannelView {
  channel: string;
  approach: string;
  notes: string;
}

export interface DeepProfileArrays {
  revenuePaths: DeepRevenuePathView[];
  features: DeepFeatureView[];
  competitors: DeepCompetitorView[];
  strengths: DeepStrengthView[];
  weaknesses: DeepWeaknessView[];
  productionSteps: DeepProductionStepView[];
  advertisingChannels: DeepAdvertisingChannelView[];
  acquisitionChannels: DeepAcquisitionChannelView[];
}

export interface DeepProfileIdeaInput extends DeepProfileArrays {
  id: string;
  title: string;
}

export interface DeepProfileEntry {
  /** Up to DEEP_CELL_VISIBLE stored display lines, in stored order. */
  items: string[];
  /** Stored entries beyond the visible bound — «N مورد دیگر». */
  overflow: number;
  /** Stored entries in total; 0 = honestly empty cell. */
  total: number;
  /** Competitors row only: entries carrying a real source URL (#57 RESEARCHED backing). */
  researched: number;
}

export interface DeepProfileRow {
  key:
    | "revenuePaths"
    | "features"
    | "competitors"
    | "strengths"
    | "weaknesses"
    | "productionSteps"
    | "advertisingChannels"
    | "acquisitionChannels";
  label: string;
  cells: DeepProfileEntry[];
}

export interface DeepProfileResult {
  columns: Array<{ id: string; title: string }>;
  rows: DeepProfileRow[];
  /** Per-idea one-line completeness summary (Persian digits), column order. */
  summaries: Array<{ id: string; text: string }>;
  advisory: string;
}

const clampStr = (raw: unknown, max: number): string =>
  typeof raw === "string" ? raw.trim().slice(0, max) : "";

/**
 * Defensive parse of the three stored JSON columns. A corrupt column
 * degrades to an empty array; a malformed entry is dropped (never repaired
 * with a guess); every string is clamped to the form's own caps. This is the
 * single parse the wire truth flows through — the pure builder below takes
 * these arrays as-is.
 */
export function parseStoredDeepProfile(raw: {
  revenuePaths?: unknown;
  features?: unknown;
  competitors?: unknown;
  strengths?: unknown;
  weaknesses?: unknown;
  productionSteps?: unknown;
  advertisingChannels?: unknown;
  acquisitionChannels?: unknown;
}): DeepProfileArrays {
  const parseArray = (value: unknown): Record<string, unknown>[] => {
    if (!Array.isArray(value)) return [];
    return value.filter(
      (x): x is Record<string, unknown> =>
        !!x && typeof x === "object" && !Array.isArray(x)
    );
  };

  const revenuePaths = parseArray(raw.revenuePaths)
    .slice(0, DEEP_ARRAY_CAP)
    .map((x) => ({
      model: clampStr(x["model"], 120),
      pricing: clampStr(x["pricing"], 200),
      notes: clampStr(x["notes"], 600),
    }))
    .filter((x) => x.model.length > 0);

  const features = parseArray(raw.features)
    .slice(0, DEEP_ARRAY_CAP)
    .map((x) => ({
      title: clampStr(x["title"], 120),
      detail: clampStr(x["detail"], 600),
    }))
    .filter((x) => x.title.length > 0);

  const competitors = parseArray(raw.competitors)
    .slice(0, DEEP_ARRAY_CAP)
    .map((x) => ({
      name: clampStr(x["name"], 120),
      url: clampStr(x["url"], 500),
      capabilities: clampStr(x["capabilities"], 600),
      pros: clampStr(x["pros"], 600),
      cons: clampStr(x["cons"], 600),
    }))
    .filter((x) => x.name.length > 0);

  // Wave 67 — the comprehensive families, same defensive clamp + filter.
  const strengths = parseArray(raw.strengths)
    .slice(0, DEEP_ARRAY_CAP)
    .map((x) => ({
      point: clampStr(x["point"], 120),
      why: clampStr(x["why"], 600),
    }))
    .filter((x) => x.point.length > 0);
  const weaknesses = parseArray(raw.weaknesses)
    .slice(0, DEEP_ARRAY_CAP)
    .map((x) => ({
      point: clampStr(x["point"], 120),
      fix: clampStr(x["fix"], 600),
    }))
    .filter((x) => x.point.length > 0);
  const productionSteps = parseArray(raw.productionSteps)
    .slice(0, DEEP_ARRAY_CAP)
    .map((x) => ({
      stage: clampStr(x["stage"], 120),
      detail: clampStr(x["detail"], 600),
    }))
    .filter((x) => x.stage.length > 0);
  const advertisingChannels = parseArray(raw.advertisingChannels)
    .slice(0, DEEP_ARRAY_CAP)
    .map((x) => ({
      channel: clampStr(x["channel"], 120),
      tactic: clampStr(x["tactic"], 600),
      notes: clampStr(x["notes"], 600),
    }))
    .filter((x) => x.channel.length > 0);
  const acquisitionChannels = parseArray(raw.acquisitionChannels)
    .slice(0, DEEP_ARRAY_CAP)
    .map((x) => ({
      channel: clampStr(x["channel"], 120),
      approach: clampStr(x["approach"], 600),
      notes: clampStr(x["notes"], 600),
    }))
    .filter((x) => x.channel.length > 0);

  return {
    revenuePaths,
    features,
    competitors,
    strengths,
    weaknesses,
    productionSteps,
    advertisingChannels,
    acquisitionChannels,
  };
}

const faDigits = (n: number): string =>
  String(n).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);

const ADVISORY_DEEP =
  "این جدول فقط محتوای ثبت‌شدهٔ پروفایل عمیق خودتان را نمایش می‌دهد — خالی بودن یعنی هنوز ثبت نشده نه نبودِ امکان یا رقیب؛ شمار بیشتر لزوماً ایدهٔ بهتر نیست و این نمایش مدرک بازار نیست.";

/**
 * Shape the deep-profile table (wave #59). Same selection bounds and dedupe
 * as the scoring board (first occurrence wins); NO winner logic anywhere —
 * a qualitative list is displayed, never ranked.
 */
export function buildDeepProfileComparison(
  inputs: readonly DeepProfileIdeaInput[]
): DeepProfileResult | null {
  if (inputs.length < COMPARISON_MIN || inputs.length > COMPARISON_MAX) return null;

  const seen = new Set<string>();
  const ideas: DeepProfileIdeaInput[] = [];
  for (const input of inputs) {
    if (seen.has(input.id)) continue;
    seen.add(input.id);
    ideas.push(input);
  }
  if (ideas.length < COMPARISON_MIN) return null;

  // Defense in depth: the wire parser already normalized these arrays; the
  // pure builder re-normalizes so it stays correct under any future caller.
  const normalized = ideas.map((idea) => ({
    id: idea.id,
    title: idea.title,
    ...parseStoredDeepProfile(idea),
  }));

  const cellFor = (
    idea: (typeof normalized)[number],
    lines: string[]
  ): DeepProfileEntry => ({
    items: lines.slice(0, DEEP_CELL_VISIBLE),
    overflow: Math.max(0, lines.length - DEEP_CELL_VISIBLE),
    total: lines.length,
    researched: 0,
  });

  const revenueRow: DeepProfileRow = {
    key: "revenuePaths",
    label: "راه‌های درآمدی",
    cells: normalized.map((idea) =>
      cellFor(
        idea,
        idea.revenuePaths.map((p) =>
          p.pricing ? `${p.model} — ${p.pricing}` : p.model
        )
      )
    ),
  };
  const featureRow: DeepProfileRow = {
    key: "features",
    label: "امکانات ایده",
    cells: normalized.map((idea) =>
      cellFor(idea, idea.features.map((f) => f.title))
    ),
  };
  const competitorRow: DeepProfileRow = {
    key: "competitors",
    label: "رقبا",
    cells: normalized.map((idea) => ({
      items: idea.competitors.slice(0, DEEP_CELL_VISIBLE).map((c) => c.name),
      overflow: Math.max(0, idea.competitors.length - DEEP_CELL_VISIBLE),
      total: idea.competitors.length,
      // A real stored URL is the #57 RESEARCHED backing — counted verbatim,
      // never upgraded: an empty url stays unverified.
      researched: idea.competitors.filter((c) => c.url.length > 0).length,
    })),
  };

  // Wave 67 — the comprehensive families as board rows. Same display rule:
  // stored content verbatim, capped, never ranked.
  const strengthsRow: DeepProfileRow = {
    key: "strengths",
    label: "مزیت‌های ایده",
    cells: normalized.map((idea) => cellFor(idea, idea.strengths.map((s) => s.point))),
  };
  const weaknessesRow: DeepProfileRow = {
    key: "weaknesses",
    label: "معایب و راه رفع",
    cells: normalized.map((idea) =>
      cellFor(idea, idea.weaknesses.map((w) => (w.fix ? `${w.point} (${w.fix})` : w.point)))
    ),
  };
  const productionRow: DeepProfileRow = {
    key: "productionSteps",
    label: "ساختار تولید",
    cells: normalized.map((idea) => cellFor(idea, idea.productionSteps.map((p) => p.stage))),
  };
  const advertisingRow: DeepProfileRow = {
    key: "advertisingChannels",
    label: "راه‌های تبلیغات",
    cells: normalized.map((idea) => cellFor(idea, idea.advertisingChannels.map((a) => a.channel))),
  };
  const acquisitionRow: DeepProfileRow = {
    key: "acquisitionChannels",
    label: "راه‌های مشتری‌گیری",
    cells: normalized.map((idea) => cellFor(idea, idea.acquisitionChannels.map((a) => a.channel))),
  };

  const summaries = normalized.map((idea) => {
    const nRev = idea.revenuePaths.length;
    const nFeat = idea.features.length;
    const nComp = idea.competitors.length;
    const nStr = idea.strengths.length;
    const nWeak = idea.weaknesses.length;
    const nProd = idea.productionSteps.length;
    const nAdv = idea.advertisingChannels.length;
    const nAcq = idea.acquisitionChannels.length;
    const nRes = idea.competitors.filter((c) => c.url.length > 0).length;
    const isEmpty =
      nRev === 0 &&
      nFeat === 0 &&
      nComp === 0 &&
      nStr === 0 &&
      nWeak === 0 &&
      nProd === 0 &&
      nAdv === 0 &&
      nAcq === 0;
    const text = isEmpty
      ? "پروفایل عمیق ثبت نشده"
      : `${faDigits(nRev)} راه درآمد، ${faDigits(nFeat)} امکان، ${faDigits(nComp)} رقیب${
          nRes > 0 ? ` (${faDigits(nRes)} تحقیق‌شده)` : ""
        }، ${faDigits(nStr)} مزیت، ${faDigits(nWeak)} عیب، ${faDigits(nProd)} مرحلهٔ تولید، ${faDigits(
          nAdv
        )} تبلیغ، ${faDigits(nAcq)} مشتری‌گیری`;
    return { id: idea.id, text };
  });

  return {
    columns: normalized.map((i) => ({ id: i.id, title: i.title })),
    rows: [
      revenueRow,
      featureRow,
      competitorRow,
      strengthsRow,
      weaknessesRow,
      productionRow,
      advertisingRow,
      acquisitionRow,
    ],
    summaries,
    advisory: ADVISORY_DEEP,
  };
}
