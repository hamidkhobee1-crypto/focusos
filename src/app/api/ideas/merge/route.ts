// POST /api/ideas/merge — merge two of the user's own BACKLOG ideas.
//
// The primary keeps its identity; the absorbed idea is ARCHIVED (never
// deleted — history is preserved) with an explicit note. Empty text fields of
// the primary are filled from the absorbed idea, tags/links are unioned, and
// provenance entries travel with the copied fields. This is an explicit user
// action (confirmation happens in the UI before this call) and is
// audit-logged. Rate-limited: a deliberate, low-frequency operation.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { mergeIdeas } from "@/modules/ideas/service";
import { db } from "@/lib/db";

const mergeSchema = z
  .object({
    primaryId: z.string().min(1).max(64),
    absorbId: z.string().min(1).max(64),
  })
  .refine((d) => d.primaryId !== d.absorbId, {
    message: "یک ایده نمی‌تواند با خودش ادغام شود.",
    path: ["absorbId"],
  });

export const POST = withApi(
  { auth: true, rateLimit: { max: 10, windowMs: 60_000, key: "ideas-merge" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const body = mergeSchema.parse(await req.json());
    // Pre-check existence for a friendlier error before the transaction.
    const count = await db.idea.count({
      where: { id: { in: [body.primaryId, body.absorbId] }, userId: user.id },
    });
    if (count !== 2) {
      throw new ApiError(404, "IDEA_NOT_FOUND", "ایده‌ها یافت نشدند یا متعلق به شما نیستند.");
    }
    const result = await mergeIdeas(user.id, body.primaryId, body.absorbId, clientIp(req));
    return jsonOk(result);
  }
);
