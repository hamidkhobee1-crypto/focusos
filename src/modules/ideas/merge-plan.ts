/**
 * Merge plan — the single source of truth for WHAT an idea merge does.
 *
 * Both the preview API and the executing merge compose their behaviour from
 * buildMergePlan, so what the user confirms is byte-for-byte what happens.
 * Pure module (no db / no network) — unit-tested directly.
 *
 * Merge semantics (unchanged from فاز B, now fully visible before confirm):
 *  - only EMPTY text fields of the primary are filled from the absorbed idea
 *    (nothing is ever overwritten);
 *  - tags are unioned (deduped), research links are unioned by URL;
 *  - provenance of a taken field travels from the absorbed idea when the
 *    primary has no entry of its own;
 *  - the absorbed idea is ARCHIVED (never deleted) with an explicit note.
 */

import type { FieldProvenanceEntry } from "@/lib/provenance";
import { parseFieldSources } from "@/lib/provenance";

function parseStringArrayField(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function parseLinkArrayField(raw: string): Array<{ title: string; url: string }> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (l): l is { title: string; url: string } =>
        !!l && typeof l === "object" && typeof (l as Record<string, unknown>).url === "string"
    );
  } catch {
    return [];
  }
}

/** Text fields considered by the merge (machine names). */
export const MERGEABLE_TEXT_FIELDS = [
  "description",
  "problem",
  "targetCustomer",
  "revenueModel",
  "capitalNotes",
  "difficultyNotes",
  "riskNotes",
  "category",
] as const;

export type MergeableField = (typeof MERGEABLE_TEXT_FIELDS)[number];

/** Persian labels for the merge preview UI — single source of truth. */
export const MERGE_FIELD_LABELS: Record<MergeableField, string> = {
  description: "توضیح",
  problem: "مسئله",
  targetCustomer: "مشتری هدف",
  revenueModel: "مدل درآمد",
  capitalNotes: "یادداشت سرمایه",
  difficultyNotes: "یادداشت دشواری",
  riskNotes: "ریسک‌ها",
  category: "دسته‌بندی",
};

/** The exact shape of an Idea row the plan needs — plain strings, testable. */
export type MergeIdeaRow = {
  title: string;
  tags: string;
  researchLinks: string;
  fieldSources: string;
} & Record<MergeableField, string>;

export interface MergePlanField {
  field: MergeableField;
  label: string;
}

export interface MergePlan {
  /** Empty primary fields that WILL be filled from the absorbed idea. */
  fieldsTaken: MergePlanField[];
  /** Primary fields already filled — they stay untouched (kept, never overwritten). */
  fieldsKept: MergePlanField[];
  /** Tags the union will ADD to the primary (deduped, order-preserving). */
  tagsToAdd: string[];
  /** New research links the union will ADD (deduped by URL). */
  linksToAddCount: number;
  /** The absorbed idea carries its own analytic score row. */
  absorbHasScores: boolean;
  /** Honest Persian paragraph shown in the confirm dialog. */
  summary: string;
  /** The exact note appended to the primary's description on execution. */
  notePreview: string;
}

function faList(items: readonly string[]): string {
  return items.join("، ");
}

/**
 * Compose the complete merge plan WITHOUT writing anything. `absorbHasScores`
 * is passed in by the caller (a DB lookup) so this function stays pure.
 */
export function buildMergePlan(
  primary: MergeIdeaRow,
  absorb: MergeIdeaRow,
  absorbHasScores: boolean,
  today = new Date().toISOString().slice(0, 10)
): MergePlan {
  const fieldsTaken: MergePlanField[] = [];
  const fieldsKept: MergePlanField[] = [];
  const copied: Record<string, string> = {};
  for (const field of MERGEABLE_TEXT_FIELDS) {
    if (!primary[field].trim() && absorb[field].trim()) {
      copied[field] = absorb[field];
      fieldsTaken.push({ field, label: MERGE_FIELD_LABELS[field] });
    } else if (primary[field].trim()) {
      fieldsKept.push({ field, label: MERGE_FIELD_LABELS[field] });
    }
  }

  const primaryTags = parseStringArrayField(primary.tags);
  const absorbTags = parseStringArrayField(absorb.tags);
  const tagsToAdd = absorbTags.filter((t) => !primaryTags.includes(t));

  const primaryUrls = new Set(
    parseLinkArrayField(primary.researchLinks).map((l) => l.url.trim()).filter(Boolean)
  );
  const linksToAddCount = parseLinkArrayField(absorb.researchLinks).filter((l) => {
    const url = l.url.trim();
    return url && !primaryUrls.has(url);
  }).length;

  const takenNames = fieldsTaken.map((f) => f.label);
  const parts: string[] = [];
  parts.push(
    takenNames.length > 0
      ? `فیلدهای خالی ایدهٔ اصلی از ایدهٔ دوم پر می‌شود: ${faList(takenNames)}.`
      : "هیچ فیلدی منتقل نمی‌شود — همهٔ فیلدهای ایدهٔ اصلی از قبل پُر است."
  );
  parts.push(
    fieldsKept.length > 0
      ? `این فیلدهای ایدهٔ اصلی دست‌نخورده می‌مانند: ${faList(fieldsKept.map((f) => f.label))}.`
      : ""
  );
  parts.push(
    tagsToAdd.length > 0
      ? `${formatFaDigits(tagsToAdd.length)} برچسب جدید اضافه می‌شود: ${faList(tagsToAdd)}.`
      : "برچسب جدیدی اضافه نمی‌شود."
  );
  parts.push(
    linksToAddCount > 0
      ? `${formatFaDigits(linksToAddCount)} لینک تحقیق جدید اضافه می‌شود.`
      : "لینک تحقیق جدیدی اضافه نمی‌شود."
  );
  if (absorbHasScores) {
    parts.push(
      "توجه: امتیاز تحلیلی ثبت‌شدهٔ ایدهٔ دوم با آرشیو حفظ می‌شود ولی به ایدهٔ اصلی منتقل نمی‌شود."
    );
  }

  const takenMachineNames = fieldsTaken.map((f) => f.field);
  const notePreview =
    `\n\n[ادغام در ${today} — از ایدهٔ «${absorb.title}» ` +
    (takenNames.length > 0
      ? `این فیلدها منتقل شد: ${faList(takenMachineNames)}]`
      : `محتوای متن جدیدی منتقل نشد])`);

  return {
    fieldsTaken,
    fieldsKept,
    tagsToAdd,
    linksToAddCount,
    absorbHasScores,
    summary: parts.filter(Boolean).join(" "),
    notePreview,
  };
}

/** Latin digits → Persian digits (display only). */
function formatFaDigits(n: number): string {
  return String(n).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

/* --------------------------- shared parse helpers --------------------------- */

/**
 * Provenance travel — exported for the executing service. A field copied from
 * the absorbed idea inherits ITS ledger entry only when the primary has none
 * (source stays honest — no invented confirmations).
 */
export function travelProvenance(
  primaryLedger: Record<string, FieldProvenanceEntry>,
  absorbLedger: Record<string, FieldProvenanceEntry>,
  takenFields: readonly MergeableField[]
): void {
  for (const field of takenFields) {
    if (!primaryLedger[field] && absorbLedger[field]) {
      primaryLedger[field] = absorbLedger[field];
    }
  }
}

/** Re-exported so the service and tests import from one place. */
export { parseFieldSources, parseStringArrayField, parseLinkArrayField };
