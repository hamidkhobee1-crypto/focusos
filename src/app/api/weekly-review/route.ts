// GET/POST /api/weekly-review — the weekly review of the Personal Execution OS.
//
// One review per week (unique per user + weekStart). POST upserts: writing the
// same week again replaces the fields (an explicit user action — no hidden
// history rewrite of other weeks). The review feeds decision memory & learning:
// what was built, evidence summary, hypotheses confirmed/rejected, real time
// spent, blockers and the next key action. Nothing is auto-filled or guessed.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { weeklyReviewSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const limitParam = Number(req.nextUrl.searchParams.get("limit") ?? "12");
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(Math.trunc(limitParam), 1), 52) : 12;
  const reviews = await db.weeklyReview.findMany({
    where: { userId: user.id },
    orderBy: { weekStart: "desc" },
    take: limit,
  });
  return jsonOk({ reviews });
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "weekly-review" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = weeklyReviewSchema.parse(await req.json());
  const saved = await db.weeklyReview.upsert({
    where: { userId_weekStart: { userId: user.id, weekStart: body.weekStart } },
    create: { ...body, userId: user.id },
    update: {
      builtWhat: body.builtWhat,
      evidenceSummary: body.evidenceSummary,
      hypothesesConfirmed: body.hypothesesConfirmed,
      hypothesesRejected: body.hypothesesRejected,
      timeSpentMinutes: body.timeSpentMinutes,
      costNotes: body.costNotes,
      blockers: body.blockers,
      nextKeyAction: body.nextKeyAction,
    },
  });
  await writeAudit({
    userId: user.id,
    action: "weekly_review.saved",
    entity: "WeeklyReview",
    entityId: saved.id,
    meta: { weekStart: body.weekStart },
    ip: clientIp(req),
  });
  return jsonOk({ review: saved });
});
