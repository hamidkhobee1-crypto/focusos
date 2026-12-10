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
    let analysisId: string | null = null;
    try {
      const row = await db.radarAnalysis.create({
        data: {
          userId: user.id,
          ideaId,
          ideaTitle: idea.title,
          summary: radar.summary,
          proposals: JSON.stringify(radar.proposals),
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
      marketplaces,
      model: result.model,
    });
  }
);

// GET — the analysis history (newest first, bounded to 30).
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
      source: true,
      createdAt: true,
    },
  });
  const history = rows.map((r) => {
    let proposals: unknown = [];
    try {
      const parsed: unknown = JSON.parse(r.proposals);
      proposals = Array.isArray(parsed) ? parsed : [];
    } catch {
      proposals = [];
    }
    return {
      id: r.id,
      ideaId: r.ideaId,
      ideaTitle: r.ideaTitle,
      summary: r.summary,
      proposals,
      source: r.source,
      createdAt: r.createdAt.toISOString(),
    };
  });
  return jsonOk({ history });
});
