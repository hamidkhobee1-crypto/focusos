import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Wave #75 — template & responsive integrity lock (owner: «باید تمام بخش
 * ریسپانسیو و قالب مناسب باشد»). Two defect classes found by the LIVE
 * responsive audit (scripts/responsive-audit.mjs, 69 checks × phone/tablet/
 * desktop + an extra 320px pass, all zero-overflow) are locked here so they
 * cannot silently return:
 *
 * 1. Mixed-direction glue: Latin words with Persian suffixes attached
 *    («Milestoneهای باز») render CORRUPTED in RTL paragraphs — the bidi
 *    algorithm reorders the run and the page shows «بازMilestoneهای».
 *    The Persian term «نقطهٔ عطف / نقاط عطف» is the app's own term (used in
 *    the same pages' progress grids) — every user-visible glued form must
 *    stay Persian.
 * 2. Untranslated native controls: a raw `<input type="file">` paints the
 *    browser-default English caption («No file chosen / Choose File») inside
 *    the Persian UI. The settings backup picker must keep the Persian shell
 *    (hidden input + Persian label + filename state).
 *
 * Also pinned: the audit tooling itself must exist and must probe every
 * dashboard route — the honest guarantee «no horizontal overflow» is only
 * as real as the probe that measures it.
 */

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

/** User-visible Latin-with-Persian-suffix glue, e.g. «Milestoneهای». */
const GLUE_RE = /[A-Za-z]+(?:های|ها[« »،.؟)]|ی ثبت|ی باز|ی جدید|ی الزامی|ی اختیاری)/;

const UI_SOURCES = [
  "src/app/(dashboard)/reports/sections/reports-section.tsx",
  "src/app/(dashboard)/dashboard/page.tsx",
  "src/app/(dashboard)/projects/[id]/page.tsx",
  "src/components/projects/project-actions.tsx",
  "src/components/tasks/task-form-dialog.tsx",
  "src/modules/reports/summary.ts",
  "src/modules/execution/daily-suggest.ts",
  "src/app/(dashboard)/help/page.tsx",
];

describe("wave #75 — mixed-direction integrity (RTL template)", () => {
  for (const file of UI_SOURCES) {
    it(`no glued Latin+Persian suffixes remain in ${file}`, () => {
      const src = read(file);
      // Strip code identifiers/props so only string literals and text are scanned.
      const withoutCode = src
        .replace(/milestone[A-Za-z]*/g, "")
        .replace(/MilestoneForm|projectMilestones|openMilestones/g, "");
      expect(withoutCode).not.toMatch(GLUE_RE);
    });
  }

  it("reports page uses the Persian milestone term in the three fixed spots", () => {
    const src = read("src/app/(dashboard)/reports/sections/reports-section.tsx");
    expect(src).toContain("نقاط عطف باز");
    expect(src).toContain("نقطهٔ عطف باز وجود ندارد.");
    expect(src).toContain("نقطهٔ عطف: ${m.title}");
  });

  it("project detail uses the Persian term for tab, actions and empty state", () => {
    const src = read("src/app/(dashboard)/projects/[id]/page.tsx");
    expect(src).toContain('نقاط عطف ({formatFa(milestones.length)})');
    expect(src).toContain("نقطهٔ عطف جدید");
    expect(src).toContain("نقطهٔ عطفی ثبت نشده");
    expect(src).toContain("نقطهٔ عطف باز باقی مانده است.");
  });

  it("engine warnings and daily-suggest reasons speak Persian", () => {
    expect(read("src/modules/reports/summary.ts")).toContain(
      "نقطهٔ عطف از موعد گذشته است"
    );
    expect(read("src/modules/execution/daily-suggest.ts")).toContain(
      "نقطهٔ عطف موعدش گذشته است"
    );
  });
});

describe("wave #75 — Persian file picker (settings backup restore)", () => {
  const src = read("src/app/(dashboard)/settings/sections/settings-main.tsx");

  it("restore input is visually hidden (no browser-default English caption)", () => {
    expect(src).toContain('id="backup-restore-file"');
    expect(src).toMatch(/id="backup-restore-file"[\s\S]{0,400}className="sr-only"/);
    // The raw visible Input[type=file] shell is gone from the restore block.
    expect(src).not.toMatch(/<Input\s+id="backup-restore-file"/);
  });

  it("Persian label + filename state are present", () => {
    expect(src).toContain("انتخاب فایل JSON");
    expect(src).toContain("فایلی انتخاب نشده است");
    expect(src).toContain("restoreFileName");
  });
});

describe("wave #75 — the responsive audit tool exists and covers the app", () => {
  const audit = read("scripts/responsive-audit.mjs");

  it("audit script probes all three device widths (env-overridable)", () => {
    expect(audit).toContain('process.env.AUDIT_WIDTHS ?? "[375, 768, 1280]"');
    expect(audit).toContain("AUDIT_WIDTHS");
  });

  it("audit measures horizontal overflow with the real scrollWidth rule", () => {
    expect(audit).toContain("scrollWidth");
    expect(audit).toContain("offenders");
  });

  it("every dashboard route from nav-groups is audited (wave #90: 11 + the direction surface = 12)", () => {
    const nav = read("src/components/shared/nav-groups.ts");
    const hrefs = [...nav.matchAll(/href: "([^"]+)"/g)]
      .map((m) => m[1])
      .filter((h) => h.startsWith("/") && !h.startsWith("/api"));
    const unique = [...new Set(hrefs)];
    // Wave #86 — «ترکیب و ادغام منوها»: the sidebar consolidated from 21
    // entries to 13 (4 groups). Wave #90 — «ادغام ایده تا اجرا»: the
    // execution group calms to 4 items (11 total) because /experiments and
    // /focus became tabs of /ideas and /tasks; the audit still covers every
    // nav href (plus each tab variant, pinned inside the audit script).
    expect(unique.length).toBeGreaterThanOrEqual(12);
    expect(unique.length).toBeLessThanOrEqual(12);
    for (const href of unique) {
      expect(audit).toContain(`"${href}"`);
    }
  });
});
