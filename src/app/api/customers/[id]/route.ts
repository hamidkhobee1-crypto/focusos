// PATCH/DELETE /api/customers/[id] — update or delete an owned customer.
//
// Hardening follows the finance [id] pattern: ownership is enforced on the
// write itself via user-scoped updateMany/deleteMany, so a check-then-act
// race can never touch another user's row; a lost race answers the same
// honest 404 as a foreign id. Deleting a customer is SetNull on attributed
// transactions — money history never vanishes with the contact.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { customerUpdateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const PATCH = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "customers" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = customerUpdateSchema.parse(await req.json());

  if (body.opportunityId) {
    const opportunity = await db.opportunity.findFirst({
      where: { id: body.opportunityId, userId: user.id },
      select: { id: true },
    });
    if (!opportunity) throw new ApiError(404, "OPPORTUNITY_NOT_FOUND", "فرصت یافت نشد.");
  }
  if (body.projectId) {
    const project = await db.project.findFirst({
      where: { id: body.projectId, userId: user.id },
      select: { id: true },
    });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  }

  const patched = await db.customer.updateMany({
    where: { id, userId: user.id },
    data: {
      ...(body.displayName !== undefined ? { displayName: body.displayName } : {}),
      ...(body.contactNote !== undefined ? { contactNote: body.contactNote } : {}),
      ...(body.source !== undefined ? { source: body.source } : {}),
      ...(body.acquisitionChannel !== undefined ? { acquisitionChannel: body.acquisitionChannel } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.opportunityId !== undefined ? { opportunityId: body.opportunityId ?? null } : {}),
      ...(body.projectId !== undefined ? { projectId: body.projectId ?? null } : {}),
      ...(body.firstContactAt !== undefined
        ? { firstContactAt: body.firstContactAt ? new Date(body.firstContactAt) : null }
        : {}),
      ...(body.notes !== undefined ? { notes: body.notes } : {}),
    },
  });
  if (patched.count === 0) {
    throw new ApiError(404, "CUSTOMER_NOT_FOUND", "مشتری یافت نشد.");
  }
  const customer = await db.customer.findFirstOrThrow({
    where: { id, userId: user.id },
  });
  await writeAudit({
    userId: user.id,
    action: "customer.updated",
    entity: "Customer",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ customer });
});

export const DELETE = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "customers" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const deleted = await db.customer.deleteMany({ where: { id, userId: user.id } });
  if (deleted.count === 0) {
    throw new ApiError(404, "CUSTOMER_NOT_FOUND", "مشتری یافت نشد.");
  }
  await writeAudit({
    userId: user.id,
    action: "customer.deleted",
    entity: "Customer",
    entityId: id,
    ip: clientIp(req),
  });
  return jsonOk({ deleted: true });
});
