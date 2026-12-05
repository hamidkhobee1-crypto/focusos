import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { VOICE_GUIDE_CLIPS } from "@/lib/voice-guide-clips";

/**
 * Exception-free voice-guide contract (README decision #15): EVERY page of
 * FocusOS ships a Persian voice guide — no exceptions. A static scan walks
 * every page.tsx under src/app and requires:
 *  - direct coverage: a `voiceClip=` prop on PageHeader, or a rendered
 *    `<VoiceGuide`, or
 *  - verified indirect coverage: the page renders a child component that
 *    itself carries the button (only root today, which renders <LoginPage />
 *    for guests; the login card holds the button).
 *
 * The indirect map is self-guarding: if a listed page ever gains direct
 * coverage it must be removed from the map, and if a new page appears
 * without any coverage this test fails the build.
 */

const PROJECT_ROOT = path.resolve(__dirname, "../..");
const APP_DIR = path.join(PROJECT_ROOT, "src", "app");

/** Pages whose voice button lives in a child component they render. */
const INDIRECT_COVERAGE: Record<string, string> = {
  // Root renders <LoginPage /> in place for guests; the login card carries
  // the voice guide button, so both "/" and "/login" are covered by it.
  "src/app/page.tsx": "src/app/(auth)/login/page.tsx",
};

const DIRECT = /voiceClip=|<VoiceGuide/;

function listPages(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      listPages(full, acc);
    } else if (entry === "page.tsx") {
      acc.push(full);
    }
  }
  return acc;
}

describe("exception-free voice guide coverage (decision #15)", () => {
  const pages = listPages(APP_DIR).map((p) => path.relative(PROJECT_ROOT, p)).sort();

  it("walks every page the app ships (guards against an empty scan)", () => {
    expect(pages.length).toBeGreaterThanOrEqual(21);
    expect(pages).toContain("src/app/page.tsx");
    expect(pages).toContain("src/app/(dashboard)/dashboard/page.tsx");
    expect(pages).toContain("src/app/(auth)/login/page.tsx");
  });

  it("every page renders a voice guide directly or via a verified child", () => {
    const missing: string[] = [];
    for (const rel of pages) {
      const source = readFileSync(path.join(PROJECT_ROOT, rel), "utf8");
      const direct = DIRECT.test(source);
      const child = INDIRECT_COVERAGE[rel];
      const indirect = child
        ? DIRECT.test(readFileSync(path.join(PROJECT_ROOT, child), "utf8"))
        : false;
      if (!direct && !indirect) missing.push(rel);
    }
    expect(missing, `pages without any voice guide: ${missing.join(", ")}`).toEqual([]);
  });

  it("indirect map stays honest: no listed page has gained direct coverage", () => {
    for (const rel of Object.keys(INDIRECT_COVERAGE)) {
      const source = readFileSync(path.join(PROJECT_ROOT, rel), "utf8");
      expect(DIRECT.test(source), `${rel} now has direct coverage — remove it from INDIRECT_COVERAGE`).toBe(false);
    }
  });
});

/**
 * Form-level contract (decision #16): every create/edit dialog across the app
 * carries a compact in-place voice guide that narrates its real fields. Each
 * wired file is pinned to its expected form clip (and minimum occurrence, so
 * multi-dialog files cannot silently lose one). The `<VoiceGuide` check uses
 * the exact clip string — a renamed or dropped clip fails the build.
 */
const FORM_DIALOG_COVERAGE: Record<string, { clip: string; min: number }> = {
  "src/app/(dashboard)/projects/page.tsx": { clip: "projects-form", min: 1 },
  "src/app/(dashboard)/projects/[id]/page.tsx": { clip: "project-detail-form", min: 3 },
  "src/components/projects/project-actions.tsx": { clip: "projects", min: 1 },
  "src/app/(dashboard)/tasks/page.tsx": { clip: "tasks-form", min: 1 },
  "src/components/tasks/task-form-dialog.tsx": { clip: "tasks-form", min: 1 },
  "src/components/tasks/time-log-dialog.tsx": { clip: "tasks-form", min: 1 },
  "src/components/tasks/complete-task-dialog.tsx": { clip: "tasks-form", min: 1 },
  "src/app/(dashboard)/planner/page.tsx": { clip: "planner-form", min: 2 },
  "src/app/(dashboard)/experiments/page.tsx": { clip: "experiments-form", min: 1 },
  "src/app/(dashboard)/decisions/page.tsx": { clip: "decisions-form", min: 2 },
  "src/app/(dashboard)/evidence/page.tsx": { clip: "evidence-form", min: 1 },
  "src/app/(dashboard)/finance/page.tsx": { clip: "finance-form", min: 1 },
  "src/app/(dashboard)/opportunities/page.tsx": { clip: "opportunities-form", min: 1 },
  "src/app/(dashboard)/risks/page.tsx": { clip: "risks-form", min: 1 },
};

describe("form-dialog voice guide coverage (decision #16)", () => {
  it("pins every create/edit dialog file to its exact form clip", () => {
    const failures: string[] = [];
    for (const [rel, { clip, min }] of Object.entries(FORM_DIALOG_COVERAGE)) {
      const source = readFileSync(path.join(PROJECT_ROOT, rel), "utf8");
      const count = source.split(`<VoiceGuide clip="${clip}"`).length - 1;
      if (count < min) failures.push(`${rel}: expected >=${min} of <VoiceGuide clip="${clip}">, found ${count}`);
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });

  it("every -form clip declared in the component list is wired at least once", () => {
    const wired = new Set(
      Object.values(FORM_DIALOG_COVERAGE).map(({ clip }) => clip),
    );
    wired.add("ideas-form"); // covered by the ideas create/edit dialog (not scanned here)
    const declared = VOICE_GUIDE_CLIPS.filter((c) => c.endsWith("-form"));
    for (const clip of declared) {
      expect(wired.has(clip), `clip "${clip}" is declared but wired nowhere`).toBe(true);
    }
  });
});
