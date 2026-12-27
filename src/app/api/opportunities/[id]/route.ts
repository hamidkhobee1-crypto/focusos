// PATCH/DELETE /api/opportunities/[id] — update or delete an owned opportunity.
//
// Hardening wave 0.27.0: the write itself is user-scoped — updateMany/
// deleteMany always carry BOTH id and userId, closing the check-then-act
// window between the ownership read and the write. A lost race answers the
// same honest 404 a foreign id always did.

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

  if (body.relatedIdeaId) {
    const idea = await db.idea.findFirst({
      where: { id: body.relatedIdeaId, userId: user.id },
      select: { id: true },
    });
    if (!idea) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");
  }

  const patched = await db.opportunity.updateMany({
    where: { id, userId: user.id },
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
      // P1-W2 (0.31.0) — the §7.4 acquisition plan: validated field-by-field
      // by acquisitionPlanSchema, stored as one JSON document.
      ...(body.acquisitionPlan !== undefined
        ? { acquisitionPlan: JSON.stringify(body.acquisitionPlan) }
        : {}),
    },
  });
  if (patched.count === 0) {
    throw new ApiError(404, "OPPORTUNITY_NOT_FOUND", "فرصت یافت نشد.");
  }
  const opportunity = await db.opportunity.findFirstOrThrow({
    where: { id, userId: user.id },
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
  const deleted = await db.opportunity.deleteMany({ where: { id, userId: user.id } });
  if (deleted.count === 0) {
    throw new ApiError(404, "OPPORTUNITY_NOT_FOUND", "فرصت یافت نشد.");
  }
  await writeAudit({
    userId: user.id,
    action: "opportunity.deleted",
    entity: "Opportunity",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ deleted: true });
});
