// GET/POST /api/decisions — decision memory (master prompt §18): record the
// options considered, the reason, the evidence available at decision time and
// the expected outcome; actual outcome is filled later during review.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { withHasMore, pageQuery, pagedParams, pagedResult } from "@/lib/api/pagination";
import { clientIp } from "@/lib/api/origin";
import { decisionCreateSchema, idString } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

const listQuerySchema = z.object({
  projectId: idString.optional(),
  status: z.enum(["OPEN", "EVALUATED"]).optional(),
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
  const rows = await db.decision.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: paging?.skip,
    take: paging ? paging.take : 201,
  });
  // Phase G: honest summary over ALL matching rows (finance six-way rule).
  const allRows = await db.decision.findMany({ where, select: { status: true } });
  const stats = {
    open: allRows.filter((d) => d.status === "OPEN").length,
  };
  if (paging) {
    const { items: decisions, page, pageSize, hasMore } = pagedResult(rows, paging);
    return jsonOk({ decisions, hasMore, page, pageSize, stats });
  }
  const { items: decisions, hasMore } = withHasMore(rows, 200);
  return jsonOk({ decisions, hasMore, stats });
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "decisions" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = decisionCreateSchema.parse(await req.json());
  const ip = clientIp(req);

  if (body.projectId) {
    const project = await db.project.findFirst({
      where: { id: body.projectId, userId: user.id },
      select: { id: true },
    });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  }

  const decision = await db.decision.create({
    data: {
      userId: user.id,
      projectId: body.projectId ?? null,
      kind: body.kind,
      title: body.title,
      reason: body.reason,
      evidence: body.evidence,
      rejectedOptions: body.rejectedOptions,
      expectedOutcome: body.expectedOutcome,
      evaluateAt: body.evaluateAt ? new Date(body.evaluateAt) : null,
    },
  });
  await writeAudit({
    userId: user.id,
    action: "decision.created",
    entity: "Decision",
    entityId: decision.id,
    ip,
  });
  return jsonOk({ decision });
});
