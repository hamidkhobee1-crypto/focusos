// GET/POST /api/experiments — list (project/status filters) or create a
// market-validation experiment.
//
// Validation rule (master prompt §13): an experiment that is DONE must carry
// an explicit user verdict (CONFIRMED | REJECTED | UNCLEAR). The system never
// marks success on its own and AI output is never treated as evidence.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { withHasMore, pageQuery, pagedParams, pagedResult } from "@/lib/api/pagination";
import { clientIp } from "@/lib/api/origin";
import { experimentCreateSchema, idString } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

const listQuerySchema = z.object({
  projectId: idString.optional(),
  status: z.enum(["PLANNED", "RUNNING", "DONE", "CANCELLED"]).optional(),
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
  const rows = await db.experiment.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    skip: paging?.skip,
    take: paging ? paging.take : 201,
  });
  // Phase G: honest summary over ALL matching rows — mirrors the finance
  // six-way rule: a paged page never invents page-local totals.
  const allRows = await db.experiment.findMany({ where, select: { status: true, result: true } });
  const stats = {
    confirmed: allRows.filter((r) => r.result === "CONFIRMED").length,
    rejected: allRows.filter((r) => r.result === "REJECTED").length,
    running: allRows.filter((r) => r.status === "RUNNING").length,
  };
  if (paging) {
    const { items: experiments, page, pageSize, hasMore } = pagedResult(rows, paging);
    return jsonOk({ experiments, hasMore, page, pageSize, stats });
  }
  const { items: experiments, hasMore } = withHasMore(rows, 200);
  return jsonOk({ experiments, hasMore, stats });
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "experiments" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = experimentCreateSchema.parse(await req.json());
  const ip = clientIp(req);

  if (body.projectId) {
    const project = await db.project.findFirst({
      where: { id: body.projectId, userId: user.id },
      select: { id: true },
    });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  }
  // P1 wave 0.30.0 — the revenue-chain link: an experiment may validate one
  // opportunity (the user's OWN); the chain Idea → Opportunity → Experiment
  // → Evidence → Transaction stays traceable end to end.
  if (body.opportunityId) {
    const opportunity = await db.opportunity.findFirst({
      where: { id: body.opportunityId, userId: user.id },
      select: { id: true },
    });
    if (!opportunity) throw new ApiError(404, "OPPORTUNITY_NOT_FOUND", "فرصت یافت نشد.");
  }
  if (body.status === "DONE" && !body.result) {
    throw new ApiError(
      400,
      "VERDICT_REQUIRED",
      "برای پایان آزمایش، نتیجه (تأییدشده/ردشده/نامشخص) باید صریحاً ثبت شود."
    );
  }

  const experiment = await db.experiment.create({
    data: {
      userId: user.id,
      projectId: body.projectId ?? null,
      opportunityId: body.opportunityId ?? null,
      title: body.title,
      hypothesis: body.hypothesis,
      method: body.method,
      metricTarget: body.metricTarget,
      costNotes: body.costNotes,
      status: body.status,
      ...(body.result ? { result: body.result } : {}),
      ...(body.status === "RUNNING" ? { startedAt: new Date() } : {}),
      ...(body.status === "DONE" ? { startedAt: new Date(), endedAt: new Date() } : {}),
    },
  });
  await writeAudit({
    userId: user.id,
    action: "experiment.created",
    entity: "Experiment",
    entityId: experiment.id,
    ip,
  });
  return jsonOk({ experiment });
});
