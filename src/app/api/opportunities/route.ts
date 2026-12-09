// GET/POST /api/opportunities — رادار فرصت‌های درآمدی.
//
// Honest-by-design: opportunities are recorded manually by the user, or
// pre-filled from the optional real web-search adapter (proposal → user
// review → explicit save). The API never fabricates opportunities, sources,
// or credibility — empty list means "no opportunities recorded yet", shown
// as an explicit empty state. `search.configured` (additive field) honestly
// reports whether a search service secret was configured.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { withHasMore, pageQuery, pagedParams, pagedResult } from "@/lib/api/pagination";
import { clientIp } from "@/lib/api/origin";
import { opportunityCreateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { notifyUser, opportunitySavedNotification } from "@/lib/notifications";
import { searchConfigured } from "@/lib/env";
import { db } from "@/lib/db";

const listQuerySchema = z.object({
  status: z.enum(["NEW", "REVIEWING", "ACTED", "DISMISSED"]).optional(),
  ...pageQuery,
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد شوید.");
  const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const paging = pagedParams(query);
  const rows = await db.opportunity.findMany({
    where: { userId: user.id, ...(query.status ? { status: query.status } : {}) },
    orderBy: { updatedAt: "desc" },
    skip: paging?.skip,
    take: paging ? paging.take : 201,
  });
  if (paging) {
    const { items: opportunities, page, pageSize, hasMore } = pagedResult(rows, paging);
    return jsonOk({ opportunities, search: { configured: searchConfigured() }, hasMore, page, pageSize });
  }
  const { items: opportunities, hasMore } = withHasMore(rows, 200);
  return jsonOk({ opportunities, search: { configured: searchConfigured() }, hasMore });
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "opportunities" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد شوید.");
  const body = opportunityCreateSchema.parse(await req.json());
  const ip = clientIp(req);

  if (body.relatedIdeaId) {
    const idea = await db.idea.findFirst({
      where: { id: body.relatedIdeaId, userId: user.id },
      select: { id: true },
    });
    if (!idea) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");
  }

  const opportunity = await db.opportunity.create({
    data: {
      userId: user.id,
      title: body.title,
      description: body.description,
      sourceUrl: body.sourceUrl,
      sourceType: body.sourceType,
      credibility: body.credibility,
      pros: JSON.stringify(body.pros),
      cons: JSON.stringify(body.cons),
      suggestedAction: body.suggestedAction,
      relatedIdeaId: body.relatedIdeaId ?? null,
      notes: body.notes,
    },
  });
  await writeAudit({
    userId: user.id,
    action: "opportunity.created",
    entity: "Opportunity",
    entityId: opportunity.id,
    ip,
  });
  // Decision #39: bell event for the saved opportunity — best-effort.
  await notifyUser(user.id, opportunitySavedNotification(opportunity.title));
  return jsonOk({ opportunity });
});
