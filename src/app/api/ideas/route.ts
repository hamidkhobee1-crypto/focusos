// GET/POST /api/ideas — list ideas (q/status filters) or create one with a
// similarity check. List rows carry the v2 intelligence layer: three
// independent scores + a deterministic bucket with its Persian reason.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { ideaCreateSchema, ideaStatus } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { findSimilarIdeas } from "@/modules/ideas/service";
import { classifyBucket } from "@/modules/scoring/engine";
import { db } from "@/lib/db";

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: ideaStatus.optional(),
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  // SQLite connector has no case-insensitive `contains` — filter in JS after fetch.
  const rows = await db.idea.findMany({
    where: { userId: user.id, status: query.status ?? "BACKLOG" },
    include: { score: true },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  const q = query.q?.toLowerCase();
  const filtered = q ? rows.filter((idea) => idea.title.toLowerCase().includes(q)) : rows;

  // Merge candidates: compute lexical similarity across the user's own ideas.
  const ideas = filtered.map((idea) => {
    const others = rows.filter((o) => o.id !== idea.id);
    const top = others.reduce((max, o) => {
      const s = similarityScore(idea.title, o.title);
      return s > max ? s : max;
    }, 0);
    const unknownCriteria = parseStringArray(idea.score?.unknownCriteria ?? "[]");
    const bucket = classifyBucket({
      status: idea.status,
      attractiveness: idea.score?.attractivenessScore ?? 0,
      profileFit: idea.score?.profileFitScore ?? 0,
      evidence: idea.score?.evidenceScore ?? 0,
      topSimilarity: top,
    });
    return { ...idea, intelligence: { ...bucket, unknownCriteria } };
  });
  return jsonOk({ ideas });
});

function similarityScore(a: string, b: string): number {
  // Lightweight inline lexical score for bucketing (same normalizer as the
  // similar-idea service). Import avoided here to keep the list endpoint lean.
  const norm = (s: string) => s.replace(/[\u200c\s]+/g, " ").trim().toLowerCase();
  const ta = new Set(norm(a).split(" ").filter((w) => w.length > 1));
  const tb = new Set(norm(b).split(" ").filter((w) => w.length > 1));
  if (ta.size === 0 || tb.size === 0) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / Math.max(ta.size, tb.size);
}

function parseStringArray(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export const POST = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = ideaCreateSchema.parse(await req.json());
  const ip = clientIp(req);

  // Provenance ledger: confirmed/edited fields → USER_CONFIRMED / USER_EDITED;
  // AI-intake fields the user did not touch stay EXTRACTED (AI ≠ confirmation).
  const fieldSources: Record<string, string> = {};
  const AI_FIELDS = [
    "description",
    "problem",
    "targetCustomer",
    "revenueModel",
    "capitalNotes",
    "difficultyNotes",
    "riskNotes",
    "category",
    "tags",
  ] as const;
  if (body.intakeSource === "AI_INTAKE") {
    for (const f of AI_FIELDS) {
      if (body.confirmedFields.includes(f)) fieldSources[f] = "USER_CONFIRMED";
      else fieldSources[f] = "EXTRACTED";
    }
  }

  const idea = await db.idea.create({
    data: {
      userId: user.id,
      title: body.title,
      description: body.description,
      problem: body.problem,
      targetCustomer: body.targetCustomer,
      revenueModel: body.revenueModel,
      capitalNotes: body.capitalNotes,
      difficultyNotes: body.difficultyNotes,
      riskNotes: body.riskNotes,
      category: body.category,
      tags: JSON.stringify(body.tags),
      researchLinks: JSON.stringify(body.researchLinks),
      intakeSource: body.intakeSource,
      fieldSources: JSON.stringify(fieldSources),
      ...(body.intakeSource === "AI_INTAKE" ? { intakeConfirmedAt: new Date() } : {}),
    },
  });
  const similarIdeas = await findSimilarIdeas(user.id, idea.title, idea.id);
  await writeAudit({
    userId: user.id,
    action: "idea.created",
    entity: "Idea",
    entityId: idea.id,
    meta: { intakeSource: body.intakeSource },
    ip,
  });
  return jsonOk({ idea, similarIdeas });
});
