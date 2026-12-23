/**
 * Unit — reconciliation wave 0.27.1-E: the ONE safe resolver for the `?next=`
 * login-flow parameter. The bug it closes: the login page's raw
 * `next.startsWith("/")` accepted protocol-relative ("//evil.com") and
 * backslash forms, which the browser resolves as CROSS-ORIGIN navigations —
 * an open redirect on a crafted login link. Every hostile input must get the
 * honest fallback; every genuine internal path must pass byte-for-byte.
 */
import { describe, expect, it } from "vitest";
import { safeInternalNext } from "@/lib/safe-redirect";

describe("safeInternalNext", () => {
  it("keeps genuine internal paths (including query and hash)", () => {
    expect(safeInternalNext("/dashboard")).toBe("/dashboard");
    expect(safeInternalNext("/tasks?tab=plan")).toBe("/tasks?tab=plan");
    expect(safeInternalNext("/projects/p1/milestones")).toBe("/projects/p1/milestones");
    expect(safeInternalNext("/search?q=idea&in=body#results")).toBe(
      "/search?q=idea&in=body#results"
    );
  });

  it("rejects protocol-relative and backslash cross-origin forms — the original bug", () => {
    expect(safeInternalNext("//evil.com")).toBe("/dashboard");
    expect(safeInternalNext("/\\evil.com")).toBe("/dashboard");
    expect(safeInternalNext("///evil.com")).toBe("/dashboard");
    expect(safeInternalNext("//evil.com/path?x=1")).toBe("/dashboard");
  });

  it("rejects absolute URLs and non-path shapes", () => {
    expect(safeInternalNext("https://evil.com")).toBe("/dashboard");
    expect(safeInternalNext("http://localhost:3000/dashboard")).toBe("/dashboard");
    expect(safeInternalNext("javascript:alert(1)")).toBe("/dashboard");
    expect(safeInternalNext("dashboard")).toBe("/dashboard");
    expect(safeInternalNext("")).toBe("/dashboard");
    expect(safeInternalNext("  /dashboard")).toBe("/dashboard");
  });

  it("rejects null/undefined and control-character smuggling", () => {
    expect(safeInternalNext(null)).toBe("/dashboard");
    expect(safeInternalNext(undefined)).toBe("/dashboard");
    expect(safeInternalNext(42)).toBe("/dashboard");
    expect(safeInternalNext("/dashboard\u0000evil")).toBe("/dashboard");
    expect(safeInternalNext("/dash\r\nboard")).toBe("/dashboard");
    expect(safeInternalNext("/dash\nboard")).toBe("/dashboard");
  });

  it("honors a custom fallback (and caps absurd lengths)", () => {
    expect(safeInternalNext("//evil.com", "/tasks")).toBe("/tasks");
    expect(safeInternalNext("/" + "a".repeat(4096))).toBe("/dashboard");
  });

  it("pins the login page wiring — the vulnerable startsWith check is gone", async () => {
    const fs = await import("node:fs/promises");
    const src = await fs.readFile("src/app/(auth)/login/page.tsx", "utf8");
    expect(src).toContain("safeInternalNext");
    // The old vulnerable form must NOT survive anywhere in the login page:
    expect(src).not.toMatch(/startsWith\(["']/);
  });
});
