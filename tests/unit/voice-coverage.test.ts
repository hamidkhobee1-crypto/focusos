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
 * Form-level contract (decision #16, hardened by #18): every create/edit
 * dialog across the app carries a compact in-place voice guide that narrates
 * its real fields. #18 makes the list self-discovering: the scan walks every
 * .tsx under src/ for input-capable dialog surfaces (`<DialogContent` /
 * `<SheetContent`) and requires each discovered file to be pinned to its
 * exact form clip (with minimum occurrence, so multi-dialog files cannot
 * silently lose one) or to live in the explicit, self-guarding
 * DIALOG_EXCLUSIONS map (primitives and non-form surfaces). A brand-new
 * dialog without a clip, a renamed or dropped clip, and a stale pin all
 * fail the build. AlertDialog surfaces are not scanned by design: the
 * pattern carries no inputs, only cancel/confirm actions — one-click
 * destructive confirms are deliberately out of scope (decision #16), and
 * confirm-dialog is kept in the exclusion map so it cannot silently grow a
 * voice button without being reclassified.
 */
const FORM_DIALOG_COVERAGE: Record<string, { clip: string; min: number }> = {
  "src/app/(dashboard)/ideas/page.tsx": { clip: "ideas-form", min: 1 },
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

/** Dialog/Sheet files that are not business forms, each with the reason.
 * Self-guarding like INDIRECT_COVERAGE: if one ever renders a voice guide
 * it must leave this map and be pinned to a real clip instead. */
const DIALOG_EXCLUSIONS: Record<string, string> = {
  "src/components/ui/command.tsx": "shadcn command-palette primitive — not a business form",
  "src/components/ui/sidebar.tsx": "shadcn sidebar Sheet primitive — not a business form",
  "src/components/shared/app-shell.tsx": "mobile navigation drawer — navigation chrome, not a form; every destination it links to carries its own page-level guide",
  "src/components/shared/confirm-dialog.tsx": "one-click destructive confirm, no inputs — deliberately out of scope (decision #16)",
  "src/components/shared/ai-insight-button.tsx": "AI analyst result dialog (decision #26) — no static form fields to narrate; its dynamic content is spoken at runtime through the voice announcer (decision #22), so a pre-generated MP3 would be the wrong instrument",
};

const DIALOG_SURFACE = /<DialogContent|<SheetContent/;

function listSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      listSourceFiles(full, acc);
    } else if (entry.endsWith(".tsx")) {
      acc.push(full);
    }
  }
  return acc;
}

describe("form-dialog voice guide coverage (decisions #16 + #18)", () => {
  const dialogFiles = listSourceFiles(path.join(PROJECT_ROOT, "src"))
    .map((p) => path.relative(PROJECT_ROOT, p))
    .filter((rel) => DIALOG_SURFACE.test(readFileSync(path.join(PROJECT_ROOT, rel), "utf8")));

  it("discovers the real dialog surfaces (guards against an empty scan)", () => {
    expect(dialogFiles.length).toBeGreaterThanOrEqual(16);
    expect(dialogFiles).toContain("src/app/(dashboard)/ideas/page.tsx");
    expect(dialogFiles).toContain("src/components/tasks/task-form-dialog.tsx");
    expect(dialogFiles).toContain("src/components/shared/app-shell.tsx");
  });

  it("pins every create/edit dialog file to its exact form clip", () => {
    const failures: string[] = [];
    for (const [rel, { clip, min }] of Object.entries(FORM_DIALOG_COVERAGE)) {
      const source = readFileSync(path.join(PROJECT_ROOT, rel), "utf8");
      const count = source.split(`<VoiceGuide clip="${clip}"`).length - 1;
      if (count < min) failures.push(`${rel}: expected >=${min} of <VoiceGuide clip="${clip}">, found ${count}`);
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });

  it("every discovered dialog is pinned or explicitly excluded — no silent escapes", () => {
    const pinned = new Set(Object.keys(FORM_DIALOG_COVERAGE));
    const excluded = new Set(Object.keys(DIALOG_EXCLUSIONS));
    const missing = dialogFiles.filter((rel) => !pinned.has(rel) && !excluded.has(rel));
    expect(missing, `dialog files without any voice coverage: ${missing.join(", ")}`).toEqual([]);
  });

  it("pins stay honest: every pinned file still renders a dialog surface", () => {
    const discovered = new Set(dialogFiles);
    for (const rel of Object.keys(FORM_DIALOG_COVERAGE)) {
      expect(discovered.has(rel), `${rel} is pinned but no longer renders a dialog — remove the stale pin`).toBe(true);
    }
  });

  it("exclusion map stays honest: no excluded file has gained a voice button", () => {
    for (const rel of Object.keys(DIALOG_EXCLUSIONS)) {
      const source = readFileSync(path.join(PROJECT_ROOT, rel), "utf8");
      expect(DIRECT.test(source), `${rel} now renders a voice guide — remove it from DIALOG_EXCLUSIONS and pin it`).toBe(false);
    }
  });

  it("every -form clip declared in the component list is wired at least once", () => {
    const wired = new Set(
      Object.values(FORM_DIALOG_COVERAGE).map(({ clip }) => clip),
    );
    const declared = VOICE_GUIDE_CLIPS.filter((c) => c.endsWith("-form"));
    for (const clip of declared) {
      expect(wired.has(clip), `clip "${clip}" is declared but wired nowhere`).toBe(true);
    }
  });
});
