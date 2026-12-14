// GET/PATCH/DELETE /api/ideas/[id] — read, update or delete an owned idea.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { ideaUpdateSchema } from "@/lib/validation/schemas";
import { applyProvenanceDelta, parseFieldSources, serializeFieldSources } from "@/lib/provenance";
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

export const PATCH = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "ideas" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = ideaUpdateSchema.parse(await req.json());
  const owned = await db.idea.findFirst({
    where: { id, userId: user.id },
    select: { id: true, intakeSource: true, fieldSources: true },
  });
  if (!owned) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");

  // Provenance delta: the previous ledger is the base; explicit user actions
  // (confirmedFields / fieldFlags) override the fields they touch and bump
  // the change version. Untouched fields are never reverted. No provenance
  // intent in the payload → the existing ledger is preserved as-is.
  const previous = parseFieldSources(owned.fieldSources);
  const hasProvenanceIntent =
    body.confirmedFields !== undefined ||
    (body.fieldFlags !== undefined && Object.keys(body.fieldFlags).length > 0);
  const ledger = hasProvenanceIntent
    ? applyProvenanceDelta(previous, {
        confirmedFields: body.confirmedFields,
        fieldFlags: body.fieldFlags,
      })
    : previous;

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
      ...(body.revenuePaths !== undefined ? { revenuePaths: JSON.stringify(body.revenuePaths) } : {}),
      ...(body.features !== undefined ? { features: JSON.stringify(body.features) } : {}),
      ...(body.competitors !== undefined ? { competitors: JSON.stringify(body.competitors) } : {}),
      // Wave 67 — the comprehensive registration profile.
      ...(body.strengths !== undefined ? { strengths: JSON.stringify(body.strengths) } : {}),
      ...(body.weaknesses !== undefined ? { weaknesses: JSON.stringify(body.weaknesses) } : {}),
      ...(body.productionSteps !== undefined ? { productionSteps: JSON.stringify(body.productionSteps) } : {}),
      ...(body.advertisingChannels !== undefined ? { advertisingChannels: JSON.stringify(body.advertisingChannels) } : {}),
      ...(body.acquisitionChannels !== undefined ? { acquisitionChannels: JSON.stringify(body.acquisitionChannels) } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(hasProvenanceIntent ? { fieldSources: serializeFieldSources(ledger) } : {}),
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

export const DELETE = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "ideas" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await deleteIdea(user.id, id, clientIp(req));
  return jsonOk({ deleted: true });
});
