/**
 * Ideas service — delete guard (an idea referenced by a project cannot be
 * deleted), similar-idea lookup over the user's own ideas, duplicate-pair
 * scanning, and merge execution composed from the shared merge plan.
 */

import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { writeAudit } from "@/lib/audit";
import { notifyUser, ideaMergedNotification } from "@/lib/notifications";
import { parseFieldSources, serializeFieldSources } from "@/lib/provenance";
import { similarity, pairSimilarityFromTokens, tokenize } from "@/modules/scoring/similar";
import {
  buildMergePlan,
  travelProvenance,
  unionDeepArrays,
  type DeepArrayField,
  type MergePlanField,
  parseStringArrayField,
  parseLinkArrayField,
} from "@/modules/ideas/merge-plan";

/** Union two ideas' research links, deduped by URL (order-preserving). */
function unionLinks(
  primaryRaw: string,
  absorbRaw: string
): Array<{ title: string; url: string }> {
  const seenUrls = new Set<string>();
  const links: Array<{ title: string; url: string }> = [];
  for (const link of [...parseLinkArrayField(primaryRaw), ...parseLinkArrayField(absorbRaw)]) {
    const url = link.url.trim();
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);
    links.push({ title: link.title ?? "", url });
  }
  return links;
}

export async function deleteIdea(userId: string, ideaId: string, ip?: string) {
  const idea = await db.idea.findFirst({ where: { id: ideaId, userId } });
  if (!idea) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");
  const linkedProjects = await db.project.count({ where: { ideaId, userId } });
  if (linkedProjects > 0) {
    throw new ApiError(
      409,
      "IDEA_IN_USE",
      "این ایده به یک پروژه متصل است؛ ابتدا آرشیو کنید یا پروژه را مدیریت کنید."
    );
  }
  await db.$transaction(async (tx) => {
    await tx.ideaScore.deleteMany({ where: { ideaId } });
    await tx.idea.delete({ where: { id: ideaId } });
  });
  await writeAudit({ userId, action: "idea.deleted", entity: "Idea", entityId: ideaId, ip });
  return { id: ideaId };
}

export interface SimilarIdeaRow {
  id: string;
  title: string;
  similarity: number;
  sharedTokens: string[];
}

export interface DuplicatePair {
  /** The older idea — the default primary (stays) when merging this pair. */
  aId: string;
  aTitle: string;
  /** The newer idea — the default absorbed (archived) side. */
  bId: string;
  bTitle: string;
  similarity: number;
  sharedTokens: string[];
}

/**
 * Scan the user's WHOLE backlog (up to 200 most recent ideas) for duplicate
 * pairs — proactive duplicate management instead of per-idea checking only.
 * Pure CPU: ≤200 ideas → ≤19,900 pairs, each a cheap token-set intersection.
 * Default primary is the OLDER idea (earlier createdAt) so merging a pair
 * keeps the original and archives the later duplicate; the UI can flip.
 */
export async function findDuplicatePairs(userId: string, limit = 10): Promise<DuplicatePair[]> {
  const ideas = await db.idea.findMany({
    where: { userId, status: "BACKLOG" },
    select: { id: true, title: true, createdAt: true },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  const tokenSets = ideas.map((i) => new Set(tokenize(i.title)));
  const tokenCounts = ideas.map((i) => tokenize(i.title).length);
  const pairs: DuplicatePair[] = [];
  for (let i = 0; i < ideas.length; i++) {
    for (let j = i + 1; j < ideas.length; j++) {
      // One honest similarity verdict (decision #37): the same pairSimilarity
      // the list bucketing uses — Jaccard threshold + containment rule.
      const { score, sharedTokens, similar } = pairSimilarityFromTokens(
        tokenSets[i],
        tokenSets[j],
        tokenCounts[i],
        tokenCounts[j]
      );
      if (!similar) continue;
      pairs.push({
        aId: ideas[i].id,
        aTitle: ideas[i].title,
        bId: ideas[j].id,
        bTitle: ideas[j].title,
        similarity: Math.round(score * 100) / 100,
        sharedTokens: sharedTokens.slice(0, 8),
      });
    }
  }
  return pairs.sort((a, b) => b.similarity - a.similarity).slice(0, limit);
}

export async function findSimilarIdeas(
  userId: string,
  title: string,
  excludeIdeaId?: string
): Promise<SimilarIdeaRow[]> {
  const ideas = await db.idea.findMany({
    where: { userId, status: "BACKLOG", ...(excludeIdeaId ? { id: { not: excludeIdeaId } } : {}) },
    select: { id: true, title: true },
    take: 200,
  });
  return ideas
    .map((i) => {
      const s = similarity(title, i.title);
      return {
        id: i.id,
        title: i.title,
        similarity: Math.round(s.score * 100) / 100,
        sharedTokens: s.sharedTokens.slice(0, 8),
      };
    })
    .filter((r) => r.similarity >= 0.2)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, 5);
}

/* --------------------------------- merge --------------------------------- */

export interface MergeIdeasResult {
  primary: {
    id: string;
    title: string;
    description: string;
    status: string;
    fieldSources: string;
    tags: string;
    researchLinks: string;
  };
  absorbed: { id: string; title: string; status: string; description: string };
  fieldsTaken: string[];
}

/**
 * Merge two of the user's own BACKLOG ideas. The primary stays; the absorbed
 * idea is ARCHIVED (never deleted — history is preserved) with an explicit
 * Persian note in its description. Empty text fields of the primary are filled
 * from the absorbed idea; tags and research links are unioned; the absorbed
 * idea's provenance entries travel with the copied fields. Everything runs in
 * one transaction and is audit-logged (idea.merged).
 *
 * The execution is composed from `buildMergePlan` — the same pure function the
 * preview API shows the user — so the confirmed plan and the executed write can
 * never drift apart.
 */
export async function mergeIdeas(
  userId: string,
  primaryId: string,
  absorbId: string,
  ip?: string
): Promise<MergeIdeasResult> {
  if (primaryId === absorbId) {
    throw new ApiError(400, "IDEA_MERGE_SAME", "یک ایده نمی‌تواند با خودش ادغام شود.");
  }
  const [primary, absorb] = await Promise.all([
    db.idea.findFirst({ where: { id: primaryId, userId } }),
    db.idea.findFirst({ where: { id: absorbId, userId } }),
  ]);
  if (!primary || !absorb) {
    throw new ApiError(
      404,
      "IDEA_NOT_FOUND",
      "ایده‌ها یافت نشدند یا متعلق به شما نیستند."
    );
  }
  if (primary.status !== "BACKLOG" || absorb.status !== "BACKLOG") {
    throw new ApiError(
      409,
      "IDEA_MERGE_STATUS",
      "ادغام فقط برای ایده‌های «در صندوق» ممکن است؛ ابتدا ایده‌ها را از آرشیو خارج کنید."
    );
  }

  const absorbHasScores =
    (await db.ideaScore.findUnique({ where: { ideaId: absorb.id }, select: { id: true } })) !== null;
  const plan = buildMergePlan(primary, absorb, absorbHasScores);
  const fieldsTaken = plan.fieldsTaken.map((f: MergePlanField) => f.field);
  const copied: Record<string, string> = {};
  for (const f of plan.fieldsTaken) copied[f.field] = absorb[f.field];

  // Wave 57 — the deep-profile arrays are a UNION (never overwritten): both
  // ideas' analyses survive the merge side by side, deduped by entry key.
  const deepUnioned: Partial<Record<DeepArrayField, string>> = {};
  for (const d of plan.deepArraysToAdd) {
    deepUnioned[d.field] = JSON.stringify(unionDeepArrays(d.field, primary[d.field], absorb[d.field]));
  }

  // Provenance ledger: the primary's own entries are never altered; fields
  // copied from the absorbed idea inherit its ledger entry when the primary
  // has none (source stays honest — no invented confirmations).
  const primaryLedger = parseFieldSources(primary.fieldSources);
  const absorbLedger = parseFieldSources(absorb.fieldSources);
  travelProvenance(primaryLedger, absorbLedger, fieldsTaken);
  // Deep arrays: the union is an absorbed contribution — the primary's own
  // ledger entry is never altered; an added analysis inherits the absorbed
  // idea's provenance only when the primary has none (no invented confirm).
  for (const d of plan.deepArraysToAdd) {
    if (!primaryLedger[d.field] && absorbLedger[d.field]) {
      primaryLedger[d.field] = absorbLedger[d.field];
    }
  }

  const [updatedPrimary, updatedAbsorb] = await db.$transaction(async (tx) => {
    const p = await tx.idea.update({
      where: { id: primary.id },
      data: {
        ...copied,
        ...deepUnioned,
        description: `${primary.description}${plan.notePreview}`,
        tags: JSON.stringify(Array.from(new Set([...parseStringArrayField(primary.tags), ...parseStringArrayField(absorb.tags)]))),
        researchLinks: JSON.stringify(unionLinks(primary.researchLinks, absorb.researchLinks)),
        fieldSources: serializeFieldSources(primaryLedger),
      },
    });
    const a = await tx.idea.update({
      where: { id: absorb.id },
      data: { status: "ARCHIVED", description: `${absorb.description}\n\n[این ایده در ${new Date().toISOString().slice(0, 10)} به ایدهٔ «${primary.title}» ادغام شد و برای حفظ تاریخچه آرشیو شده است — حذف نشده است.]` },
    });
    return [p, a] as const;
  });

  await writeAudit({
    userId,
    action: "idea.merged",
    entity: "Idea",
    entityId: primary.id,
    meta: { primaryId: primary.id, absorbId: absorb.id, fieldsTaken },
    ip,
  });

  // Decision #39: the merge outcome deserves a bell event — best-effort,
  // never breaks the merge itself.
  await notifyUser(userId, ideaMergedNotification(primary.title, absorb.title));

  return {
    primary: {
      id: updatedPrimary.id,
      title: updatedPrimary.title,
      description: updatedPrimary.description,
      status: updatedPrimary.status,
      fieldSources: updatedPrimary.fieldSources,
      tags: updatedPrimary.tags,
      researchLinks: updatedPrimary.researchLinks,
    },
    absorbed: {
      id: updatedAbsorb.id,
      title: updatedAbsorb.title,
      status: updatedAbsorb.status,
      description: updatedAbsorb.description,
    },
    fieldsTaken,
  };
}
