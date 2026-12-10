import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Creator attribution lock (decision #47): «Dr.Hamid» must survive on every
 * standard surface — package.json author, root layout metadata (rendered as
 * <meta name=author|creator|publisher> on every served page), the PWA
 * manifest, the persistent sidebar credit (expanded AND collapsed states),
 * the guest auth pages, the README header (Persian + English summary) and
 * the LICENSE copyright line. Removing or renaming the attribution from ANY
 * of these surfaces fails the build here — the same self-guard pattern as
 * the voice-coverage lock: silent attribution drift is impossible, and a
 * removal must be a conscious, documented change that visibly rewrites
 * this test.
 */

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("creator attribution — Dr.Hamid (decision #47)", () => {
  it("package.json declares the author", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.author).toBe("Dr.Hamid");
  });

  it("root layout metadata carries authors/creator/publisher", () => {
    const src = read("src/app/layout.tsx");
    expect(src).toContain('authors: [{ name: "Dr.Hamid" }]');
    expect(src).toContain('creator: "Dr.Hamid"');
    expect(src).toContain('publisher: "Dr.Hamid"');
  });

  it("PWA manifest carries the author", () => {
    const manifest = JSON.parse(read("public/manifest.webmanifest"));
    expect(manifest.author).toBe("Dr.Hamid");
  });

  it("dashboard sidebar shows the persistent credit in both states", () => {
    const src = read("src/components/shared/app-shell.tsx");
    // Expanded state: «ساختهٔ Dr.Hamid» (parts separated by an ltr span).
    expect(src).toContain("ساختهٔ");
    // Collapsed state: centered ltr-only name.
    expect(src).toContain("Dr.Hamid");
  });

  it("guest auth pages show the credit", () => {
    const src = read("src/app/(auth)/layout.tsx");
    expect(src).toContain("ساختهٔ");
    expect(src).toContain("Dr.Hamid");
  });

  it("README attributes the creator (Persian header + English summary)", () => {
    const src = read("README.md");
    expect(src).toContain("سازنده: Dr.Hamid");
    expect(src).toContain("© 2026 Dr.Hamid");
    expect(src).toContain("Author & owner: Dr.Hamid");
  });

  it("LICENSE carries the copyright line", () => {
    const src = read("LICENSE");
    expect(src).toContain("Copyright (c) 2026 Dr.Hamid");
    expect(src).toContain("Creator / Owner: Dr.Hamid");
  });
});
