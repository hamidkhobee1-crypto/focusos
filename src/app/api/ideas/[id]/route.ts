// GET/PATCH/DELETE /api/ideas/[id] — read, update or delete an owned idea.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { ideaUpdateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { deleteIdea } from "@/modules/ideas/service";
import { db } from "@/lib/db";

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const idea = await db.idea.findFirst({ where: { id, userId: user.id }, include: { score: true } });
  if (!idea) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");
  return jsonOk({ idea });
});

export const PATCH = withApi<{ id: string }>({ auth: true }, async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = ideaUpdateSchema.parse(await req.json());
  const owned = await db.idea.findFirst({ where: { id, userId: user.id }, select: { id: true } });
  if (!owned) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");
  const idea = await db.idea.update({
    where: { id },
    data: {
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.problem !== undefined ? { problem: body.problem } : {}),
      ...(body.targetCustomer !== undefined ? { targetCustomer: body.targetCustomer } : {}),
      ...(body.revenueModel !== undefined ? { revenueModel: body.revenueModel } : {}),
      ...(body.capitalNotes !== undefined ? { capitalNotes: body.capitalNotes } : {}),
      ...(body.difficultyNotes !== undefined ? { difficultyNotes: body.difficultyNotes } : {}),
      ...(body.riskNotes !== undefined ? { riskNotes: body.riskNotes } : {}),
      ...(body.category !== undefined ? { category: body.category } : {}),
      ...(body.tags !== undefined ? { tags: JSON.stringify(body.tags) } : {}),
      ...(body.researchLinks !== undefined ? { researchLinks: JSON.stringify(body.researchLinks) } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
    },
  });
  await writeAudit({
    userId: user.id,
    action: "idea.updated",
    entity: "Idea",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ idea });
});

export const DELETE = withApi<{ id: string }>({ auth: true }, async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await deleteIdea(user.id, id, clientIp(req));
  return jsonOk({ deleted: true });
});
