import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { VOICE_GUIDE_CLIPS } from "@/lib/voice-guide-clips";

/**
 * UI-coverage lock for the foundational contract «در تمام بخش‌ها بلا استثنا
 * راهنمای صوتی باشد». The existing voice-guides.test.ts pins the clip list to
 * the shipped MP3s and the help index to the clip list; THIS test pins the
 * third side of the triangle — the UI itself. A new page or form dialog that
 * ships without a voice guide must fail the build here, so the coverage can
 * never silently regress the way it was discovered to be checkable only by an
 * ad-hoc script (2026-12-07 audit).
 *
 * Detection rules (kept intentionally simple and grep-shaped, mirroring
 * scripts/audit_voice_coverage.py):
 *  - dashboard pages must pass `voiceClip=` to PageHeader or render VoiceGuide;
 *  - auth pages must render VoiceGuide directly (no app shell around them);
 *  - any non-primitive component/page that renders a Dialog/Sheet/AlertDialog
 *    AND form fields (Input/Textarea/Select/Checkbox) must render VoiceGuide;
 *  - the shadcn kit (src/components/ui/) is excluded: it only defines
 *    primitives, its Sheet is the navigation drawer, not a form dialog;
 *  - every literal `clip="..."` / voiceClip="..." used anywhere must refer to
 *    a declared clip id (the help index + MP3 pairing are locked elsewhere).
 */

const SRC = path.resolve(__dirname, "../../src");

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : full.endsWith(".tsx") ? [full] : [];
  });
}

const allTsx = walk(SRC);

describe("voice-guide UI coverage — the foundational contract (all sections, no exceptions)", () => {
  it("every dashboard page passes voiceClip to PageHeader or renders VoiceGuide", () => {
    const pages = allTsx.filter((f) => f.endsWith(`${path.sep}page.tsx`) && f.includes(`${path.sep}(dashboard)${path.sep}`));
    expect(pages.length, "dashboard page inventory unexpectedly small").toBeGreaterThanOrEqual(15);
    // Wave #86 — «ترکیب و ادغام منوها»: merged surfaces render SECTIONS;
    // a wrapper page is covered when it renders section files (each section
    // carries its own PageHeader voiceClip), and redirect stubs render no
    // surface at all — exactly scripts/audit_voice_coverage.py's rules.
    const missing = pages.filter((f) => {
      const src = readFileSync(f, "utf8");
      if (src.includes("redirect(")) return false;
      if (src.includes('from "./sections/')) return false;
      return !src.includes("voiceClip=") && !src.includes("VoiceGuide");
    });
    expect(
      missing.map((f) => path.relative(SRC, f)),
      "dashboard pages without any voice guide",
    ).toEqual([]);
  });

  it("every merged section file carries its own voice guide (wave #86)", () => {
    const sections = allTsx.filter((f) => f.includes(`${path.sep}(dashboard)${path.sep}`) && f.includes(`${path.sep}sections${path.sep}`));
    expect(sections.length, "section inventory unexpectedly small").toBeGreaterThanOrEqual(15);
    const missing = sections.filter((f) => {
      const src = readFileSync(f, "utf8");
      return !src.includes("voiceClip=") && !src.includes("VoiceGuide");
    });
    expect(
      missing.map((f) => path.relative(SRC, f)),
      "sections without any voice guide",
    ).toEqual([]);
  });

  it("every auth page renders VoiceGuide directly", () => {
    const pages = allTsx.filter((f) => f.endsWith(`${path.sep}page.tsx`) && f.includes(`${path.sep}(auth)${path.sep}`));
    expect(pages.length, "auth page inventory unexpectedly small").toBeGreaterThanOrEqual(2);
    const missing = pages.filter((f) => !readFileSync(f, "utf8").includes("VoiceGuide"));
    expect(
      missing.map((f) => path.relative(SRC, f)),
      "auth pages without a voice guide",
    ).toEqual([]);
  });

  it("every form dialog outside the shadcn kit carries a VoiceGuide in the same file", () => {
    const kit = `${SRC}${path.sep}components${path.sep}ui`;
    const dialogFiles = allTsx.filter((f) => {
      if (f.startsWith(kit)) return false;
      const src = readFileSync(f, "utf8");
      return (
        /<(Dialog|Sheet|AlertDialog)\b/.test(src) &&
        /<(Input|Textarea|Select\b|Checkbox\b)/.test(src)
      );
    });
    expect(dialogFiles.length, "form-dialog inventory unexpectedly small").toBeGreaterThanOrEqual(8);
    const missing = dialogFiles.filter((f) => !readFileSync(f, "utf8").includes("VoiceGuide"));
    expect(
      missing.map((f) => path.relative(SRC, f)),
      "form dialogs without a voice guide",
    ).toEqual([]);
  });

  it("every clip literal used in the UI refers to a declared clip id", () => {
    const declared = new Set<string>(VOICE_GUIDE_CLIPS);
    const used = new Set<string>();
    for (const f of allTsx) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/(?:clip|voiceClip)=\{?"([a-z0-9-]+)"/g)) {
        used.add(m[1]);
      }
    }
    expect(used.size, "no clip literals found anywhere — did the pattern change?").toBeGreaterThan(0);
    const unknown = [...used].filter((c) => !declared.has(c));
    expect(unknown, "UI references clips that are not declared").toEqual([]);
  });
});
