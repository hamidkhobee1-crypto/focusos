// GET/POST /api/ideas — list ideas (q/status filters) or create one with a
// similarity check. List rows carry the v2 intelligence layer: three
// independent scores + a deterministic bucket with its Persian reason.

import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { withHasMore, pageQuery, pagedParams, pagedResult } from "@/lib/api/pagination";
import { clientIp } from "@/lib/api/origin";
import { ideaCreateSchema, ideaStatus } from "@/lib/validation/schemas";
import { composeFieldSources, serializeFieldSources } from "@/lib/provenance";
import { writeAudit } from "@/lib/audit";
import { findSimilarIdeas } from "@/modules/ideas/service";
import { classifyBucket } from "@/modules/scoring/engine";
import { tokenize, jaccardScore } from "@/modules/scoring/similar";
import { db } from "@/lib/db";

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: ideaStatus.optional(),
  ...pageQuery,
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  // SQLite connector has no case-insensitive `contains` — default mode keeps
  // the Phase E behavior (fetch a capped pool, filter q in JS after fetch).
  // Paged mode (Phase F) filters q in SQL: for Persian text both are exact
  // substring matching (no case folding), for ASCII both are case-insensitive.
  const paging = pagedParams(query);
  const q = query.q?.toLowerCase();
  if (paging) {
    // Paged mode: display rows are SQL-paged; the similarity pool stays the
    // same capped candidate set as default mode so bucket semantics (merge
    // candidate detection) do not change with page position.
    const pool = await db.idea.findMany({
      where: { userId: user.id, status: query.status ?? "BACKLOG" },
      include: { score: true },
      orderBy: { updatedAt: "desc" },
      take: 201,
    });
    const rows = await db.idea.findMany({
      where: {
        userId: user.id,
        status: query.status ?? "BACKLOG",
        ...(query.q ? { title: { contains: query.q } } : {}),
      },
      include: { score: true },
      orderBy: { updatedAt: "desc" },
      skip: paging.skip,
      take: paging.take,
    });
    const { items, page, pageSize, hasMore } = pagedResult(rows, paging);
    const tokensById = poolTokenMap(pool);
    const ideas = items.map((idea) => decorateIdea(idea, tokensById));
    return jsonOk({ ideas, hasMore, page, pageSize });
  }
  const rows = await db.idea.findMany({
    where: { userId: user.id, status: query.status ?? "BACKLOG" },
    include: { score: true },
    orderBy: { updatedAt: "desc" },
    take: 201,
  });
  const filtered = q ? rows.filter((idea) => idea.title.toLowerCase().includes(q)) : rows;
  const { items, hasMore } = withHasMore(filtered, 200);

  // Merge candidates: compute lexical similarity across the user's own ideas.
  const tokensById = poolTokenMap(rows);
  const ideas = items.map((idea) => decorateIdea(idea, tokensById));
  return jsonOk({ ideas, hasMore });
});

type IdeaRow = Prisma.IdeaGetPayload<{ include: { score: true } }>;

/**
 * Merge-candidate decoration (decision #37): the top similarity now comes
 * from the SAME canonical token-set Jaccard the duplicate scanner and the
 * similar-ideas list use — the third, divergent inline scorer (overlap/max,
 * no Persian normalization, no stopwords) is gone. Tokens are computed once
 * per pool row, so the pairwise pass is a set intersection, not ~40k string
 * normalizations per request.
 */
function decorateIdea(idea: IdeaRow, tokensById: Map<string, Set<string>>) {
  const own = tokensById.get(idea.id) ?? new Set(tokenize(idea.title));
  let top = 0;
  for (const [otherId, otherTokens] of tokensById) {
    if (otherId === idea.id || otherTokens.size === 0 || own.size === 0) continue;
    const s = jaccardScore(own, otherTokens);
    if (s > top) top = s;
  }
  const unknownCriteria = parseStringArray(idea.score?.unknownCriteria ?? "[]");
  const bucket = classifyBucket({
    status: idea.status,
    attractiveness: idea.score?.attractivenessScore ?? 0,
    profileFit: idea.score?.profileFitScore ?? 0,
    evidence: idea.score?.evidenceScore ?? 0,
    topSimilarity: top,
  });
  return { ...idea, intelligence: { ...bucket, unknownCriteria } };
}

function parseStringArray(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Tokenize the candidate pool once per request, keyed by idea id. */
function poolTokenMap(pool: IdeaRow[]): Map<string, Set<string>> {
  return new Map(pool.map((o) => [o.id, new Set(tokenize(o.title))]));
}

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "ideas" } },
  async ({ req, user }) => {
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
      revenuePaths: JSON.stringify(body.revenuePaths),
      features: JSON.stringify(body.features),
      competitors: JSON.stringify(body.competitors),
      // Wave 67 — the comprehensive registration profile.
      strengths: JSON.stringify(body.strengths),
      weaknesses: JSON.stringify(body.weaknesses),
      productionSteps: JSON.stringify(body.productionSteps),
      advertisingChannels: JSON.stringify(body.advertisingChannels),
      acquisitionChannels: JSON.stringify(body.acquisitionChannels),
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
