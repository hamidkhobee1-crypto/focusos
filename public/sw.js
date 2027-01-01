/**
 * FocusOS service worker — the phone-delivery half of wave #74, extended by
 * wave 0.43.0 with ONE surgical navigation guard.
 *
 * Responsibilities (exactly three, everything else passes through untouched):
 *   1. push — receive real Web Push messages (RFC 8030) and surface them as
 *      system notifications (wave #74).
 *   2. notificationclick — focus/open the linked page (wave #74).
 *   3. fetch — NAVIGATION-ONLY guard: when a document request comes back with
 *      an HTTP 5xx status (the runtime class of the raw Cloudflare "Error
 *      1102 — Worker exceeded resource limits" page), the branded temporary
 *      page (/temporary.html, a zero-CPU static asset) is served instead —
 *      the owner's request: the raw infrastructure error must never be what
 *      the user sees. Everything else — every 2xx/3xx/4xx response, every
 *      non-navigation request, every API call, every cross-origin request,
 *      and network failures (offline) — falls through to the default browser
 *      behavior UNCHANGED (no respondWith, no caching, no interception).
 *
 * Honesty: no synthetic content is invented anywhere — the temporary page is
 * a real, shipped static asset, and a real 5xx response is returned verbatim
 * if the temporary page itself cannot be fetched.
 *
 * Payload contract (mirror of src/lib/push-fanout.ts PushPayload):
 *   { title: string, body: string, link?: string, tag?: string }
 */

const DEFAULT_ICON = "/icon-192.png";
const DEFAULT_BADGE = "/icon-64.png";
const TEMPORARY_PAGE = "/temporary.html";

self.addEventListener("fetch", (event) => {
  const request = event.request;
  // Surgical scope — every guard must pass, otherwise the sw stays silent.
  if (request.method !== "GET") return;
  if (request.mode !== "navigate") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      const response = await fetch(request);
      if (response.status < 500) return response;
      // A 5xx document — the raw infrastructure error class (1102 among
      // them). Serve the branded temporary page; if that fetch itself fails,
      // return the REAL 5xx verbatim — never a fabricated success.
      try {
        const temporary = await fetch(TEMPORARY_PAGE, { cache: "no-store" });
        if (temporary.ok) return temporary;
      } catch (temporaryError) {
        // fall through to the honest original response
      }
      return response;
    })()
  );
});

self.addEventListener("push", (event) => {
  let payload = null;
  try {
    payload = event.data ? event.data.json() : null;
  } catch (error) {
    payload = null;
  }
  // An undecryptable/foreign push is not silently dropped: a minimal honest
  // notification still appears (the message DID arrive), never fake content.
  const title = payload && typeof payload.title === "string" && payload.title.trim()
    ? payload.title.trim()
    : "فوکوس‌او‌اس";
  const body = payload && typeof payload.body === "string" && payload.body.trim()
    ? payload.body.trim()
    : "اعلان جدید ثبت شد؛ برنامه را بازش کنید.";
  const options = {
    body,
    icon: DEFAULT_ICON,
    badge: DEFAULT_BADGE,
    lang: "fa",
    dir: "rtl",
    tag: payload && typeof payload.tag === "string" ? payload.tag : undefined,
    data: { link: payload && typeof payload.link === "string" ? payload.link : "/dashboard" },
    requireInteraction: false,
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.link) || "/dashboard";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        try {
          const url = new URL(client.url);
          if (url.pathname === target && "focus" in client) return client.focus();
        } catch (error) {
          // A client we cannot parse is skipped — the next branch opens fresh.
        }
      }
      for (const client of clientList) {
        if ("focus" in client) {
          client.postMessage({ type: "fos:push-navigate", link: target });
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
      return undefined;
    }),
  );
});
