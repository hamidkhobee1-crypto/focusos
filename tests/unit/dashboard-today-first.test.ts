import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Wave 0.42.0 — «کار امروز» first on the dashboard (master-upgrade P2-W13,
 * owner request, 2027-01-02):
 * «با روی داشبورد صفحه ای اصلی را هم طوری بسازی که کاربر با ورد به ان بداند
 * کار امروز چیه و چکار باید بکنند - این را حرفه ای انجام بده به جای انقدر
 * اضافه کردن قسمت ها» + the same message's sidebar ask is pinned by
 * sidebar-neutral.test.ts (typography/tiles/hairlines).
 *
 * The owner's complaint: the dashboard opened with a MARKETING hero and an
 * idea form, so a user could not tell what TODAY's work is without scrolling
 * past half the page (the top-actions card sat in the 6th grid section).
 * The professional fix was CONSOLIDATION — no new sections:
 *
 *  1. The hero becomes the «کار امروز» command strip: real Jalali date
 *     (set after mount — a static date would be a hydration guess), plan
 *     progress from the plan items themselves, the NEXT undone action with
 *     its reasons/approach/resources, and one honest primary CTA.
 *  2. The old deep grid cards («سه اقدام مهم امروز»، «پیشنهاد اقدام بعدی»)
 *     are FOLDED into the hero — their JSX is GONE, not duplicated. The
 *     grid leads with the primary project.
 *  3. Every state is honest: with a plan → progress + next action; a fully
 *     done day says «همهٔ اقدام‌های امروز انجام شده»; an empty day says so
 *     and offers the real generate action (plus the decision-#64 study
 *     actions); without a primary project the CTA goes to /projects — a
 *     plan is never generated from nothing and a focus start is never faked.
 *
 * The wave-#60 template pins (golden-dashboard.test.ts) were revised in the
 * same commit — documented there, never silenced.
 */

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("wave 0.42.0 — the dashboard answers «کار امروز» on entry", () => {
  const page = read("src/app/(dashboard)/dashboard/page.tsx");

  it("the first rendered section is the today strip (before the assistant)", () => {
    const hero = page.indexOf('className="focusos-hero');
    // The today title INSIDE the hero JSX (the doc comment mentions «کار
    // امروز» earlier — pin the rendered heading, not the comment).
    const today = page.indexOf("کار امروز", hero);
    const assistant = page.indexOf('id="idea-assistant"');
    expect(hero).toBeGreaterThan(-1);
    expect(today).toBeGreaterThan(hero);
    expect(assistant).toBeGreaterThan(hero);
    expect(today).toBeLessThan(assistant);
  });

  it("the date is the real Jalali date, rendered only after mount", () => {
    // A server-rendered static date would disagree with the client about
    // «today» — the label stays null until the effect runs.
    expect(page).toContain('new Intl.DateTimeFormat("fa-IR"');
    expect(page).toContain('useState<string | null>(null)');
    expect(page).toContain("weekday: \"long\"");
    expect(page).not.toContain("suppressHydrationWarning");
  });

  it("progress and next action derive from the plan items themselves", () => {
    expect(page).toContain("const planDone = plan ? plan.items.filter((it) => it.done).length : 0;");
    expect(page).toContain("const planTotal = plan?.items.length ?? 0;");
    expect(page).toContain("const nextAction = topItems[0] ?? null;");
    expect(page).toContain("const restActions = topItems.slice(1);");
  });

  it("the next action keeps the full checklist contract (checkbox + duration + resources)", () => {
    const hero = page.slice(page.indexOf("Wave 0.42.0 §1"), page.indexOf("Wave #60 §2"));
    expect(hero).toContain("اقدام بعدی");
    expect(hero).toContain("togglePlanItem(nextAction.id, v === true)");
    expect(hero).toContain("formatMinutes(nextAction.plannedMinutes)");
    expect(hero).toContain("reasons={nextAction.reasons}");
    expect(hero).toContain("approach={nextAction.approach}");
    expect(hero).toContain("resources={nextAction.resources}");
  });

  it("the duplicated grid cards are gone — folded, not copied", () => {
    expect(page).not.toContain('text-base">سه اقدام مهم امروز</CardTitle>');
    expect(page).not.toContain('text-base">پیشنهاد اقدام بعدی</CardTitle>');
    // The suggestion logic itself stays (drives the hero CTA).
    expect(page).toContain("const suggestion = (() => {");
  });

  it("every day-state is honest: empty, fully-done, or actionable", () => {
    expect(page).toContain("برنامه‌ای برای امروز ساخته نشده — با یک کلیک پیشنهاد امروز را بساز.");
    expect(page).toContain("همهٔ اقدام‌های امروز انجام شده — عالی!");
    expect(page).toContain("تولید پیشنهاد امروز");
    // Without a primary project there is nothing to generate — go to projects.
    expect(page).toContain("hasPlanItems || !hasPrimary");
  });

  it("the hero keeps the template look and responsive ladder (wave #60 DNA)", () => {
    expect(page).toContain("focusos-hero relative overflow-hidden rounded-2xl p-5 sm:p-7 lg:p-8");
    expect(page).toContain("sm:text-2xl sm:leading-10 lg:text-3xl");
    expect(page).toContain('href="#idea-assistant"');
  });
});
