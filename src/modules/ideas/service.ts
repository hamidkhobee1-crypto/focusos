/**
 * Ideas service — delete guard (an idea referenced by a project cannot be
 * deleted) and similar-idea lookup over the user's own ideas.
 */

import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { writeAudit } from "@/lib/audit";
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
