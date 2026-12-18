// GET /api/search?q=… — the REAL global search (wave #87 «جست‌وجوی سراسری واقعی»).
// One authed, rate-limited read across the user's own ten families; the
// palette (⌘K) renders the grouped results with the server-built real hrefs.
// Honest boundaries: q shorter than 2 is a 400 (same floor as the ideas
// search); an unknown term is an honest empty set, never a guess.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import {
  SEARCH_MIN_QUERY,
} from "@/lib/search-contract";
import { globalSearch } from "@/modules/search/service";

const searchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(SEARCH_MIN_QUERY, "عبارت جست‌وجو باید دست‌کم ۲ نویسه باشد.")
    .max(120),
});

export const GET = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "search" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { q } = searchQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
    return jsonOk(await globalSearch(user.id, q));
  },
);
