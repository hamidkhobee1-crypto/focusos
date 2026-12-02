// GET /api/opportunities/search?q=... — real web research for the radar.
//
// Authenticated + rate-limited. Results are proposals ONLY: they are never
// persisted automatically; recording happens through the existing POST
// /api/opportunities after explicit user review. An unconfigured service
// returns an honest "unconfigured" status — never fabricated results.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { opportunityWebSearch } from "@/modules/opportunities/web-search";

const searchQuerySchema = z.object({
  q: z.string().trim().min(2, "عبارت جست‌وجو حداقل دو نویسه است.").max(200),
});

export const GET = withApi(
  { auth: true, rateLimit: { max: 20, windowMs: 60_000, key: "opportunities-search" } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { q } = searchQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
    const outcome = await opportunityWebSearch(q);
    return jsonOk(outcome);
  }
);
