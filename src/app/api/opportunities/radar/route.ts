// POST /api/opportunities/radar — AI revenue-opportunity radar (decision #37,
// upgraded #40, wave #52) + GET — analysis history.
//
// Wave 0.29.0 — master-upgrade P0:
// - The forced five-proposal quota is GONE: the model returns 1..6 hypotheses
//   following the DATA. A deterministic INPUT GATE refuses to even call the
//   model when the idea is too thin — an honest `insufficient_input` envelope
//   with ZERO proposals, ZERO persistence and the exact gap list.
// - The prompt is ENRICHED with the idea's deep profile (revenuePaths,
//   competitors, strengths/weaknesses, acquisition channels, …) and the
//   user's Personal Operating Profile (skills/hours/budget/devices/constraints)
//   — all existing columns, no schema change.
// - The response carries a DETERMINISTIC evidence basis (provenance-ledger
//   counts + profile fields) and the gap list — never model-invented.
// - Marketplace suggestions stay category-keyed and curated: no generic
//   fallback, no irrelevant Digikala/Torob for SaaS/services, no forced
//   IRAN+GLOBAL mix (see marketplaces.ts).
// Honesty contract: proposals are ADVISORY — saved opportunities still go
// through POST /api/opportunities with sourceType AI and credibility UNKNOWN
// after explicit user review. Failures degrade honestly (503/502).

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { runModelJson } from "@/lib/ai/run";
import { aiUnavailableError } from "@/lib/ai/errors";
import {
  buildAiRadarMessages,
  computeEvidenceBasis,
  buildRadarEvidenceNote,
  computeRadarGaps,
  normalizeAiRadar,
  radarInputIsSufficient,
  sanitizeAiRadarOutput,
  aiRadarSchema,
  computeProfileGaps,
  type RadarProfileInput,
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
        // Wave 0.29.0 (P0-6) — the deep profile rides the prompt.
        capitalNotes: true,
        difficultyNotes: true,
        riskNotes: true,
        researchLinks: true,
        revenuePaths: true,
        features: true,
        competitors: true,
        strengths: true,
        weaknesses: true,
        productionSteps: true,
        advertisingChannels: true,
        acquisitionChannels: true,
        fieldSources: true,
      },
    });
    if (!idea) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");

    // The Personal Operating Profile (P0-6) — only REAL saved values ever
    // reach the prompt; a missing/empty profile is honestly absent.
    const settings = await db.userSettings.findUnique({
      where: { userId: user.id },
      select: {
        skills: true,
        weeklyFreeHours: true,
        budgetCap: true,
        currency: true,
        devices: true,
        experienceLevel: true,
        automationLevel: true,
        constraints: true,
        projectPreferences: true,
        shortTermGoals: true,
        longTermGoals: true,
        // P1-W2 (0.31.0) — Revenue Profile completion fields.
        languages: true,
        marketRegion: true,
        paymentConstraints: true,
        availableResources: true,
      },
    });
    const profile: RadarProfileInput | null = settings
      ? {
          skills: settings.skills,
          weeklyFreeHours: settings.weeklyFreeHours,
          budgetCap: settings.budgetCap,
          currency: settings.currency,
          devices: settings.devices,
          experienceLevel: settings.experienceLevel,
          automationLevel: settings.automationLevel,
          constraints: settings.constraints,
          projectPreferences: settings.projectPreferences,
          shortTermGoals: settings.shortTermGoals,
          longTermGoals: settings.longTermGoals,
          // P1-W2 (0.31.0) — the Revenue Profile completion fields.
          languages: settings.languages,
          marketRegion: settings.marketRegion,
          paymentConstraints: settings.paymentConstraints,
          availableResources: settings.availableResources,
        }
      : null;

    // Deterministic evidence reporting (P0-8) — computed from the provenance
    // ledger + profile, NEVER from the model.
    const evidenceBasis = computeEvidenceBasis(idea.fieldSources, profile);
    const evidenceNote = buildRadarEvidenceNote(evidenceBasis);
    const gaps = computeRadarGaps(idea);
    // P1-W2 (0.31.0) — the deterministic §7.1 profile gaps: profile facts
    // whose absence materially changes the recommendation, shown verbatim.
    const profileGaps = computeProfileGaps(profile);

    // Real-marketplace suggestions from the static curated directory —
    // category-keyed, possibly EMPTY (honest no-match, no generic fallback).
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

    // Wave 0.29.0 (P0-3/P0-4) — the deterministic insufficient-input gate:
    // an idea without a title or substantive grounding fields gets ZERO
    // proposals, ZERO model calls and ZERO persisted history — the honest
    // answer names exactly what is missing instead of pretending to analyze.
    if (!radarInputIsSufficient(idea)) {
      return jsonOk({
        status: "insufficient_input" as const,
        ideaId,
        analysisId: null,
        summary:
          "دادهٔ ایده برای یک تحلیل مشخص کافی نیست — هیچ فرضیه‌ای ساخته نشد تا گمان، تحلیل جلوه نکند. فیلدهای زیر را تکمیل کنید و دوباره تحلیل بگیرید.",
        proposals: [],
        market: null,
        marketplaces,
        gaps,
        profileGaps,
        evidenceBasis,
        evidenceNote,
        model: "none", // honest: no model was called
      });
    }

    const result = await runModelJson(buildAiRadarMessages(idea, profile), aiRadarSchema, {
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
    // fabricated). The insufficient-input path above persists NOTHING.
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
      // Wave 0.29.0 (P0-8) — deterministic evidence reporting.
      gaps,
      profileGaps,
      evidenceBasis,
      evidenceNote,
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
