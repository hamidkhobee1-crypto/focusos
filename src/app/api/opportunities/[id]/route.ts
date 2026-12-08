// PATCH/DELETE /api/opportunities/[id] — update or delete an owned opportunity.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { opportunityUpdateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const PATCH = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "opportunities" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد شوید.");
  const { id } = params;
  const body = opportunityUpdateSchema.parse(await req.json());
  const owned = await db.opportunity.findFirst({
    where: { id, userId: user.id },
    select: { id: true },
  });
  if (!owned) throw new ApiError(404, "OPPORTUNITY_NOT_FOUND", "فرصت یافت نشد.");

  if (body.relatedIdeaId) {
    const idea = await db.idea.findFirst({
      where: { id: body.relatedIdeaId, userId: user.id },
      select: { id: true },
    });
    if (!idea) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");
  }

  const opportunity = await db.opportunity.update({
    where: { id },
    data: {
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.sourceUrl !== undefined ? { sourceUrl: body.sourceUrl } : {}),
      ...(body.sourceType !== undefined ? { sourceType: body.sourceType } : {}),
      ...(body.credibility !== undefined ? { credibility: body.credibility } : {}),
      ...(body.pros !== undefined ? { pros: JSON.stringify(body.pros) } : {}),
      ...(body.cons !== undefined ? { cons: JSON.stringify(body.cons) } : {}),
      ...(body.suggestedAction !== undefined ? { suggestedAction: body.suggestedAction } : {}),
      ...(body.relatedIdeaId !== undefined ? { relatedIdeaId: body.relatedIdeaId ?? null } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.notes !== undefined ? { notes: body.notes } : {}),
    },
  });
  await writeAudit({
    userId: user.id,
    action: "opportunity.updated",
    entity: "Opportunity",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ opportunity });
});

export const DELETE = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "opportunities" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد شوید.");
  const { id } = params;
  const owned = await db.opportunity.findFirst({
    where: { id, userId: user.id },
    select: { id: true },
  });
  if (!owned) throw new ApiError(404, "OPPORTUNITY_NOT_FOUND", "فرصت یافت نشد.");
  await db.opportunity.delete({ where: { id } });
  await writeAudit({
    userId: user.id,
    action: "opportunity.deleted",
    entity: "Opportunity",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ deleted: true });
});
