// GET /api/ideas/merge/preview — dry-run plan for merging two BACKLOG ideas.
//
// Composes the EXACT same pure plan (`buildMergePlan`) the executing merge
// applies, so what the user reads in the confirm dialog is byte-for-byte what
// will happen. Read-only: nothing is written, nothing is archived. The same
// guards as POST /api/ideas/merge (existence, ownership, BACKLOG×BACKLOG) run
// here, so the UI never shows a plan that the real merge would reject.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { db } from "@/lib/db";
import { buildMergePlan } from "@/modules/ideas/merge-plan";

const previewSchema = z
  .object({
    primaryId: z.string().min(1).max(64),
    absorbId: z.string().min(1).max(64),
  })
  .refine((d) => d.primaryId !== d.absorbId, {
    message: "یک ایده نمی‌تواند با خودش ادغام شود.",
    path: ["absorbId"],
  });

export const GET = withApi(
  { auth: true, rateLimit: { max: 30, windowMs: 60_000, key: "ideas-merge-preview" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const url = new URL(req.url);
    const body = previewSchema.parse({
      primaryId: url.searchParams.get("primaryId") ?? "",
      absorbId: url.searchParams.get("absorbId") ?? "",
    });
    const [primary, absorb] = await Promise.all([
      db.idea.findFirst({ where: { id: body.primaryId, userId: user.id } }),
      db.idea.findFirst({ where: { id: body.absorbId, userId: user.id } }),
    ]);
    if (!primary || !absorb) {
      throw new ApiError(404, "IDEA_NOT_FOUND", "ایده‌ها یافت نشدند یا متعلق به شما نیستند.");
    }
    if (primary.status !== "BACKLOG" || absorb.status !== "BACKLOG") {
      throw new ApiError(
        409,
        "IDEA_MERGE_STATUS",
        "ادغام فقط برای ایده‌های «در صندوق» ممکن است؛ ابتدا ایده‌ها را از آرشیو خارج کنید."
      );
    }
    const absorbHasScores =
      (await db.ideaScore.findUnique({ where: { ideaId: absorb.id }, select: { id: true } })) !==
      null;
    const plan = buildMergePlan(primary, absorb, absorbHasScores);
    return jsonOk({
      plan,
      primary: { id: primary.id, title: primary.title },
      absorb: { id: absorb.id, title: absorb.title },
    });
  }
);
