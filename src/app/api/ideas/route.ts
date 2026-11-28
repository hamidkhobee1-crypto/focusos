// GET/POST /api/ideas — list ideas (q/status filters) or create one with a similarity check.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { ideaCreateSchema, ideaStatus } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { findSimilarIdeas } from "@/modules/ideas/service";
import { db } from "@/lib/db";

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: ideaStatus.optional(),
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  // SQLite connector has no case-insensitive `contains` — filter in JS after fetch.
  const rows = await db.idea.findMany({
    where: { userId: user.id, status: query.status ?? "BACKLOG" },
    include: { score: true },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  const q = query.q?.toLowerCase();
  const ideas = q ? rows.filter((idea) => idea.title.toLowerCase().includes(q)) : rows;
  return jsonOk({ ideas });
});

export const POST = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = ideaCreateSchema.parse(await req.json());
  const ip = clientIp(req);
  const idea = await db.idea.create({
    data: {
      userId: user.id,
      title: body.title,
      description: body.description,
      problem: body.problem,
      targetCustomer: body.targetCustomer,
      revenueModel: body.revenueModel,
      capitalNotes: body.capitalNotes,
      difficultyNotes: body.difficultyNotes,
      riskNotes: body.riskNotes,
      category: body.category,
      tags: JSON.stringify(body.tags),
      researchLinks: JSON.stringify(body.researchLinks),
    },
  });
  const similarIdeas = await findSimilarIdeas(user.id, idea.title, idea.id);
  await writeAudit({ userId: user.id, action: "idea.created", entity: "Idea", entityId: idea.id, ip });
  return jsonOk({ idea, similarIdeas });
});
