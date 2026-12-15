/**
 * FocusOS service worker — the phone-delivery half of wave #74.
 *
 * Deliberately MINIMAL: this worker does NOT touch caching or network — the
 * app's serving strategy stays exactly as it was. It exists to receive real
 * Web Push messages (RFC 8030) and surface them as system notifications, so
 * a notification reaches the phone even when every FocusOS tab is closed.
 *
 * Payload contract (mirror of src/lib/push-fanout.ts PushPayload):
 *   { title: string, body: string, link?: string, tag?: string }
 *
 * Honesty: no synthetic "notification" is invented anywhere — a notification
 * is shown only when a real push event arrives.
 */

const DEFAULT_ICON = "/icon-192.png";
const DEFAULT_BADGE = "/icon-64.png";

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
