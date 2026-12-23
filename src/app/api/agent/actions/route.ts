// GET /api/agent/actions — the PENDING proposal queue (hardening wave).
// COPILOT proposals wait here for an explicit human answer; the agent page
// renders them with approve/reject. Read-only: only the owner's own queue,
// bounded to the newest 20 — the full history lives in AuditLog.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { db } from "@/lib/db";

export const GET = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "agent:actions:list" } },
  async ({ user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const actions = await db.agentAction.findMany({
      where: { userId: user.id, status: "PENDING" },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return jsonOk({
      actions: actions.map((a) => ({
        id: a.id,
        type: a.type,
        detail: a.detail,
        payloadJson: a.payloadJson,
        createdAt: a.createdAt.toISOString(),
      })),
    });
  }
);
