/**
 * Unit — hardening wave: the ONE safe resolver for the `?next=` login-flow
 * parameter. The bug it closes: a raw startsWith("/") check accepted
 * protocol-relative ("//evil.com") and backslash ("/\evil.com") forms, which
 * the browser resolves as CROSS-ORIGIN navigations — an open redirect on a
 * crafted login link. The resolver must answer every hostile input with the
 * honest fallback and every genuine internal path with itself.
 */
import { describe, expect, it } from "vitest";
import { safeInternalNext } from "@/lib/safe-redirect";

describe("safeInternalNext", () => {
  it("keeps genuine internal paths", () => {
    expect(safeInternalNext("/dashboard")).toBe("/dashboard");
    expect(safeInternalNext("/tasks?tab=plan")).toBe("/tasks?tab=plan");
    expect(safeInternalNext("/projects/p1/milestones")).toBe("/projects/p1/milestones");
  });

  it("rejects protocol-relative and backslash cross-origin forms", () => {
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
    expect(safeInternalNext("/dashboard\u0000evil")).toBe("/dashboard");
    expect(safeInternalNext("/dash\r\nboard")).toBe("/dashboard");
  });

  it("honors a custom fallback (and caps absurd lengths)", () => {
    expect(safeInternalNext("//evil.com", "/tasks")).toBe("/tasks");
    expect(safeInternalNext("/" + "a".repeat(4096))).toBe("/dashboard");
  });
});
