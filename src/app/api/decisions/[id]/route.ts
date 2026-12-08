// PATCH/DELETE /api/decisions/[id] — update, evaluate or delete an owned
// decision. Evaluation (status EVALUATED) requires the real outcome — that is
// the whole point of decision memory: expected vs actual is compared later.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { decisionUpdateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

async function requireOwned(userId: string, id: string) {
  const decision = await db.decision.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!decision) throw new ApiError(404, "DECISION_NOT_FOUND", "تصمیم یافت نشد.");
}

export const PATCH = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "decisions" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await requireOwned(user.id, id);
  const body = decisionUpdateSchema.parse(await req.json());

  if (body.status === "EVALUATED" && !(body.actualOutcome ?? "").trim()) {
    throw new ApiError(
      400,
      "OUTCOME_REQUIRED",
      "برای ارزیابی تصمیم، ثبت نتیجه واقعی الزامی است."
    );
  }

  if (body.projectId) {
    const project = await db.project.findFirst({
      where: { id: body.projectId, userId: user.id },
      select: { id: true },
    });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  }

  const decision = await db.decision.update({
    where: { id },
    data: {
      ...(body.projectId !== undefined ? { projectId: body.projectId ?? null } : {}),
      ...(body.kind !== undefined ? { kind: body.kind } : {}),
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.reason !== undefined ? { reason: body.reason } : {}),
      ...(body.evidence !== undefined ? { evidence: body.evidence } : {}),
      ...(body.rejectedOptions !== undefined ? { rejectedOptions: body.rejectedOptions } : {}),
      ...(body.expectedOutcome !== undefined ? { expectedOutcome: body.expectedOutcome } : {}),
      ...(body.actualOutcome !== undefined ? { actualOutcome: body.actualOutcome } : {}),
      ...(body.evaluateAt !== undefined ? { evaluateAt: body.evaluateAt ? new Date(body.evaluateAt) : null } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
    },
  });
  await writeAudit({
    userId: user.id,
    action: "decision.updated",
    entity: "Decision",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ decision });
});

export const DELETE = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "decisions" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await requireOwned(user.id, id);
  await db.decision.delete({ where: { id } });
  await writeAudit({
    userId: user.id,
    action: "decision.deleted",
    entity: "Decision",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ deleted: true });
});
