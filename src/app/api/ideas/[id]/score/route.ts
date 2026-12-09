// GET/PUT /api/ideas/[id]/score — read or upsert the weighted idea score (v2).
//
// v2: 8 weighted criteria + three INDEPENDENT scores (attractiveness /
// profile-fit / evidence). The evidence score is computed SERVER-SIDE from the
// user's own recorded data (research links, experiments, evidence items,
// user-confirmed fields) — never from AI opinions. Missing criteria (legacy
// payloads) default to neutral 50 and are reported in unknownCriteria.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { ideaScoreSchema } from "@/lib/validation/schemas";
import { countConfirmedFields, parseFieldSources } from "@/lib/provenance";
import { writeAudit } from "@/lib/audit";
import { notifyUser, ideaScoredNotification } from "@/lib/notifications";
import {
  computeFinalScore,
  computeIndependentScores,
  type CriterionKey,
} from "@/modules/scoring/engine";
import { db } from "@/lib/db";

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد شوید.");
  const { id } = params;
  const owned = await db.idea.findFirst({ where: { id, userId: user.id }, select: { id: true } });
  if (!owned) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");
  const score = await db.ideaScore.findUnique({ where: { ideaId: id } });
  return jsonOk({ score: score ?? null });
});

function parseJsonArray(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export const PUT = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "ideas-score" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد شوید.");
  const { id } = params;
  const body = ideaScoreSchema.parse(await req.json());
  const idea = await db.idea.findFirst({
    where: { id, userId: user.id },
    select: { id: true, title: true, researchLinks: true, fieldSources: true },
  });
  if (!idea) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");

  // Evidence context — strictly the user's own recorded material.
  const researchLinkCount = parseJsonArray(idea.researchLinks).length;
  // Shared provenance reader (v2 object shape + v1 legacy string shape).
  const confirmedFieldCount = countConfirmedFields(parseFieldSources(idea.fieldSources));

  const projects = await db.project.findMany({
    where: { ideaId: id, userId: user.id },
    select: { id: true },
  });
  const projectIds = projects.map((p) => p.id);
  const [experiments, evidenceCount] = await Promise.all([
    projectIds.length
      ? db.experiment.findMany({
          where: { userId: user.id, projectId: { in: projectIds } },
          select: { result: true, status: true },
        })
      : Promise.resolve([] as Array<{ result: string; status: string }>),
    projectIds.length
      ? db.evidence.count({ where: { userId: user.id, projectId: { in: projectIds } } })
      : Promise.resolve(0),
  ]);
  const settled = experiments.find((e) => e.status === "DONE" && e.result);
  const experimentResult = settled
    ? (settled.result === "CONFIRMED" ? "VALIDATED" : settled.result === "REJECTED" ? "REJECTED" : "UNDETERMINED")
    : "NONE";

  const unknownCriteria = body.unknownCriteria.filter((k): k is CriterionKey =>
    (["revenue", "problemIntensity", "technicalFeasibility", "lowCapital", "automation", "customerReach", "testSpeed", "competitiveEdge"] as const).includes(k as CriterionKey)
  );
  const { finalScore, breakdown } = computeFinalScore(
    {
      revenue: body.revenue,
      problemIntensity: body.problemIntensity,
      technicalFeasibility: body.technicalFeasibility,
      lowCapital: body.lowCapital,
      automation: body.automation,
      customerReach: body.customerReach,
      testSpeed: body.testSpeed,
      competitiveEdge: body.competitiveEdge,
    },
    unknownCriteria
  );
  const independent = computeIndependentScores(
    {
      revenue: body.revenue,
      problemIntensity: body.problemIntensity,
      technicalFeasibility: body.technicalFeasibility,
      lowCapital: body.lowCapital,
      automation: body.automation,
      customerReach: body.customerReach,
      testSpeed: body.testSpeed,
      competitiveEdge: body.competitiveEdge,
    },
    {
      researchLinkCount,
      experimentResult,
      evidenceCount,
      confirmedFieldCount,
      source: "MANUAL",
    },
    unknownCriteria
  );

  const data = {
    revenue: body.revenue,
    problemIntensity: body.problemIntensity,
    technicalFeasibility: body.technicalFeasibility,
    lowCapital: body.lowCapital,
    automation: body.automation,
    customerReach: body.customerReach,
    testSpeed: body.testSpeed,
    competitiveEdge: body.competitiveEdge,
    unknownCriteria: JSON.stringify(unknownCriteria),
    attractivenessScore: independent.attractiveness,
    profileFitScore: independent.profileFit,
    evidenceScore: independent.evidence,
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
    meta: { finalScore, unknownCriteria },
    ip: clientIp(req),
  });
  // Decision #39: bell event for the saved score — best-effort.
  await notifyUser(user.id, ideaScoredNotification(idea.title, finalScore));
  return jsonOk({ score, breakdown, finalScore, independent, unknownCriteria });
});
