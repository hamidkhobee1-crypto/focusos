// GET /api/push — the signed-in user's real-device push state (wave #74).
//
// Honest by contract: the answer distinguishes three server truths —
//  - pushConfigured(): the VAPID secrets exist on the server (else push is
//    OFF and the card says so — no fake enable button),
//  - publicKey: served to the browser only when configured (it is public by
//    design — RFC 8292 puts it in every Authorization header),
//  - subscriptions: the user's REAL registered devices with honest
//    bookkeeping (lastSentAt/lastError), never a fabricated "delivered".

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { db } from "@/lib/db";
import { pushConfigured } from "@/lib/env";
import { vapidKeysFromEnv, MAX_PUSH_TARGETS } from "@/lib/push-fanout";

function endpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).host;
  } catch {
    return "";
  }
}

export const GET = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "push:status" } },
  async ({ user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const configured = pushConfigured();
    const subscriptions = await db.pushSubscription.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        endpoint: true,
        deviceLabel: true,
        userAgent: true,
        lastSentAt: true,
        lastError: true,
        createdAt: true,
      },
    });
    const keys = vapidKeysFromEnv();
    return jsonOk({
      configured,
      publicKey: configured ? (keys?.publicKey ?? null) : null,
      maxSubscriptions: MAX_PUSH_TARGETS,
      subscriptions: subscriptions.map((s) => ({
        id: s.id,
        deviceLabel: s.deviceLabel,
        userAgent: s.userAgent,
        endpointHost: endpointHost(s.endpoint),
        lastSentAt: s.lastSentAt,
        lastError: s.lastError,
        createdAt: s.createdAt,
      })),
    });
  },
);
