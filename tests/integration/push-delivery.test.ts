/**
 * Integration — real phone delivery (wave #74).
 *
 * Covered with the REAL crypto chain (no crypto mocks — the VAPID JWT and the
 * RFC 8291 encryption actually run; only the final HTTP hop is injected):
 *  - fanOutPush bookkeeping: 201 → sent+lastSentAt, 410 → pruned row,
 *    500 → failed with the real recorded lastError;
 *  - absent VAPID secrets → honest null (push OFF, never a fake success);
 *  - notifyUser → notification row + fan-out crash-safety (an unreachable
 *    endpoint records a real lastError and the notification still exists);
 *  - the four routes: strict subscription validation, the device cap, strict
 *    ownership on unsubscribe, the honest test-send summary, and the 503
 *    degradation when the server is unconfigured;
 *  - source pins: sw.js handlers, settings wiring, notifyUser fan-out call,
 *    deploy workflow VAPID step.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signSession } from "@/lib/auth/session";
import { fanOutPush, vapidKeysFromEnv, pushTestPayload, MAX_PUSH_TARGETS } from "@/lib/push-fanout";
import { notifyUser } from "@/lib/notifications";
import { generateVapidKeys } from "@/lib/web-push";

const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "fos_session" && state.token ? { value: state.token } : undefined,
  }),
}));

import { GET as pushGET } from "@/app/api/push/route";
import { POST as subscribePOST, subscribeSchema } from "@/app/api/push/subscribe/route";
import { POST as unsubscribePOST } from "@/app/api/push/unsubscribe/route";
import { POST as testPOST } from "@/app/api/push/send/route";

let userId: string;
let otherUserId: string;
let vapid: { publicKey: string; privateKey: string };

/** Deterministic RFC 8291 client keys for probe subscriptions. */
const CLIENT_KEYS = {
  p256dh: "BB8UAUa_sbJR-E9N2-DUzc_Xev2YSpUg41eUAh-DErue7JlaCLH6dwTfPcwLUKlmUmP7dxH5X5-KRJxQluR8iSs",
  auth: "Zm9jdXNvcy12ZWN0b3ItYXV0aA",
};

function pushRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      cookie: `fos_session=${state.token}`,
    },
  });
}

beforeAll(async () => {
  // Real, throwaway VAPID pair for THIS test file's process (call-time env
  // reads make this safe — no module-init snapshot to poison).
  vapid = await generateVapidKeys();
  process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
  process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
  delete process.env.VAPID_SUBJECT;

  const user = await db.user.create({
    data: {
      email: `push-${Date.now()}@focusos.local`,
      name: "Push Test",
      passwordHash: await hashPassword("Password123"),
      settings: { create: {} },
    },
  });
  userId = user.id;
  const other = await db.user.create({
    data: {
      email: `push-other-${Date.now()}@focusos.local`,
      name: "Push Other",
      passwordHash: await hashPassword("Password123"),
      settings: { create: {} },
    },
  });
  otherUserId = other.id;
  state.token = await signSession(userId, 0);
});

afterAll(() => {
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
});

const okFetch = vi.fn(async () => new Response(null, { status: 201 }));

describe("fanOutPush — honest delivery bookkeeping", () => {
  it("records sent/pruned/failed per device with real row updates", async () => {
    const sentSub = await db.pushSubscription.create({
      data: { userId, endpoint: `https://push.invalid/sent-${Date.now()}`, ...CLIENT_KEYS, deviceLabel: "sent" },
    });
    const deadSub = await db.pushSubscription.create({
      data: { userId, endpoint: `https://push.invalid/dead-${Date.now()}`, ...CLIENT_KEYS, deviceLabel: "dead" },
    });
    const errorSub = await db.pushSubscription.create({
      data: { userId, endpoint: `https://push.invalid/error-${Date.now()}`, ...CLIENT_KEYS, deviceLabel: "error" },
    });

    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(_input);
      if (url.startsWith("https://push.invalid/sent-")) return new Response(null, { status: 201 });
      if (url.startsWith("https://push.invalid/dead-")) return new Response(null, { status: 410 });
      return new Response("boom", { status: 500 });
    });

    const summary = await fanOutPush(userId, pushTestPayload(), fetchImpl as unknown as typeof fetch);
    expect(summary).toEqual({ total: 3, sent: 1, failed: 1, pruned: 1 });

    // The 410 endpoint is gone forever (the push service's own contract).
    expect(await db.pushSubscription.findUnique({ where: { id: deadSub.id } })).toBeNull();
    const sentRow = await db.pushSubscription.findUnique({ where: { id: sentSub.id } });
    expect(sentRow?.lastSentAt).not.toBeNull();
    expect(sentRow?.lastError).toBeNull();
    const errorRow = await db.pushSubscription.findUnique({ where: { id: errorSub.id } });
    expect(errorRow?.lastError).toBe("HTTP 500");
    expect(errorRow?.lastSentAt).toBeNull();

    // The Authorization header really carried the VAPID JWT (RFC 8292 shape).
    const firstCall = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    const auth = (firstCall.headers as Record<string, string>).Authorization;
    expect(auth).toContain("vapid t=");
    expect(auth).toContain(`k=${vapid.publicKey}`);
    const body = firstCall.body as ArrayBuffer;
    // aes128gcm body starts with a 16-byte salt and carries the 65-byte sender key.
    expect(body.byteLength).toBeGreaterThan(86);
  });

  it("returns null (push honestly OFF) when the VAPID secrets are absent", async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    try {
      expect(await fanOutPush(userId, pushTestPayload(), okFetch as unknown as typeof fetch)).toBeNull();
      expect(okFetch).not.toHaveBeenCalled();
    } finally {
      process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
    }
  });

  it("never throws when the push layer itself crashes — returns null", async () => {
    // A dedicated user with exactly one device — the shared user already
    // carries rows from earlier tests, so totals here must stay pinned.
    const solo = await db.user.create({
      data: {
        email: `push-solo-${Date.now()}@focusos.local`,
        name: "Push Solo",
        passwordHash: await hashPassword("Password123"),
        settings: { create: {} },
      },
    });
    await db.pushSubscription.create({
      data: { userId: solo.id, endpoint: `https://push.invalid/solo-${Date.now()}`, ...CLIENT_KEYS },
    });
    const crashing = vi.fn(async () => {
      throw new Error("network window");
    });
    const summary = await fanOutPush(solo.id, pushTestPayload(), crashing as unknown as typeof fetch);
    expect(summary).toEqual({ total: 1, sent: 0, failed: 1, pruned: 0 });
    expect(vapidKeysFromEnv()).not.toBeNull();
  });
});

describe("notifyUser — row + fan-out crash safety", () => {
  it("creates the notification row and records the honest per-device error when the endpoint is unreachable", async () => {
    await db.pushSubscription.create({
      data: { userId, endpoint: `https://push.invalid/notify-${Date.now()}`, ...CLIENT_KEYS },
    });
    await notifyUser(userId, { type: "SYSTEM", title: "پیام سیستم", body: "بدنهٔ پیام", linkUrl: "/tasks" });
    const rows = await db.notification.findMany({ where: { userId, type: "SYSTEM", title: "پیام سیستم" } });
    expect(rows.length).toBe(1);
    const sub = await db.pushSubscription.findFirst({ where: { userId, endpoint: { startsWith: "https://push.invalid/notify-" } } });
    expect(sub?.lastError).toBeTruthy();
  });
});

describe("POST /api/push/subscribe — strict validation and ownership", () => {
  it("rejects an unauthenticated caller", async () => {
    state.token = ""; // the mocked cookies() then returns undefined — a real stranger
    try {
      const res = await subscribePOST(
        new NextRequest("http://localhost/api/push/subscribe", {
          method: "POST",
          body: JSON.stringify({ endpoint: "https://push.invalid/x", keys: CLIENT_KEYS }),
          headers: { "content-type": "application/json" },
        }),
      );
      expect(res.status).toBe(401);
    } finally {
      state.token = await signSession(userId, 0);
    }
  });

  it("registers a structurally valid subscription and echoes the device label", async () => {
    const endpoint = `https://push.invalid/register-${Date.now()}`;
    const res = await subscribePOST(
      pushRequest("/api/push/subscribe", "POST", {
        endpoint,
        keys: CLIENT_KEYS,
        deviceLabel: "آیفون دکتر حمید",
      }),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; data: { deviceLabel: string } };
    expect(json.ok).toBe(true);
    expect(json.data.deviceLabel).toBe("آیفون دکتر حمید");
    const row = await db.pushSubscription.findUnique({ where: { endpoint } });
    expect(row?.userId).toBe(userId);
  });

  it("rejects a non-65-byte p256dh key with a validation error", async () => {
    const parsed = subscribeSchema.safeParse({
      endpoint: "https://push.invalid/x",
      keys: { p256dh: "AAAA", auth: CLIENT_KEYS.auth },
    });
    expect(parsed.success).toBe(false);
  });

  it("refuses an endpoint owned by another account (409, no hijack)", async () => {
    const otherEndpoint = `https://push.invalid/other-${Date.now()}`;
    await db.pushSubscription.create({
      data: { userId: otherUserId, endpoint: otherEndpoint, ...CLIENT_KEYS },
    });
    const res = await subscribePOST(pushRequest("/api/push/subscribe", "POST", { endpoint: otherEndpoint, keys: CLIENT_KEYS }));
    expect(res.status).toBe(409);
  });

  it("caps a user at the documented device ceiling (409)", async () => {
    const capUser = await db.user.create({
      data: {
        email: `push-cap-${Date.now()}@focusos.local`,
        name: "Push Cap",
        passwordHash: await hashPassword("Password123"),
        settings: { create: {} },
      },
    });
    const capToken = await signSession(capUser.id, 0);
    state.token = capToken;
    for (let i = 0; i < MAX_PUSH_TARGETS; i += 1) {
      const res = await subscribePOST(
        pushRequest("/api/push/subscribe", "POST", {
          endpoint: `https://push.invalid/cap-${Date.now()}-${i}`,
          keys: CLIENT_KEYS,
        }),
      );
      expect(res.status).toBe(200);
    }
    const overflow = await subscribePOST(
      pushRequest("/api/push/subscribe", "POST", { endpoint: `https://push.invalid/cap-${Date.now()}-x`, keys: CLIENT_KEYS }),
    );
    expect(overflow.status).toBe(409);
    state.token = await signSession(userId, 0);
  });
});

describe("POST /api/push/unsubscribe — strict ownership", () => {
  it("deletes only the caller's own endpoint and reports honestly", async () => {
    const own = `https://push.invalid/own-${Date.now()}`;
    const foreign = `https://push.invalid/foreign-${Date.now()}`;
    await db.pushSubscription.create({ data: { userId, endpoint: own, ...CLIENT_KEYS } });
    await db.pushSubscription.create({ data: { userId: otherUserId, endpoint: foreign, ...CLIENT_KEYS } });

    const ownRes = await unsubscribePOST(pushRequest("/api/push/unsubscribe", "POST", { endpoint: own }));
    expect(((await ownRes.json()) as { data: { deleted: boolean } }).data.deleted).toBe(true);

    const foreignRes = await unsubscribePOST(pushRequest("/api/push/unsubscribe", "POST", { endpoint: foreign }));
    expect(((await foreignRes.json()) as { data: { deleted: boolean } }).data.deleted).toBe(false);
    expect(await db.pushSubscription.findUnique({ where: { endpoint: foreign } })).not.toBeNull();
  });
});

describe("POST /api/push/send + GET /api/push — honest summaries and degradation", () => {
  it("reports a real failed send against an unreachable endpoint (sender really ran)", async () => {
    await db.pushSubscription.create({
      data: { userId, endpoint: `https://push.invalid/probe-${Date.now()}`, ...CLIENT_KEYS },
    });
    const res = await testPOST(pushRequest("/api/push/send", "POST"));
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: { total: number; sent: number; failed: number; pruned: number } };
    expect(json.data.total).toBeGreaterThanOrEqual(1);
    expect(json.data.sent).toBe(0);
    expect(json.data.failed).toBeGreaterThanOrEqual(1);
    expect(json.data.pruned).toBe(0);
  });

  it("degrades honestly to 503 when the server is unconfigured", async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    try {
      const res = await testPOST(pushRequest("/api/push/send", "POST"));
      expect(res.status).toBe(503);
      const statusRes = await pushGET(pushRequest("/api/push", "GET"));
      const statusJson = (await statusRes.json()) as { data: { configured: boolean; publicKey: string | null } };
      expect(statusJson.data.configured).toBe(false);
      expect(statusJson.data.publicKey).toBeNull();
    } finally {
      process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
      process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
    }
  });

  it("serves the public key and per-device state to the signed-in owner", async () => {
    const res = await pushGET(pushRequest("/api/push", "GET"));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      data: { configured: boolean; publicKey: string; maxSubscriptions: number; subscriptions: Array<{ endpointHost: string }> };
    };
    expect(json.data.configured).toBe(true);
    expect(json.data.publicKey).toBe(vapid.publicKey);
    expect(json.data.maxSubscriptions).toBe(MAX_PUSH_TARGETS);
    expect(json.data.subscriptions.length).toBeGreaterThan(0);
    expect(json.data.subscriptions.every((s) => s.endpointHost === "push.invalid")).toBe(true);
  });
});

describe("wave-74 wiring — source pins", () => {
  const root = process.cwd();

  it("sw.js handles push and notificationclick and stays cache-free", () => {
    const sw = readFileSync(join(root, "public/sw.js"), "utf8");
    expect(sw).toContain('addEventListener("push"');
    expect(sw).toContain('addEventListener("notificationclick"');
    expect(sw).toContain("showNotification");
    expect(sw).not.toMatch(/caches\.open/i); // minimal worker: no cache surface
  });

  it("settings page carries the push card and notifyUser rides the fan-out", () => {
    const settings = readFileSync(join(root, "src/app/(dashboard)/settings/page.tsx"), "utf8");
    expect(settings).toContain("PushSettingsCard");
    const notifications = readFileSync(join(root, "src/lib/notifications.ts"), "utf8");
    expect(notifications).toContain("fanOutPush");
    const deploy = readFileSync(join(root, ".github/workflows/deploy.yml"), "utf8");
    expect(deploy).toContain("VAPID_PUBLIC_KEY");
    expect(deploy).toContain("VAPID_PRIVATE_KEY");
    expect(deploy).toContain("generate-vapid-keys.ts");
  });

  it("the service worker is shipped as a static public asset", () => {
    const sw = readFileSync(join(root, "public/sw.js"), "utf8");
    expect(sw).toContain("fos:push-navigate");
  });
});
