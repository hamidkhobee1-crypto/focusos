/**
 * Field provenance ledger — the honest data-source system.
 *
 * Every idea field carries a tag from the 7-tag vocabulary + optional
 * per-field metadata. AI extraction is NEVER user confirmation; nothing is
 * presented as stronger evidence than it really is.
 *
 * Tags (spec §Field Provenance):
 *  - EXTRACTED     : value came from AI intake extraction (unconfirmed)
 *  - RESEARCHED    : value backed by a source the user attached (sourceUrl)
 *  - INFERRED      : value deduced from other known data (not directly stated)
 *  - ESTIMATED     : value is an estimate/approximation by definition
 *  - USER_CONFIRMED: user reviewed the value and explicitly confirmed it
 *                    (also covers values the user typed themselves)
 *  - UNKNOWN       : honestly not known — never filled with a guess
 *  - REJECTED      : user examined the AI value and rejected it
 *
 * Storage shape in Idea.fieldSources (JSON string):
 *  - v2: { [field]: { tag, confidence?, sourceUrl?, reviewedAt?, version } }
 *  - v1 legacy rows: { [field]: "EXTRACTED" | "USER_CONFIRMED" | "USER_EDITED" | "UNKNOWN" }
 *    parsed as { tag, version: 1 } — USER_EDITED reads as USER_CONFIRMED
 *    (the user's own edit is the strongest form of confirmation).
 *
 * Pure functions only — unit-tested. No DB or network access.
 */

import { z } from "zod";

export const FIELD_SOURCE_TAGS = [
  "EXTRACTED",
  "RESEARCHED",
  "INFERRED",
  "ESTIMATED",
  "USER_CONFIRMED",
  "UNKNOWN",
  "REJECTED",
] as const;

export type FieldSourceTag = (typeof FIELD_SOURCE_TAGS)[number];

/** Legacy tag kept for reading old rows; never written again. */
export const LEGACY_FIELD_SOURCE_TAGS = ["MANUAL", "USER_EDITED"] as const;

export const fieldProvenanceSchema = z.object({
  tag: z.enum(FIELD_SOURCE_TAGS),
  /** Self-reported confidence 0..100 (advisory — never presented as proof). */
  confidence: z.number().int().min(0).max(100).optional(),
  /** Research source backing a RESEARCHED value. */
  sourceUrl: z.string().trim().max(500).optional(),
  /** When the user last reviewed this value (ISO string). */
  reviewedAt: z.string().datetime().optional(),
  /** How many times this field's provenance changed — change version. */
  version: z.number().int().min(1).max(9999),
});

export type FieldProvenanceEntry = z.infer<typeof fieldProvenanceSchema>;

/** Strict client payload for tagging a field at create/update time. */
export const fieldFlagSchema = fieldProvenanceSchema
  .omit({ version: true })
  .extend({ tag: z.enum(FIELD_SOURCE_TAGS) });
export type FieldFlag = z.infer<typeof fieldFlagSchema>;

/** Persian labels for the UI (single source of truth). */
export const FIELD_SOURCE_LABELS: Record<FieldSourceTag, string> = {
  EXTRACTED: "استخراج‌شده (تأییدنشده)",
  RESEARCHED: "تحقیق‌شده با منبع",
  INFERRED: "استنباطی",
  ESTIMATED: "برآوردی",
  USER_CONFIRMED: "تأیید کاربر",
  UNKNOWN: "نامشخص",
  REJECTED: "ردشده",
};

/** Tags the user may assign explicitly on top of the base ledger. */
export const USER_ASSIGNABLE_TAGS = [
  "USER_CONFIRMED",
  "UNKNOWN",
  "REJECTED",
  "RESEARCHED",
  "INFERRED",
  "ESTIMATED",
] as const satisfies readonly FieldSourceTag[];

/* ------------------------------ read path ------------------------------ */

function clampEntry(raw: FieldProvenanceEntry): FieldProvenanceEntry {
  return {
    tag: raw.tag,
    ...(raw.confidence !== undefined ? { confidence: raw.confidence } : {}),
    ...(raw.sourceUrl !== undefined && raw.sourceUrl ? { sourceUrl: raw.sourceUrl } : {}),
    ...(raw.reviewedAt !== undefined && raw.reviewedAt ? { reviewedAt: raw.reviewedAt } : {}),
    version: raw.version,
  };
}

/**
 * Parse the stored ledger. Backward compatible with the v1 flat shape
 * ({field: "EXTRACTED"}). Unknown tags/malformed rows are dropped — never
 * guessed — so a corrupt row degrades to "no provenance info" honestly.
 */
export function parseFieldSources(raw: string | null | undefined): Record<string, FieldProvenanceEntry> {
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  const out: Record<string, FieldProvenanceEntry> = {};
  for (const [field, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!/^[a-zA-Z]{1,40}$/.test(field)) continue;
    // v1 legacy: plain string tag (USER_EDITED → USER_CONFIRMED on read).
    if (typeof value === "string") {
      const tag = value === "USER_EDITED" ? "USER_CONFIRMED" : value;
      if ((FIELD_SOURCE_TAGS as readonly string[]).includes(tag)) {
        out[field] = clampEntry({ tag: tag as FieldSourceTag, version: 1 });
      }
      continue;
    }
    const checked = fieldProvenanceSchema.safeParse(value);
    if (checked.success) out[field] = clampEntry(checked.data);
  }
  return out;
}

/** Fields whose provenance counts as user-confirmed for the evidence score. */
export function countConfirmedFields(ledger: Record<string, FieldProvenanceEntry>): number {
  return Object.values(ledger).filter((e) => e.tag === "USER_CONFIRMED").length;
}

/* ------------------------------ write path ------------------------------ */

export interface ComposeInput {
  intakeSource: "MANUAL" | "AI_INTAKE";
  /** Field names the user explicitly confirmed after AI extraction. */
  confirmedFields: readonly string[];
  /** Explicit per-field tags assigned in the review UI (override base). */
  fieldFlags?: Readonly<Record<string, FieldFlag>>;
  /** Previous ledger (on update) — used to bump change versions. */
  previous?: Readonly<Record<string, FieldProvenanceEntry>>;
}

/**
 * Fields the AI intake can extract — the tracked set for AI_INTAKE ideas.
 * title is always user-typed (USER_CONFIRMED); tags/category are aggregates.
 */
export const AI_TRACKED_FIELDS = [
  "description",
  "problem",
  "targetCustomer",
  "revenueModel",
  "capitalNotes",
  "difficultyNotes",
  "riskNotes",
  // Wave 57 — the deep profile arrays ride the same ledger: AI-drafted
  // entries start EXTRACTED and only user action strengthens the tag.
  "revenuePaths",
  "features",
  "competitors",
  // Wave 67 — the comprehensive profile arrays ride the same ledger too.
  "strengths",
  "weaknesses",
  "productionSteps",
  "advertisingChannels",
  "acquisitionChannels",
  "category",
  "tags",
] as const;

/**
 * Compose the full ledger deterministically:
 *  1. base — AI_INTAKE: every tracked field starts EXTRACTED; MANUAL: fields
 *     the user authored are USER_CONFIRMED by definition.
 *  2. confirmedFields → USER_CONFIRMED.
 *  3. fieldFlags override everything (explicit user action wins).
 *  4. version bumps whenever the effective entry changes vs. previous.
 * Unknown field names in flags/confirmed are ignored (defensive).
 */
export function composeFieldSources(input: ComposeInput): Record<string, FieldProvenanceEntry> {
  const ledger: Record<string, FieldProvenanceEntry> = {};
  const known = new Set<string>(AI_TRACKED_FIELDS);
  const confirmed = new Set(
    input.confirmedFields.filter((f) => known.has(f) || f === "title")
  );

  if (input.intakeSource === "AI_INTAKE") {
    for (const f of AI_TRACKED_FIELDS) {
      ledger[f] = { tag: confirmed.has(f) ? "USER_CONFIRMED" : "EXTRACTED", version: 1 };
    }
  } else {
    for (const f of AI_TRACKED_FIELDS) {
      if (confirmed.has(f)) ledger[f] = { tag: "USER_CONFIRMED", version: 1 };
    }
  }

  for (const [field, flag] of Object.entries(input.fieldFlags ?? {})) {
    if (!known.has(field)) continue;
    const entry: FieldProvenanceEntry = {
      tag: flag.tag,
      ...(flag.confidence !== undefined ? { confidence: flag.confidence } : {}),
      ...(flag.sourceUrl ? { sourceUrl: flag.sourceUrl } : {}),
      ...(flag.reviewedAt ? { reviewedAt: flag.reviewedAt } : {}),
      version: 1,
    };
    ledger[field] = entry;
  }

  // Change versioning: any effective change vs. previous bumps the version.
  if (input.previous) {
    for (const [field, next] of Object.entries(ledger)) {
      const prev = input.previous[field];
      if (!prev) continue;
      const sameTag = prev.tag === next.tag;
      const sameMeta =
        (prev.sourceUrl ?? "") === (next.sourceUrl ?? "") &&
        (prev.confidence ?? -1) === (next.confidence ?? -1);
      if (sameTag && sameMeta) {
        ledger[field] = { ...next, version: prev.version };
      } else {
        ledger[field] = { ...next, version: Math.min(9999, prev.version + 1) };
      }
    }
  }
  return ledger;
}

/** Serialize for the DB column (stable key order, JSON string). */
export function serializeFieldSources(ledger: Record<string, FieldProvenanceEntry>): string {
  const sorted = Object.keys(ledger).sort().reduce<Record<string, FieldProvenanceEntry>>((acc, k) => {
    acc[k] = ledger[k];
    return acc;
  }, {});
  return JSON.stringify(sorted);
}

/* --------------------------- update delta path --------------------------- */

/**
 * Apply an incremental provenance delta to an EXISTING ledger (idea update).
 * Untouched fields keep their previous entry untouched — unlike a full
 * recompose, explicit confirmations from earlier saves are never reverted.
 * Each effective change bumps the field's change version.
 */
export function applyProvenanceDelta(
  previous: Readonly<Record<string, FieldProvenanceEntry>>,
  delta: {
    confirmedFields?: readonly string[];
    fieldFlags?: Readonly<Record<string, FieldFlag>>;
  }
): Record<string, FieldProvenanceEntry> {
  const next: Record<string, FieldProvenanceEntry> = { ...previous };
  const known = new Set<string>(AI_TRACKED_FIELDS);
  const bump = (
    prev: FieldProvenanceEntry | undefined,
    entry: Omit<FieldProvenanceEntry, "version">
  ): FieldProvenanceEntry => {
    if (!prev) return { ...entry, version: 1 };
    const sameTag = prev.tag === entry.tag;
    const sameMeta =
      (prev.sourceUrl ?? "") === (entry.sourceUrl ?? "") &&
      (prev.confidence ?? -1) === (entry.confidence ?? -1);
    if (sameTag && sameMeta) return prev;
    return { ...entry, version: Math.min(9999, prev.version + 1) };
  };

  for (const f of delta.confirmedFields ?? []) {
    if (!known.has(f)) continue;
    next[f] = bump(next[f], { tag: "USER_CONFIRMED" });
  }
  for (const [field, flag] of Object.entries(delta.fieldFlags ?? {})) {
    if (!known.has(field)) continue;
    next[field] = bump(next[field], {
      tag: flag.tag,
      ...(flag.confidence !== undefined ? { confidence: flag.confidence } : {}),
      ...(flag.sourceUrl ? { sourceUrl: flag.sourceUrl } : {}),
      ...(flag.reviewedAt ? { reviewedAt: flag.reviewedAt } : {}),
    });
  }
  return next;
}
