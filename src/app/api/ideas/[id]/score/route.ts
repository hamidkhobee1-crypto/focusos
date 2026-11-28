// GET/PUT /api/ideas/[id]/score — read or upsert the manual weighted idea score.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { ideaScoreSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { computeFinalScore } from "@/modules/scoring/engine";
import { db } from "@/lib/db";

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const owned = await db.idea.findFirst({ where: { id, userId: user.id }, select: { id: true } });
  if (!owned) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");
  const score = await db.ideaScore.findUnique({ where: { ideaId: id } });
  return jsonOk({ score: score ?? null });
});

export const PUT = withApi<{ id: string }>({ auth: true }, async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = ideaScoreSchema.parse(await req.json());
  const owned = await db.idea.findFirst({ where: { id, userId: user.id }, select: { id: true } });
  if (!owned) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");
  const { finalScore, breakdown } = computeFinalScore({
    revenue: body.revenue,
    feasibility: body.feasibility,
    capital: body.capital,
    automation: body.automation,
    customerReach: body.customerReach,
    speed: body.speed,
  });
  const data = {
    revenue: body.revenue,
    feasibility: body.feasibility,
    capital: body.capital,
    automation: body.automation,
    customerReach: body.customerReach,
    speed: body.speed,
    strengths: body.strengths,
    weaknesses: body.weaknesses,
    costEstimate: body.costEstimate,
    timeEstimate: body.timeEstimate,
    assumptions: body.assumptions,
    missingInfo: body.missingInfo,
    risks: body.risks,
    nextResearchAction: body.nextResearchAction,
    rationale: body.rationale,
    finalScore,
    source: "MANUAL",
  };
  const score = await db.ideaScore.upsert({
    where: { ideaId: id },
    create: { ideaId: id, userId: user.id, ...data },
    update: data,
  });
  await writeAudit({
    userId: user.id,
    action: "idea.score_updated",
    entity: "IdeaScore",
    entityId: score.id,
    meta: { finalScore },
    ip: clientIp(req),
  });
  return jsonOk({ score, breakdown, finalScore });
});
