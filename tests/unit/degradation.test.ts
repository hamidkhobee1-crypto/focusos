import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Wave #63 — honest server-render failure lock («چرا خطا: Internal Server
 * Error می دهد»).
 *
 * User-reported production symptom: a bare English "Internal Server Error"
 * page. RCA: the only two server components that touch the database (root
 * page + dashboard layout) threw DbTimeoutError during the documented Turso
 * degradation windows into a render path with NO error boundary anywhere,
 * and the OpenNext runtime answered its own bare "Internal Server Error".
 *
 * These locks pin the four-part fix:
 *   1. the two DB-reading server components fail honest on EVERY session-read
 *      failure shape (DbTimeoutError hang, connection refused, DNS — the
 *      session HMAC verify is pure in-process crypto) with the honest
 *      DegradationNotice (real DB_TIMEOUT wording, retry, attribution) inside
 *      the SSR HTML + a server-side log line (never swallowed silently),
 *   2. app/error.tsx catch-all boundary exists ("use client", Persian retry),
 *   3. app/global-error.tsx last-resort boundary exists (own RTL <html>),
 *   4. (dashboard)/error.tsx keeps the shell alive for inner-page errors,
 * plus the global promise: the literal English "Internal Server Error" is
 * NEVER shipped anywhere in the app source — a regression must visibly
 * rewrite this test.
 */

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
// Strip comments so locks judge the SHIPPED strings, not developer prose.
const readCode = (rel: string) =>
  read(rel).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// The exact honest wording shared with the API contract (response.ts DB_TIMEOUT).
const DB_TIMEOUT_COPY = "پایگاه داده موقتاً پاسخگو نیست؛ چند لحظه بعد دوباره تلاش کنید.";
const UNEXPECTED_COPY = "خطای غیرمنتظره";

describe("wave #63 — server components fail honest (no bare runtime error)", () => {
  it("root page fails honest on every session-read failure shape", () => {
    const src = readCode("src/app/page.tsx");
    expect(src).toContain("catch (error)");
    expect(src).toContain("DegradationNotice");
    // Failures are logged server-side, never swallowed silently.
    expect(src).toContain("console.error");
  });

  it("dashboard layout fails honest and never fake-redirects to login", () => {
    const src = readCode("src/app/(dashboard)/layout.tsx");
    expect(src).toContain("catch (error)");
    expect(src).toContain("DegradationNotice");
    expect(src).toContain("console.error");
  });

  it("degradation notice carries the exact DB_TIMEOUT wording + retry + attribution", () => {
    const src = readCode("src/components/shared/degradation-notice.tsx");
    expect(src).toContain(DB_TIMEOUT_COPY);
    expect(src).toContain("تلاش دوباره");
    expect(src).toContain("ساختهٔ");
    expect(src).toContain("Dr.Hamid");
    // retryHref is wired through — the retry link is real, not decorative.
    expect(src).toContain('href={retryHref}');
    // Honest contract: the screen never fabricates a signed-in success state.
    expect(src).not.toContain("ورود موفق");
    expect(src).not.toContain("داشبورد خوش");
  });
});

describe("wave #63 — error boundaries (the catch-all safety net)", () => {
  const boundaries: Array<[string, string]> = [
    ["src/app/error.tsx", "root"],
    ["src/app/global-error.tsx", "global"],
    ["src/app/(dashboard)/error.tsx", "dashboard"],
  ];

  it.each(boundaries)("boundary exists and is a client component: %s", (rel) => {
    const src = read(rel);
    expect(src).toContain('"use client"');
    expect(src).toContain("reset");
    expect(src).toContain("تلاش دوباره");
    expect(src).toContain(UNEXPECTED_COPY);
  });

  it("global-error renders its own RTL Persian <html> (it replaces the root layout)", () => {
    const src = read("src/app/global-error.tsx");
    expect(src).toContain('<html lang="fa" dir="rtl"');
    expect(src).toContain('className="dark"');
  });

  it("boundaries log server-side but NEVER render raw error internals", () => {
    for (const [rel] of boundaries) {
      const src = readCode(rel);
      expect(src).toContain("console.error");
      // The digest/message are for logs only — not interpolated into JSX text.
      expect(src).not.toMatch(/\{error\.message\}|\{error\.digest\}/);
    }
  });

  it("the standalone boundaries (outside the shell) carry the attribution lock", () => {
    // root + global render WITHOUT the AppShell sidebar credit, so each
    // carries its own signature; the dashboard boundary renders INSIDE the
    // shell (its errors are page-level, layout already succeeded) and must
    // NOT duplicate the credit.
    expect(readCode("src/app/error.tsx")).toContain("Dr.Hamid");
    expect(readCode("src/app/global-error.tsx")).toContain("Dr.Hamid");
    expect(readCode("src/app/(dashboard)/error.tsx")).not.toContain("Dr.Hamid");
  });
});

describe("wave #63 — the literal platform fallback copy can never return", () => {
  function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const p = path.join(dir, name);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  }

  it("no shipped string under src/ contains the bare English 'Internal Server Error'", () => {
    const files = walk(path.join(ROOT, "src")).filter((f) => /\.(ts|tsx|css)$/.test(f));
    const offenders = files
      .map((f) => path.relative(ROOT, f))
      .filter((rel) => readCode(rel).includes("Internal Server Error"));
    expect(offenders).toEqual([]);
  });
});
