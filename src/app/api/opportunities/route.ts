// GET/POST /api/opportunities — رادار فرصت‌های درآمدی.
//
// Honest-by-design: FocusOS has no web-crawling research service, so every
// opportunity here is either recorded manually by the user (with an optional
// source URL) or imported by them from an external source they saw themselves.
// The API never fabricates opportunities, sources, or credibility — empty list
// means "no opportunities recorded yet", shown as an explicit empty state.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { opportunityCreateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

const listQuerySchema = z.object({
  status: z.enum(["NEW", "REVIEWING", "ACTED", "DISMISSED"]).optional(),
});

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد شوید.");
  const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const opportunities = await db.opportunity.findMany({
    where: { userId: user.id, ...(query.status ? { status: query.status } : {}) },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  return jsonOk({ opportunities });
});

export const POST = withApi({ auth: true }, async ({ req, user }) => {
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
  return jsonOk({ opportunity });
});
