// POST /api/opportunities/radar — AI revenue-opportunity radar (decision #37,
// upgraded #40) + GET — analysis history.
//
// v2 changes (decision #40):
// - EXACTLY 5 proposals (never a refusal «داده کافی نیست») — every proposal
//   carries an honest `basis` label (OWN_DATA vs CATEGORY_INFER).
// - Every successful run is persisted as a RadarAnalysis row so the user gets
//   a real «تاریخچهٔ تحلیل» (idea title snapshot survives idea deletion).
// - Real-marketplace suggestions (static, curated, honest) are returned for
//   the analyzed idea's category.
// Honesty contract: proposals are ADVISORY — saved opportunities still go
// through POST /api/opportunities with sourceType AI and credibility UNKNOWN
// after explicit user review. Failures degrade honestly (503/502).

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { runModelJson } from "@/lib/ai/run";
import { aiUnavailableError } from "@/lib/ai/errors";
import {
  buildAiRadarMessages,
  normalizeAiRadar,
  sanitizeAiRadarOutput,
  aiRadarSchema,
} from "@/modules/opportunities/ai-radar";
import { suggestMarketplaces } from "@/modules/opportunities/marketplaces";
import { db } from "@/lib/db";

const bodySchema = z.object({ ideaId: z.string().min(1) });

export const POST = withApi(
  { auth: true, rateLimit: { key: "opportunities-radar", max: 10, windowMs: 5 * 60_000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { ideaId } = bodySchema.parse(await req.json());

    const idea = await db.idea.findFirst({
      where: { id: ideaId, userId: user.id },
      select: {
        title: true,
        description: true,
        problem: true,
        targetCustomer: true,
        revenueModel: true,
        category: true,
        tags: true,
      },
    });
    if (!idea) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");

    const result = await runModelJson(buildAiRadarMessages(idea), aiRadarSchema, {
      endpoint: "opportunities/radar",
      userId: user.id,
      role: "ANALYST",
    });
    if ("failure" in result) throw aiUnavailableError(result.failure);

    const radar = sanitizeAiRadarOutput(normalizeAiRadar(result.data));

    // Persist the analysis history (best-effort — a history failure never
    // breaks the analysis itself; the response stays the primary artifact).
    // Wave #52: the advisory market structure is persisted alongside so the
    // history renders it too (null when the model produced none — never
    // fabricated).
    let analysisId: string | null = null;
    try {
      const row = await db.radarAnalysis.create({
        data: {
          userId: user.id,
          ideaId,
          ideaTitle: idea.title,
          summary: radar.summary,
          proposals: JSON.stringify(radar.proposals),
          market: radar.market ? JSON.stringify(radar.market) : null,
          source: result.model,
        },
      });
      analysisId = row.id;
    } catch (error) {
      console.error("[radar] history persistence failed:", error);
    }

    // Real-marketplace suggestions from the static curated directory.
    let tagList: string[] = [];
    try {
      const parsed: unknown = JSON.parse(idea.tags);
      if (Array.isArray(parsed)) {
        tagList = parsed.filter((t): t is string => typeof t === "string").slice(0, 8);
      }
    } catch {
      tagList = [];
    }
    const marketplaces = suggestMarketplaces(idea.category, tagList);

    return jsonOk({
      status: "ok" as const,
      ideaId,
      analysisId,
      summary: radar.summary,
      proposals: radar.proposals,
      // Wave #52 — advisory market structure (null when the model produced
      // none; the UI degrades honestly instead of fabricating one).
      market: radar.market ?? null,
      marketplaces,
      model: result.model,
    });
  }
);

// GET — the analysis history (newest first, bounded to 30).
// Wave #52: each row also carries the persisted market structure parsed
// defensively (null for pre-#52 rows or corrupt payloads — never guessed).
export const GET = withApi({ auth: true }, async ({ user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const rows = await db.radarAnalysis.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: {
      id: true,
      ideaId: true,
      ideaTitle: true,
      summary: true,
      proposals: true,
      market: true,
      source: true,
      createdAt: true,
    },
  });
  const parseJson = (raw: string | null): unknown => {
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };
  const history = rows.map((r) => {
    let proposals: unknown = [];
    const parsedProposals = parseJson(r.proposals);
    if (Array.isArray(parsedProposals)) proposals = parsedProposals;
    const parsedMarket = parseJson(r.market);
    const market =
      parsedMarket && typeof parsedMarket === "object" && !Array.isArray(parsedMarket)
        ? parsedMarket
        : null;
    return {
      id: r.id,
      ideaId: r.ideaId,
      ideaTitle: r.ideaTitle,
      summary: r.summary,
      proposals,
      market,
      source: r.source,
      createdAt: r.createdAt.toISOString(),
    };
  });
  return jsonOk({ history });
});
