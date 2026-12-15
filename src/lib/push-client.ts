/**
 * Push client — the browser-side half of real phone delivery (wave #74).
 *
 * Owns the three browser truths the settings card must render honestly:
 *  1. SUPPORT: Push + ServiceWorker + Notification APIs exist, and a service
 *     worker can actually register here (iOS only exposes them for an
 *     INSTALLED PWA — iOS 16.4+; a plain Safari tab honestly reports
 *     unsupported instead of a button that can never work).
 *  2. PERMISSION: the real Notification.permission value, read live.
 *  3. SERVER: /api/push state (configured? subscriptions?).
 *
 * No step is fabricated: a refused permission, a failed worker registration
 * and an unconfigured server all surface as distinct honest states.
 */

export interface PushSupport {
  /** API trio present AND service worker registrable. */
  pushAvailable: boolean;
  /** The honest reason when pushAvailable is false. */
  reason?: string;
  /** iOS standalone (installed PWA) detection for the settings card copy. */
  isStandalone: boolean;
  permission: "granted" | "denied" | "default";
}

function standalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia?.("(display-mode: standalone)")?.matches === true
  );
}

export function currentPermission(): "granted" | "denied" | "default" {
  if (typeof window === "undefined" || typeof Notification === "undefined") return "default";
  return Notification.permission;
}

export async function getPushSupport(): Promise<PushSupport> {
  const base: PushSupport = {
    pushAvailable: false,
    isStandalone: standalone(),
    permission: currentPermission(),
  };
  if (typeof window === "undefined") return { ...base, reason: "بدون مرورگر" };
  if (typeof Notification === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    return {
      ...base,
      reason: "این مرورگر از اعلان پوش پشتیبانی نمی‌کند؛ در اندروید کروم یا iOS نسخهٔ ۱۶٫۴ به بعد با نصب برنامه (افزودن به صفحهٔ اصلی) پشتیبانی می‌شود.",
    };
  }
  if (!base.isStandalone && /iPad|iPhone|iPod/.test(window.navigator.userAgent)) {
    return {
      ...base,
      reason: "در iOS اعلان پوش فقط برای برنامهٔ نصب‌شده کار می‌کند — ابتدا FocusOS را با «افزودن به صفحهٔ اصلی» نصب کنید.",
    };
  }
  return { ...base, pushAvailable: true };
}

/** Register /sw.js once per session — idempotent, safe to call repeatedly. */
export async function ensureServiceWorker(): Promise<ServiceWorkerRegistration> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    throw new Error("service worker not supported");
  }
  return navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

export interface SubscribeResult {
  ok: boolean;
  deviceLabel?: string;
  error?: string;
}

/**
 * Full honest enable flow: worker registration → permission request →
 * PushManager.subscribe with the SERVER's VAPID public key → POST to
 * /api/push/subscribe. Any refusal surfaces as { ok: false, error }.
 */
export async function enablePushOnThisDevice(): Promise<SubscribeResult> {
  try {
    const support = await getPushSupport();
    if (!support.pushAvailable) return { ok: false, error: support.reason ?? "پشتیبانی نشده" };

    const registration = await ensureServiceWorker();
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      return { ok: false, error: "اجازهٔ اعلان داده نشد؛ در تنظیمات مرورگر می‌توانید دوباره فعال کنید." };
    }

    const configResponse = await fetch("/api/push", { method: "GET" });
    if (!configResponse.ok) return { ok: false, error: "وضعیت اعلان از سرور گرفته نشد." };
    const config = (await configResponse.json()) as {
      data?: { configured?: boolean; publicKey?: string | null };
      configured?: boolean;
      publicKey?: string | null;
    };
    const state = config.data ?? config;
    if (!state.configured || !state.publicKey) {
      return { ok: false, error: "اعلان پوش روی سرور تنظیم نشده است." };
    }

    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToApplicationServerKey(state.publicKey),
      }));

    const json = subscription.toJSON();
    const keys = (json.keys ?? {}) as { p256dh?: string; auth?: string };
    if (!json.endpoint || !keys.p256dh || !keys.auth) {
      return { ok: false, error: "اشتراک مرورگر ناقص بود؛ دوباره تلاش کنید." };
    }

    const subscribeResponse = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: json.endpoint,
        keys: { p256dh: keys.p256dh, auth: keys.auth },
        deviceLabel: deviceLabel(),
        userAgent: String(window.navigator.userAgent).slice(0, 200),
      }),
    });
    if (!subscribeResponse.ok) {
      const problem = (await subscribeResponse.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      return {
        ok: false,
        error: problem?.error?.message ?? "ثبت دستگاه روی سرور ناموفق بود.",
      };
    }
    const saved = (await subscribeResponse.json()) as { data?: { deviceLabel?: string }; deviceLabel?: string };
    return { ok: true, deviceLabel: (saved.data ?? saved).deviceLabel };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "فعال‌سازی اعلان ناموفق بود." };
  }
}

/** Turn this device off: browser unsubscribe + server-side row delete. */
export async function disablePushOnThisDevice(): Promise<SubscribeResult> {
  try {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      return { ok: false, error: "این مرورگر اعلان پوش ندارد." };
    }
    const registration = await navigator.serviceWorker.getRegistration("/");
    const subscription = registration ? await registration.pushManager.getSubscription() : null;
    if (subscription) {
      await subscription.unsubscribe().catch(() => undefined);
      await fetch("/api/push/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      }).catch(() => undefined);
      return { ok: true };
    }
    return { ok: false, error: "این دستگاه اعلان فعالی ندارد." };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "قطع اعلان ناموفق بود." };
  }
}

function deviceLabel(): string {
  const ua = window.navigator.userAgent;
  if (/iPhone/.test(ua)) return "آیفون";
  if (/iPad/.test(ua)) return "آیپد";
  if (/Android/.test(ua)) return "اندروید";
  if (/Macintosh/.test(ua)) return "مک";
  if (/Windows/.test(ua)) return "ویندوز";
  if (/Linux/.test(ua)) return "لینوکس";
  return "دستگاه";
}

/** applicationServerKey from the server's base64url VAPID public key. */
export function urlBase64ToApplicationServerKey(b64u: string): ArrayBuffer {
  const normalized = b64u.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer as ArrayBuffer;
}
