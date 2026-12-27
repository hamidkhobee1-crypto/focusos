// PATCH/DELETE /api/experiments/[id] — update or delete an owned experiment.
// Status transitions stamp startedAt (RUNNING) and endedAt (DONE/CANCELLED).
// Marking DONE without an explicit result verdict is rejected (400
// VERDICT_REQUIRED) — evidence-based validation, never self-declared.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { experimentUpdateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const PATCH = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "experiments" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const existing = await db.experiment.findFirst({
    where: { id, userId: user.id },
    select: { id: true, status: true, result: true, startedAt: true },
  });
  if (!existing) throw new ApiError(404, "EXPERIMENT_NOT_FOUND", "آزمایش یافت نشد.");

  const body = experimentUpdateSchema.parse(await req.json());

  if (body.projectId) {
    const project = await db.project.findFirst({
      where: { id: body.projectId, userId: user.id },
      select: { id: true },
    });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  }
  // P1 wave 0.30.0 — the revenue-chain link (ownership-checked).
  if (body.opportunityId) {
    const opportunity = await db.opportunity.findFirst({
      where: { id: body.opportunityId, userId: user.id },
      select: { id: true },
    });
    if (!opportunity) throw new ApiError(404, "OPPORTUNITY_NOT_FOUND", "فرصت یافت نشد.");
  }

  const nextStatus = body.status ?? existing.status;
  const nextResult = body.result ?? (existing.result || undefined);
  if (nextStatus === "DONE" && !nextResult) {
    throw new ApiError(
      400,
      "VERDICT_REQUIRED",
      "برای پایان آزمایش، نتیجه (تأییدشده/ردشده/نامشخص) باید صریحاً ثبت شود."
    );
  }

  const experiment = await db.experiment.update({
    where: { id },
    data: {
      ...(body.projectId !== undefined ? { projectId: body.projectId ?? null } : {}),
      ...(body.opportunityId !== undefined ? { opportunityId: body.opportunityId ?? null } : {}),
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.hypothesis !== undefined ? { hypothesis: body.hypothesis } : {}),
      ...(body.method !== undefined ? { method: body.method } : {}),
      ...(body.metricTarget !== undefined ? { metricTarget: body.metricTarget } : {}),
      ...(body.costNotes !== undefined ? { costNotes: body.costNotes } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.result !== undefined && body.result ? { result: body.result } : {}),
      ...(body.status === "RUNNING" && !existing.startedAt ? { startedAt: new Date() } : {}),
      ...(body.status === "DONE" ? { endedAt: new Date() } : {}),
    },
  });
  await writeAudit({
    userId: user.id,
    action: "experiment.updated",
    entity: "Experiment",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ experiment });
});

export const DELETE = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "experiments" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const existing = await db.experiment.findFirst({
    where: { id, userId: user.id },
    select: { id: true },
  });
  if (!existing) throw new ApiError(404, "EXPERIMENT_NOT_FOUND", "آزمایش یافت نشد.");
  await db.experiment.delete({ where: { id } });
  await writeAudit({
    userId: user.id,
    action: "experiment.deleted",
    entity: "Experiment",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ deleted: true });
});
