// GET/POST /api/risks — list (status/project filters) or create a risk entry.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { withHasMore, pageQuery, pagedParams, pagedResult } from "@/lib/api/pagination";
import { clientIp } from "@/lib/api/origin";
import { riskCreateSchema, idString } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

const listQuerySchema = z.object({
  projectId: idString.optional(),
  status: z.enum(["OPEN", "MONITORING", "MITIGATED", "CLOSED"]).optional(),
  ...pageQuery,
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const paging = pagedParams(query);
  const where = {
    userId: user.id,
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(query.status ? { status: query.status } : {}),
  };
  const rows = await db.risk.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }],
    skip: paging?.skip,
    take: paging ? paging.take : 201,
  });
  // Phase G: honest summary over ALL matching rows (finance six-way rule).
  const allRows = await db.risk.findMany({ where, select: { status: true } });
  const stats = {
    open: allRows.filter((r) => r.status === "OPEN").length,
    monitoring: allRows.filter((r) => r.status === "MONITORING").length,
  };
  if (paging) {
    const { items: risks, page, pageSize, hasMore } = pagedResult(rows, paging);
    return jsonOk({ risks, hasMore, page, pageSize, stats });
  }
  const { items: risks, hasMore } = withHasMore(rows, 200);
  return jsonOk({ risks, hasMore, stats });
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "risks" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = riskCreateSchema.parse(await req.json());
  const ip = clientIp(req);

  if (body.projectId) {
    const project = await db.project.findFirst({
      where: { id: body.projectId, userId: user.id },
      select: { id: true },
    });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  }

  const risk = await db.risk.create({
    data: {
      userId: user.id,
      projectId: body.projectId ?? null,
      title: body.title,
      description: body.description,
      probability: body.probability,
      impact: body.impact,
      mitigation: body.mitigation,
      contingency: body.contingency,
      status: body.status,
      ...(body.status === "MITIGATED" || body.status === "CLOSED"
        ? { reviewedAt: new Date() }
        : {}),
    },
  });
  await writeAudit({
    userId: user.id,
    action: "risk.created",
    entity: "Risk",
    entityId: risk.id,
    ip,
  });
  return jsonOk({ risk });
});
