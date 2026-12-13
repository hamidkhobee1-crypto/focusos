// POST /api/opportunities/radar/research — REAL web market research
// (wave #52, audit §5): four research intents (competitors / pricing /
// market size / channels) built from the user's OWN recorded idea and run
// against the optional web-search provider.
// GET — the research-run history (wave #58).
//
// Honesty contract (same DNA as the radar and /api/opportunities/search):
// - With no configured provider the answer is honestly "unconfigured" —
//   nothing is fabricated and the user is guided to manual verification.
// - Hits are real provider results: http(s)-only URLs, control-char-stripped
//   text, freshness ONLY from real signals (provider age / explicit date)
//   with its basis labeled, deterministic dedupe (normalized URL, then
//   same-host + title prefix).
// - Wave #58 — contract evolution: a SUCCESSFUL run is persisted best-effort
//   as a ResearchRun row (the exact outbound queries + the honest stats + the
//   real hits with their freshness labels) so the user can revisit it exactly
//   like the AI-radar history. Unconfigured/error outcomes stay transient and
//   are never rows; every hit remains advisory — nothing is ever
//   auto-registered as an opportunity — and a history failure never breaks
//   the research response itself.
// - Rate-limited like the AI radar.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import {
  buildResearchQueries,
  runMarketResearch,
  type ResearchHit,
  type ResearchQuery,
  type ResearchStats,
} from "@/modules/opportunities/market-research";
import { db } from "@/lib/db";

const bodySchema = z.object({ ideaId: z.string().min(1) });

const RESEARCH_HISTORY_CAP = 30;

export const POST = withApi(
  {
    auth: true,
    rateLimit: { key: "opportunities-research", max: 10, windowMs: 5 * 60_000 },
  },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { ideaId } = bodySchema.parse(await req.json());

    const idea = await db.idea.findFirst({
      where: { id: ideaId, userId: user.id },
      select: { title: true, category: true, tags: true },
    });
    if (!idea) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");

    // Let a malformed tags payload degrade to an empty list — the research
    // builder only uses title/category anyway.
    const outcome = await runMarketResearch(idea, process.env);

    // Wave #58 — persist the history row (best-effort; a history failure
    // never breaks the research itself — the response stays the primary
    // artifact). Only an OK run becomes a row: unconfigured/error are
    // transient honest states, not research history. The persisted queries
    // come from the same pure builder the orchestrator ran — identical by
    // construction, never reconstructed after the fact.
    let researchRunId: string | null = null;
    if (outcome.status === "ok") {
      try {
        const row = await db.researchRun.create({
          data: {
            userId: user.id,
            ideaId,
            ideaTitle: idea.title,
            queries: JSON.stringify(buildResearchQueries(idea)),
            stats: JSON.stringify(outcome.stats),
            hits: JSON.stringify(outcome.hits),
          },
        });
        researchRunId = row.id;
      } catch (error) {
        console.error("[research] history persistence failed:", error);
      }
    }

    // Both honest degraded states (unconfigured/error) and the ok state use
    // the same envelope — the UI renders the status it actually got. The
    // run id is additive and only present on persisted (ok) runs.
    return jsonOk(
      outcome.status === "ok" ? { ...outcome, researchRunId } : outcome
    );
  }
);

// GET — the research-run history (newest first, bounded to 30 rows, same cap
// as the AI-radar history). Every JSON column is parsed defensively: a
// corrupt row degrades to empty arrays / null stats and is rendered as an
// honest degraded entry — never fabricated, never a crash. An optional
// ?ideaId= narrows the ledger to one idea; ownership is guaranteed by the
// userId in the where-clause (a foreign ideaId simply matches nothing).
export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const ideaIdParam = new URL(req.url).searchParams.get("ideaId") ?? "";
  const ideaId = ideaIdParam.trim().length >= 1 && ideaIdParam.length <= 64 ? ideaIdParam.trim() : null;

  const rows = await db.researchRun.findMany({
    where: ideaId ? { userId: user.id, ideaId } : { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: RESEARCH_HISTORY_CAP,
    select: {
      id: true,
      ideaId: true,
      ideaTitle: true,
      queries: true,
      stats: true,
      hits: true,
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
    const queriesRaw = parseJson(r.queries);
    const statsRaw = parseJson(r.stats);
    const hitsRaw = parseJson(r.hits);
    return {
      id: r.id,
      ideaId: r.ideaId,
      ideaTitle: r.ideaTitle,
      queries: Array.isArray(queriesRaw) ? (queriesRaw as ResearchQuery[]) : [],
      stats:
        statsRaw && typeof statsRaw === "object" && !Array.isArray(statsRaw)
          ? (statsRaw as ResearchStats)
          : null,
      hits: Array.isArray(hitsRaw) ? (hitsRaw as ResearchHit[]) : [],
      createdAt: r.createdAt.toISOString(),
    };
  });

  return jsonOk({ history });
});
