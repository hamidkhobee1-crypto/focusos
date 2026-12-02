// GET/POST /api/ideas — list ideas (q/status filters) or create one with a
// similarity check. List rows carry the v2 intelligence layer: three
// independent scores + a deterministic bucket with its Persian reason.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { withHasMore } from "@/lib/api/pagination";
import { clientIp } from "@/lib/api/origin";
import { ideaCreateSchema, ideaStatus } from "@/lib/validation/schemas";
import { composeFieldSources, serializeFieldSources } from "@/lib/provenance";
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
    take: 201,
  });
  const { items, hasMore } = withHasMore(rows, 200);
  const q = query.q?.toLowerCase();
  const filtered = q ? items.filter((idea) => idea.title.toLowerCase().includes(q)) : items;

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
  return jsonOk({ ideas, hasMore });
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

  // Provenance ledger (7-tag vocabulary): base EXTRACTED for AI-intake fields,
  // USER_CONFIRMED for confirmed ones; explicit fieldFlags (RESEARCHED with
  // sourceUrl / UNKNOWN / REJECTED / INFERRED / ESTIMATED) override everything.
  const ledger = composeFieldSources({
    intakeSource: body.intakeSource,
    confirmedFields: body.confirmedFields,
    fieldFlags: body.fieldFlags,
  });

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
      fieldSources: serializeFieldSources(ledger),
      ...(body.intakeSource === "AI_INTAKE" ? { intakeConfirmedAt: new Date() } : {}),
    },
  });
  const similarIdeas = await findSimilarIdeas(user.id, idea.title, idea.id);
  await writeAudit({
    userId: user.id,
    action: "idea.created",
    entity: "Idea",
    entityId: idea.id,
    meta: { intakeSource: body.intakeSource, taggedFields: Object.keys(ledger).length },
    ip,
  });
  return jsonOk({ idea, similarIdeas });
});
