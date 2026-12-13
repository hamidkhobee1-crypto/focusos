// GET /api/ideas/compare — the comparison board source (wave #56).
//
// Read-only: returns the user's OWN scored BACKLOG ideas shaped for the pure
// comparison builder (src/modules/ideas/comparison.ts). Nothing is computed
// here beyond what the stored IdeaScore rows already contain — no
// recomputation, no re-weighting, no fabrication. Deterministic order:
// finalScore desc, then updatedAt desc (stable sort over the fetched pool).
// ARCHIVED ideas are excluded by design: the board answers "which idea do I
// run next?" — archived rows are out of that decision, honestly.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { parseUnknownCriteria } from "@/modules/ideas/comparison";
import type { CriterionKey } from "@/modules/scoring/engine";
import { db } from "@/lib/db";

/** The pool cap: newest-first fetch, then the 24 best scores are served. */
const FETCH_POOL = 60;
export const COMPARE_CAP = 24;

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
      };
    })
    .filter((idea): idea is NonNullable<typeof idea> => idea !== null)
    // Stable sort (finalScore desc; ties keep the newest-first pool order).
    .sort((a, b) => b.finalScore - a.finalScore)
    .slice(0, COMPARE_CAP);
  return jsonOk({ ideas });
});
