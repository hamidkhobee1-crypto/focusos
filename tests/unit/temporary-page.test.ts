/**
 * Unit — the temporary page contract (wave 0.43.0, source-pin style).
 *
 * The owner's request: the raw Cloudflare "Error 1102 — Worker exceeded
 * resource limits" page must never be what a user sees. The fix has two
 * halves that must never drift apart:
 *   1. /temporary.html — a zero-CPU static asset (served by the ASSETS
 *      binding without waking the Next server), branded, RTL, Persian,
 *      self-contained, and deliberately WITHOUT the raw error code anywhere.
 *   2. public/sw.js — a NAVIGATION-ONLY fetch guard: a 5xx document response
 *      is replaced by the temporary page; everything else passes through
 *      untouched (no caching, no API interception, no offline change), and a
 *      real 5xx is returned verbatim if the temporary page itself cannot be
 *      fetched — never a fabricated success.
 */
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("the branded temporary page (public/temporary.html)", () => {
  const page = read("public/temporary.html");

  it("is a real, small, self-contained static asset", () => {
    const bytes = statSync(path.join(ROOT, "public/temporary.html")).size;
    expect(bytes).toBeGreaterThan(500);
    // Zero-CPU asset: stays far below any meaningful payload budget.
    expect(bytes).toBeLessThan(8192);
    // No external resource — the page must render even when everything else
    // is struggling.
    expect(page).not.toContain("http://");
    expect(page).not.toContain("https://");
    expect(page).not.toMatch(/src\s*=\s*"\/(?!temporary)/);
    expect(page).not.toMatch(/href\s*=\s*"\/(?!temporary)/);
  });

  it("is Persian, RTL, and speaks the calm branded wording — no raw error codes", () => {
    expect(page).toContain('lang="fa"');
    expect(page).toContain('dir="rtl"');
    expect(page).toContain("سرویس موقتاً در دسترس نیست");
    expect(page).toContain("تلاش دوباره");
    expect(page).toContain("تلاش خودکار");
    // The owner asked for the infrastructure error to NEVER be shown.
    expect(page).not.toContain("1102");
    expect(page).not.toContain("Cloudflare");
  });

  it("carries a real retry: a manual button and an honest auto-retry countdown", () => {
    expect(page).toContain('id="retry"');
    expect(page).toContain('id="cd"');
    expect(page).toContain("location.replace");
  });
});

describe("the service worker navigation guard (public/sw.js)", () => {
  const sw = read("public/sw.js");

  it("guards ONLY document navigations — method, mode, and origin gates first", () => {
    expect(sw).toContain('addEventListener("fetch"');
    expect(sw).toContain('if (request.method !== "GET") return;');
    expect(sw).toContain('if (request.mode !== "navigate") return;');
    expect(sw).toContain("url.origin !== self.location.origin");
  });

  it("replaces 5xx documents with the temporary page — nothing below 500 is touched", () => {
    expect(sw).toContain("if (response.status < 500) return response;");
    expect(sw).toContain('"/temporary.html"');
    expect(sw).toContain("cache: \"no-store\"");
  });

  it("never fakes success: a failed temporary fetch returns the REAL 5xx verbatim", () => {
    expect(sw).toContain("return response;");
  });

  it("keeps the phone-delivery handlers of wave #74 intact", () => {
    expect(sw).toContain('addEventListener("push"');
    expect(sw).toContain('addEventListener("notificationclick"');
    expect(sw).toContain("showNotification");
  });
});

describe("the client fetch wrapper (src/components/shared/api-client.ts)", () => {
  const client = read("src/components/shared/api-client.ts");

  it("maps the 5xx class to the honest SERVICE_TEMPORARY code — not a generic UNKNOWN", () => {
    expect(client).toContain("res.status >= 500");
    expect(client).toContain('"SERVICE_TEMPORARY"');
    expect(client).toContain("سرویس موقتاً در دسترس نیست");
  });
});

describe("the guard reaches EVERY browser (wave 0.43.1 registration)", () => {
  it("the app shell registers the same idempotent sw on mount — not only the push card", () => {
    const shell = read("src/components/shared/app-shell.tsx");
    expect(shell).toContain("ensureServiceWorker().catch(() => {});");
    expect(shell).toContain("Wave 0.43.1");
  });

  it("the shared registration stays the single source — /sw.js with root scope", () => {
    const pushClient = read("src/lib/push-client.ts");
    expect(pushClient).toContain('navigator.serviceWorker.register("/sw.js", { scope: "/" })');
    expect(pushClient).toContain("idempotent, safe to call repeatedly");
  });
});
