// GET /api/ideas/similar — token-similar ideas for a given title.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { idString } from "@/lib/validation/schemas";
import { findSimilarIdeas } from "@/modules/ideas/service";

const querySchema = z.object({
  title: z.string().trim().min(2, "عنوان باید حداقل ۲ نویسه باشد").max(120),
  excludeId: idString.optional(),
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = querySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const similar = await findSimilarIdeas(user.id, query.title, query.excludeId);
  return jsonOk(similar);
});
