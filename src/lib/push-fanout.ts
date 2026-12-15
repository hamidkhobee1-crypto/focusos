/**
 * Real phone delivery — the push fan-out (wave #74).
 *
 * Every notification row (decision #39) can now ride a real Web Push message
 * to the user's devices. The contract mirrors the notification layer's DNA:
 *  - Best-effort and never-throwing: a broken push (absent secrets, dead
 *    endpoint, network window) can never break the flow that notified.
 *  - Bounded: at most MAX_PUSH_TARGETS devices per fan-out, each send one
 *    bounded attempt with a hard 5s deadline — a push that may or may not
 *    have landed is recorded as failed, never blind-retried (same rule as
 *    the database write path).
 *  - Honest bookkeeping: lastSentAt/lastError are real per-device state the
 *    settings card renders; 404/410 endpoints are pruned (the push service's
 *    own contract: the subscription is gone forever).
 *  - Absent VAPID secrets → push is OFF (null) — never a fabricated success.
 */

import { db } from "@/lib/db";
import { DbTimeoutError, withTimeout } from "@/lib/db-timeout";
import { bytesToB64u, sendWebPush, type VapidKeys } from "@/lib/web-push";

/** Hard cap on devices addressed by one fan-out (matches the subscribe cap). */
export const MAX_PUSH_TARGETS = 10;

/** Hard deadline for one push-service POST (mirrors DB_QUERY_TIMEOUT_MS). */
export const PUSH_SEND_TIMEOUT_MS = 5_000;

export function vapidKeysFromEnv(): VapidKeys | null {
  // Call-time reads (same Workers constraint as pushConfigured): secrets are
  // only populated inside a request context — a module-init snapshot would
  // always be empty on the deployment.
  const publicKey = process.env.VAPID_PUBLIC_KEY ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY ?? "";
  if (!publicKey || !privateKey) return null;
  return {
    publicKey,
    privateKey,
    subject: process.env.VAPID_SUBJECT ?? "mailto:focusos@example.com",
  };
}

/** The SW-facing payload — public/sw.js builds the Notification from it. */
export interface PushPayload {
  title: string;
  body: string;
  /** In-app navigation target (starts with "/") — passed through as-is. */
  link?: string;
  /** Tag so the phone replaces a stale reminder instead of stacking copies. */
  tag?: string;
}

export interface FanOutSummary {
  total: number;
  sent: number;
  failed: number;
  pruned: number;
}

/**
 * Deliver one payload to ALL of the user's push subscriptions. Returns null
 * when push is unconfigured or the fan-out itself failed — the caller never
 * learns a fake "delivered". `fetchImpl` is injectable for tests.
 */
export async function fanOutPush(
  userId: string,
  payload: PushPayload,
  fetchImpl: typeof fetch = fetch,
): Promise<FanOutSummary | null> {
  const keys = vapidKeysFromEnv();
  if (!keys) return null;
  try {
    const subs = await db.pushSubscription.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      take: MAX_PUSH_TARGETS,
    });
    if (subs.length === 0) return { total: 0, sent: 0, failed: 0, pruned: 0 };

    const bytes = new TextEncoder().encode(
      JSON.stringify({ title: payload.title, body: payload.body, link: payload.link, tag: payload.tag }),
    );

    let sent = 0;
    let failed = 0;
    let pruned = 0;
    for (const sub of subs) {
      let result;
      try {
        // One bounded attempt — the deadline races the REAL send promise, so
        // an unanswered push is an honest failure, not a retry (the push
        // service may have applied the message already).
        result = await withTimeout(
          sendWebPush(
            { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
            bytes,
            keys,
            fetchImpl,
          ),
          PUSH_SEND_TIMEOUT_MS,
          "push:send",
        );
      } catch (error) {
        result = {
          ok: false,
          status: 0,
          shouldPrune: false,
          error:
            error instanceof DbTimeoutError
              ? `push send timed out after ${PUSH_SEND_TIMEOUT_MS}ms`
              : error instanceof Error
                ? error.message
                : String(error),
        };
      }
      if (result.shouldPrune) {
        pruned += 1;
        await db.pushSubscription.delete({ where: { id: sub.id } });
        continue;
      }
      if (result.ok) {
        sent += 1;
        await db.pushSubscription.update({
          where: { id: sub.id },
          data: { lastSentAt: new Date(), lastError: null },
        });
      } else {
        failed += 1;
        await db.pushSubscription.update({
          where: { id: sub.id },
          data: { lastError: result.error ?? `HTTP ${result.status}` },
        });
      }
    }
    return { total: subs.length, sent, failed, pruned };
  } catch (error) {
    console.error("[push] fan-out failed (honest, non-fatal):", error);
    return null;
  }
}

/** Test payload copy — the settings card's «ارسال اعلان آزمایشی». */
export function pushTestPayload(): PushPayload {
  return {
    title: "اعلان آزمایشی فوکوس‌او‌اس",
    body: "اگر این پیام را روی گوشی می‌بینید، اعلان واقعی فعال است؛ از ایده تا نتیجهٔ واقعی.",
    link: "/dashboard",
    tag: "focusos-test",
  };
}
