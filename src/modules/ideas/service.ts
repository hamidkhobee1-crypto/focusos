/**
 * Ideas service — delete guard (an idea referenced by a project cannot be
 * deleted) and similar-idea lookup over the user's own ideas.
 */

import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { writeAudit } from "@/lib/audit";
import { parseFieldSources, serializeFieldSources } from "@/lib/provenance";
import { similarity } from "@/modules/scoring/similar";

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

/** Text fields copied from the absorbed idea when the primary's is empty. */
const MERGEABLE_TEXT_FIELDS = [
  "description",
  "problem",
  "targetCustomer",
  "revenueModel",
  "capitalNotes",
  "difficultyNotes",
  "riskNotes",
  "category",
] as const;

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

/**
 * Merge two of the user's own BACKLOG ideas. The primary stays; the absorbed
 * idea is ARCHIVED (never deleted — history is preserved) with an explicit
 * Persian note in its description. Empty text fields of the primary are filled
 * from the absorbed idea; tags and research links are unioned; the absorbed
 * idea's provenance entries travel with the copied fields. Everything runs in
 * one transaction and is audit-logged (idea.merged).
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

  // 1. Copy text fields only where the primary is empty (nothing is overwritten).
  const fieldsTaken: string[] = [];
  const copied: Record<string, string> = {};
  for (const field of MERGEABLE_TEXT_FIELDS) {
    if (!primary[field].trim() && absorb[field].trim()) {
      copied[field] = absorb[field];
      fieldsTaken.push(field);
    }
  }

  // 2. Union tags and research links (dedupe; links by URL).
  const tags = Array.from(
    new Set([...parseStringArrayField(primary.tags), ...parseStringArrayField(absorb.tags)])
  );
  const seenUrls = new Set<string>();
  const links: Array<{ title: string; url: string }> = [];
  for (const link of [...parseLinkArrayField(primary.researchLinks), ...parseLinkArrayField(absorb.researchLinks)]) {
    const url = link.url.trim();
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);
    links.push({ title: link.title ?? "", url });
  }

  // 3. Provenance ledger: the primary's own entries are never altered; fields
  //    copied from the absorbed idea inherit its ledger entry when the primary
  //    has none (source stays honest — no invented confirmations).
  const primaryLedger = parseFieldSources(primary.fieldSources);
  const absorbLedger = parseFieldSources(absorb.fieldSources);
  for (const field of fieldsTaken) {
    if (!primaryLedger[field] && absorbLedger[field]) {
      primaryLedger[field] = absorbLedger[field];
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const mergeNote =
    `\n\n[ادغام در ${today} — از ایدهٔ «${absorb.title}» ` +
    (fieldsTaken.length > 0
      ? `این فیلدها منتقل شد: ${fieldsTaken.join("، ")}]`
      : `محتوای متن جدیدی منتقل نشد])`);
  const archiveNote =
    `\n\n[این ایده در ${today} به ایدهٔ «${primary.title}» ادغام شد و برای حفظ تاریخچه آرشیو شده است — حذف نشده است.]`;

  const [updatedPrimary, updatedAbsorb] = await db.$transaction(async (tx) => {
    const p = await tx.idea.update({
      where: { id: primary.id },
      data: {
        ...copied,
        description: `${primary.description}${mergeNote}`,
        tags: JSON.stringify(tags),
        researchLinks: JSON.stringify(links),
        fieldSources: serializeFieldSources(primaryLedger),
      },
    });
    const a = await tx.idea.update({
      where: { id: absorb.id },
      data: { status: "ARCHIVED", description: `${absorb.description}${archiveNote}` },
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
