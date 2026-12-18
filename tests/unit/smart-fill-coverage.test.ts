import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FORM_SUGGEST_KINDS } from "@/lib/ai/form-suggest";

/**
 * Wave 72 — UI-coverage lock for the user's contract: «این دکمه در تمام
 * بخش‌ها باید باشد». The SmartFillButton («دریافت هوشمند») must appear inside
 * EVERY creation form of the execution system. Mirroring the voice-coverage
 * lock, this test scans the real page sources: a future form that ships
 * without the button fails the build here instead of regressing silently.
 *
 * The inventory below is exhaustive over the app's creation surfaces:
 *  - task-form-dialog            (tasks page + project page)
 *  - risks / evidence / decisions / experiments / weekly-review
 *  - opportunities (ثبت فرصت جدید)
 *  - project actions: توقف پروژه (pause) و پایان ساخت پروژه (complete,
 *    both the header dialog and the post-launch tab dialog)
 *  - project detail: افزودن هدف (goal), فاز جدید (phase), Milestone,
 *    تحویل‌دادنی (deliverable)
 *  - finance: ثبت تراکنش مالی (finance-note — amount excluded by contract)
 *  - ideas page carries its own «دریافت هوشمند» intake autofill (pinned here)
 *  - planner has its own first-class «تولید برنامهٔ امروز» generator (pinned)
 * Every literal kind string used in the UI must be a declared FORM_SUGGEST_KINDS
 * member — an unknown kind would 400 server-side.
 */

const SRC = path.resolve(__dirname, "../../src");

function read(rel: string): string {
  return readFileSync(path.join(SRC, rel), "utf8");
}

/** Every (file, kind) pair that MUST render a SmartFillButton. */
const REQUIRED_SMART_FILL: Array<[string, string]> = [
  ["components/tasks/task-form-dialog.tsx", "task"],
  ["app/(dashboard)/risks/sections/risks-section.tsx", "risk"],
  ["app/(dashboard)/risks/sections/evidence-section.tsx", "evidence"],
  ["app/(dashboard)/risks/sections/decisions-section.tsx", "decision"],
  // Wave #90 — /experiments merged into /ideas (experiments-section).
  ["app/(dashboard)/ideas/sections/experiments-section.tsx", "experiment"],
  ["app/(dashboard)/reports/sections/weekly-section.tsx", "weekly-review"],
  ["app/(dashboard)/finance/sections/opportunities-section.tsx", "opportunity"],
  ["app/(dashboard)/projects/page.tsx", "exit-strategy"],
  ["app/(dashboard)/projects/[id]/page.tsx", "exit-strategy"],
  ["components/projects/project-actions.tsx", "pause-reason"],
  ["components/projects/project-actions.tsx", "complete-reason"],
  ["app/(dashboard)/projects/[id]/page.tsx", "complete-reason"],
  ["app/(dashboard)/projects/[id]/page.tsx", "goal"],
  ["app/(dashboard)/projects/[id]/page.tsx", "phase"],
  ["app/(dashboard)/projects/[id]/page.tsx", "milestone"],
  ["app/(dashboard)/projects/[id]/page.tsx", "deliverable"],
  ["app/(dashboard)/finance/sections/finance-section.tsx", "finance-note"],
  // Wave #78 — «در بخش تمرکز کلید هوشمند پر کردن هم داشته باشد»: the focus
  // section's own creation surface (the active session's end-form).
  // Wave #90 — /focus merged into /tasks (focus-section).
  ["app/(dashboard)/tasks/sections/focus-section.tsx", "focus-session"],
  // Wave #84 — «دکمه دریافت هوشمند را در تمام قسمت ها باید اعمال کنید»: the
  // create-project dialog was the LAST uncovered creation surface.
  ["app/(dashboard)/projects/page.tsx", "project"],
];

describe("smart-fill UI coverage — «این دکمه در تمام بخش‌ها باید باشد» (wave 72)", () => {
  it("every creation form renders the SmartFillButton with its declared kind", () => {
    for (const [file, kind] of REQUIRED_SMART_FILL) {
      const src = read(file);
      expect(src).toContain("SmartFillButton");
      expect(src).toContain(`kind="${kind}"`);
    }
  });

  it("the ideas page keeps its own «دریافت هوشمند» intake autofill", () => {
    const src = read("app/(dashboard)/ideas/sections/ideas-section.tsx");
    expect(src).toContain("دریافت هوشمند");
    expect(src).toContain("/api/ideas/autofill");
  });

  it("the planner keeps its first-class today-plan generator", () => {
    const src = readFileSync(path.join(SRC, "app/api/planner/generate/route.ts"), "utf8");
    expect(src).toContain("withApi");
  });

  it("every literal UI kind is a declared FORM_SUGGEST_KINDS member (no silent 400s)", () => {
    for (const [file, kind] of REQUIRED_SMART_FILL) {
      expect(FORM_SUGGEST_KINDS).toContain(kind);
    }
    expect(FORM_SUGGEST_KINDS).toHaveLength(17);
  });

  it("the finance draft never touches amount/date/status in the wiring itself", () => {
    const src = read("app/(dashboard)/finance/sections/finance-section.tsx");
    const start = src.indexOf('kind="finance-note"');
    expect(start).toBeGreaterThan(-1);
    const apply = src.slice(start, src.indexOf("className=\"w-full\"", start));
    expect(apply).not.toContain("amount");
    expect(apply).not.toContain("occurredAt");
    expect(apply).not.toContain("status:");
  });
});
