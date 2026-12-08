// PATCH/DELETE /api/risks/[id] — update or delete an owned risk.
// Moving to MITIGATED/CLOSED stamps reviewedAt automatically.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { riskUpdateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

async function requireOwned(userId: string, id: string) {
  const risk = await db.risk.findFirst({ where: { id, userId }, select: { id: true } });
  if (!risk) throw new ApiError(404, "RISK_NOT_FOUND", "ریسک یافت نشد.");
}

export const PATCH = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "risks" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await requireOwned(user.id, id);
  const body = riskUpdateSchema.parse(await req.json());

  if (body.projectId) {
    const project = await db.project.findFirst({
      where: { id: body.projectId, userId: user.id },
      select: { id: true },
    });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  }

  const risk = await db.risk.update({
    where: { id },
    data: {
      ...(body.projectId !== undefined ? { projectId: body.projectId ?? null } : {}),
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.probability !== undefined ? { probability: body.probability } : {}),
      ...(body.impact !== undefined ? { impact: body.impact } : {}),
      ...(body.mitigation !== undefined ? { mitigation: body.mitigation } : {}),
      ...(body.contingency !== undefined ? { contingency: body.contingency } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.status === "MITIGATED" || body.status === "CLOSED"
        ? { reviewedAt: new Date() }
        : {}),
    },
  });
  await writeAudit({
    userId: user.id,
    action: "risk.updated",
    entity: "Risk",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ risk });
});

export const DELETE = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "risks" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await requireOwned(user.id, id);
  await db.risk.delete({ where: { id } });
  await writeAudit({
    userId: user.id,
    action: "risk.deleted",
    entity: "Risk",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ deleted: true });
});
