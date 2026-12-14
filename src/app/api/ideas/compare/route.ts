// GET /api/ideas/compare — the comparison board source (wave #56).
//
// Read-only: returns the user's OWN scored BACKLOG ideas shaped for the pure
// comparison builder (src/modules/ideas/comparison.ts). Nothing is computed
// here beyond what the stored IdeaScore rows already contain — no
// recomputation, no re-weighting, no fabrication. Deterministic order:
// finalScore desc, then updatedAt desc (stable sort over the fetched pool).
// ARCHIVED ideas are excluded by design: the board answers "which idea do I
// run next?" — archived rows are out of that decision, honestly.
//
// Wave #59 — the deep-profile half of the board: the three stored deep JSON
// columns (revenuePaths / features / competitors, wave #57) ride along the
// SAME defensive parse the unknownCriteria column has always had — a corrupt
// column degrades to empty arrays, never a guess, never a crash. The stored
// rows are transported verbatim (clamped to the form caps); nothing is
// recomputed or ranked on the wire.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { parseStoredDeepProfile, parseUnknownCriteria } from "@/modules/ideas/comparison";
import type { CriterionKey } from "@/modules/scoring/engine";
import { db } from "@/lib/db";

/** The pool cap: newest-first fetch, then the 24 best scores are served. */
const FETCH_POOL = 60;
export const COMPARE_CAP = 24;

/**
 * Parse a stored JSON TEXT column defensively (wave #59): null/corrupt input
 * degrades to null and the deep parser treats it as "nothing stored" — the
 * same honest degradation unknownCriteria has always had.
 */
const parseJsonColumn = (raw: string | null): unknown => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
};

const CRITERION_COLUMNS: readonly CriterionKey[] = [
  "revenue",
  "problemIntensity",
  "technicalFeasibility",
  "lowCapital",
  "automation",
  "customerReach",
  "testSpeed",
  "competitiveEdge",
];

export const GET = withApi({ auth: true }, async ({ user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const rows = await db.idea.findMany({
    where: { userId: user.id, status: "BACKLOG", score: { isNot: null } },
    include: { score: true },
    orderBy: { updatedAt: "desc" },
    take: FETCH_POOL,
  });
  const ideas = rows
    .map((row) => {
      const score = row.score;
      if (!score) return null; // filtered in SQL already — defensive only
      const scores = {} as Record<CriterionKey, number>;
      for (const key of CRITERION_COLUMNS) scores[key] = score[key];
      return {
        id: row.id,
        title: row.title,
        scores,
        unknownCriteria: parseUnknownCriteria(score.unknownCriteria),
        finalScore: score.finalScore,
        attractiveness: score.attractivenessScore,
        profileFit: score.profileFitScore,
        evidence: score.evidenceScore,
        // Wave #59 — stored deep rows, defensively parsed (corrupt → empty,
        // never a guess). The raw columns are JSON strings on the Idea row.
        // Wave #67 — the five comprehensive families ride the same parse.
        deepProfile: parseStoredDeepProfile({
          revenuePaths: parseJsonColumn(row.revenuePaths),
          features: parseJsonColumn(row.features),
          competitors: parseJsonColumn(row.competitors),
          strengths: parseJsonColumn(row.strengths),
          weaknesses: parseJsonColumn(row.weaknesses),
          productionSteps: parseJsonColumn(row.productionSteps),
          advertisingChannels: parseJsonColumn(row.advertisingChannels),
          acquisitionChannels: parseJsonColumn(row.acquisitionChannels),
        }),
      };
    })
    .filter((idea): idea is NonNullable<typeof idea> => idea !== null)
    // Stable sort (finalScore desc; ties keep the newest-first pool order).
    .sort((a, b) => b.finalScore - a.finalScore)
    .slice(0, COMPARE_CAP);
  return jsonOk({ ideas });
});
