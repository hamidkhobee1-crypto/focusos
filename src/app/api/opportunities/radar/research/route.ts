// POST /api/opportunities/radar/research — REAL web market research
// (wave #52, audit §5): four research intents (competitors / pricing /
// market size / channels) built from the user's OWN recorded idea and run
// against the optional web-search provider.
//
// Honesty contract (same DNA as the radar and /api/opportunities/search):
// - With no configured provider the answer is honestly "unconfigured" —
//   nothing is fabricated and the user is guided to manual verification.
// - Hits are real provider results: http(s)-only URLs, control-char-stripped
//   text, freshness ONLY from real signals (provider age / explicit date)
//   with its basis labeled, deterministic dedupe (normalized URL, then
//   same-host + title prefix).
// - READ-ONLY: queries and hits are never persisted and no audit row is
//   written. Rate-limited like the AI radar.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { runMarketResearch } from "@/modules/opportunities/market-research";
import { db } from "@/lib/db";

const bodySchema = z.object({ ideaId: z.string().min(1) });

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
    // Both honest degraded states (unconfigured/error) and the ok state use
    // the same envelope — the UI renders the status it actually got.
    return jsonOk(outcome);
  }
);
