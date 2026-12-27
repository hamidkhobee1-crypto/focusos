// GET/POST /api/evidence — list evidence (projectId/taskId filters) or create one.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { withHasMore, pageQuery, pagedParams, pagedResult } from "@/lib/api/pagination";
import { clientIp } from "@/lib/api/origin";
import { evidenceCreateSchema, evidenceType, idString } from "@/lib/validation/schemas";
import { requireOwnedKeyResult } from "@/modules/objectives/service";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

const listQuerySchema = z.object({
  projectId: idString.optional(),
  taskId: idString.optional(),
  // Phase G: server-side type filter — the pager pages through the filtered
  // set, consistent with the other main lists (tasks pattern).
  type: evidenceType.optional(),
  ...pageQuery,
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const paging = pagedParams(query);
  const where = {
    userId: user.id,
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(query.taskId ? { taskId: query.taskId } : {}),
    ...(query.type ? { type: query.type } : {}),
  };
  const rows = await db.evidence.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: paging?.skip,
    take: paging ? paging.take : 101,
  });
  // Phase G: honest total over ALL matching rows (finance six-way rule).
  const stats = { total: await db.evidence.count({ where }) };
  if (paging) {
    const { items: evidence, page, pageSize, hasMore } = pagedResult(rows, paging);
    return jsonOk({ evidence, hasMore, page, pageSize, stats });
  }
  const { items: evidence, hasMore } = withHasMore(rows, 100);
  return jsonOk({ evidence, hasMore, stats });
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "evidence" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = evidenceCreateSchema.parse(await req.json());
  const ip = clientIp(req);
  if (body.projectId) {
    const project = await db.project.findFirst({
      where: { id: body.projectId, userId: user.id },
      select: { id: true },
    });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  }
  if (body.taskId) {
    const task = await db.task.findFirst({
      where: { id: body.taskId, userId: user.id },
      select: { id: true },
    });
    if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
  }
  // Wave 0.27.0-B — evidence may anchor to a Key Result (the user's OWN);
  // this is what lets a KR quote real evidence instead of a feeling.
  if (body.keyResultId) {
    await requireOwnedKeyResult(user.id, body.keyResultId);
  }
  // P1 wave 0.30.0 — the revenue-chain links: evidence may anchor to an
  // experiment or an opportunity (the user's OWN) and carry a
  // revenue-relevance tag that feeds the deterministic verification levels.
  // Untagged (NONE) never counts.
  if (body.experimentId) {
    const experiment = await db.experiment.findFirst({
      where: { id: body.experimentId, userId: user.id },
      select: { id: true },
    });
    if (!experiment) throw new ApiError(404, "EXPERIMENT_NOT_FOUND", "آزمایش یافت نشد.");
  }
  if (body.opportunityId) {
    const opportunity = await db.opportunity.findFirst({
      where: { id: body.opportunityId, userId: user.id },
      select: { id: true },
    });
    if (!opportunity) throw new ApiError(404, "OPPORTUNITY_NOT_FOUND", "فرصت یافت نشد.");
  }
  const evidence = await db.evidence.create({
    data: {
      userId: user.id,
      projectId: body.projectId ?? null,
      taskId: body.taskId ?? null,
      keyResultId: body.keyResultId ?? null,
      experimentId: body.experimentId ?? null,
      opportunityId: body.opportunityId ?? null,
      revenueSignal: body.revenueSignal,
      type: body.type,
      title: body.title,
      url: body.url ?? null,
      content: body.content,
    },
  });
  await writeAudit({
    userId: user.id,
    action: "evidence.created",
    entity: "Evidence",
    entityId: evidence.id,
    ip,
  });
  return jsonOk({ evidence });
});
