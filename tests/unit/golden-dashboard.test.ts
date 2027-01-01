import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Wave #60 — the «golden ecosystem» dashboard (owner request, 2026-12-14):
 * «چرا شبیه این قالب نشود — حرفه‌ای عمل کن / ریسپانسیو هم باشد».
 *
 * REVISED by wave 0.42.0 (owner request: «با روی داشبورد صفحه ای اصلی را هم
 * طوری بسازی که کاربر با ورد به ان بداند کار امروز چیه و چکار باید بکنند —
 * این را حرفه ای انجام بده به جای انقدر اضافه کردن قسمت ها»): the hero
 * becomes the «کار امروز» command strip and the deep grid cards
 * («سه اقدام مهم امروز»، «پیشنهاد اقدام بعدی») are FOLDED into it —
 * consolidation, never duplication, no new sections.
 *
 * The owner supplied a dashboard TEMPLATE (dark green + gold, hero banner,
 * smart idea assistant, quick-action cards, recent projects) and asked the
 * real dashboard to follow it professionally AND responsively. The contract
 * locked here, at source level (the project's source-contract DNA), now
 * reads:
 *
 *  1. STRUCTURE — the dashboard renders the template sections in order:
 *     today hero, smart assistant, quick-action cards, recent projects,
 *     execution grid — and the grid leads with the primary project (the
 *     duplicated today cards are gone).
 *  2. HONESTY — the assistant calls the REAL /api/ideas/intake and NEVER
 *     saves anything from the dashboard: no POST /api/ideas here, the
 *     hand-off goes to /ideas?intake=… where the locked review/confirm/save
 *     flow lives (one save path, like the intake contract demands). The
 *     today hero is equally honest: real plan counts, a real Jalali date
 *     set only after mount (never a hydration guess), an empty day says so
 *     and offers the real generate action.
 *  3. REAL DATA — quick cards describe the loaded report/plan; recent
 *     projects come from GET /api/projects with honest empty/error states.
 *  4. RESPONSIVE — the template is a desktop screenshot; the implementation
 *     must carry the responsive ladder (1 → 2 → 4 columns, sm/lg stacks).
 *  5. PALETTE — the template look ships as the EMERALD_GOLD palette
 *     («اکوسیستم زرین», dark family, own cssClass) + a token-only hero
 *     gradient utility, never hard-coded hex on the page.
 */

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("wave #60 — golden ecosystem dashboard structure", () => {
  const page = read("src/app/(dashboard)/dashboard/page.tsx");

  it("renders the template sections in the template order", () => {
    // Wave 0.42.0 — the hero is the «کار امروز» command strip and the grid
    // leads with the primary project (the duplicated today cards are gone).
    const hero = page.indexOf("کار امروز");
    const assistant = page.indexOf('id="idea-assistant"');
    const quickCards = page.indexOf("بررسی بازار و فرصت‌ها");
    const recent = page.indexOf("پروژه‌های اخیر");
    const grid = page.indexOf('<CardTitle className="text-base">پروژه اصلی</CardTitle>');
    for (const [name, idx] of [
      ["hero", hero],
      ["assistant", assistant],
      ["quick cards", quickCards],
      ["recent projects", recent],
      ["execution grid", grid],
    ] as const) {
      expect(idx, `${name} section missing`).toBeGreaterThan(-1);
    }
    expect(hero).toBeLessThan(assistant);
    expect(assistant).toBeLessThan(quickCards);
    expect(quickCards).toBeLessThan(recent);
    expect(recent).toBeLessThan(grid);
  });

  it("the hero is the today answer: real Jalali date, plan progress, next action", () => {
    // Wave 0.42.0 — the entry answer. The date is set only AFTER mount (no
    // hydration guess), progress derives from the plan items themselves, and
    // the next undone action is the primary line of the page.
    expect(page).toContain("کار امروز");
    expect(page).toContain("اقدام بعدی");
    expect(page).toContain('new Intl.DateTimeFormat("fa-IR"');
    expect(page).toContain("useState<string | null>(null)");
    expect(page).toContain("planPercent");
    expect(page).toContain("nextAction");
  });

  it("the hero keeps the template CTA anchor and aria-hidden decorative tiles", () => {
    expect(page).toContain('href="#idea-assistant"');
    // The decorative template icons are explicitly aria-hidden.
    expect(page).toMatch(/<CalendarDays[^>]*aria-hidden="true"/);
    expect(page).toMatch(/<Timer[^>]*aria-hidden="true"/);
  });

  it("every heading-bearing branch keeps exactly one h1 (PageHeader contract)", () => {
    // Skeleton + error + loaded branches all keep the PageHeader — the #54
    // heading-coverage lock stays satisfied after the redesign.
    const skeleton = page.slice(page.indexOf("function DashboardSkeleton"), page.indexOf("export default"));
    expect(skeleton).toContain("PageHeader");
    const errorBranch = page.slice(page.indexOf("if (!data)"), page.indexOf("const { report, plan, focus }"));
    expect(errorBranch).toContain("PageHeader");
    const loaded = page.slice(page.indexOf("return (\n    <div className=\"space-y-6\">"));
    expect(loaded).toContain("PageHeader");
  });
});

describe("wave 0.42.0 — the today hero is a consolidation, not a new section", () => {
  const page = read("src/app/(dashboard)/dashboard/page.tsx");

  it("the deep grid cards are FOLDED into the hero — no duplicated today card", () => {
    // The tombstone comments document where the cards used to live; the card
    // JSX itself must be gone (one instance of today's actions only).
    expect(page).not.toContain('text-base">سه اقدام مهم امروز</CardTitle>');
    expect(page).not.toContain('text-base">پیشنهاد اقدام بعدی</CardTitle>');
    expect(page).toContain("the old «سه اقدام مهم امروز» card lived here");
    expect(page).toContain("folded into the hero");
  });

  it("an empty day says so honestly and offers the real generate action", () => {
    expect(page).toContain("برنامه‌ای برای امروز ساخته نشده — با یک کلیک پیشنهاد امروز را بساز.");
    expect(page).toContain("تولید پیشنهاد امروز");
    // Decision #64 study actions survive the move (hero, not a deep card).
    expect(page).toContain("اقدام‌های مطالعه‌ای پیشنهادی امروز");
  });

  it("a fully-done day is celebrated honestly, never faked as pending", () => {
    expect(page).toContain("همهٔ اقدام‌های امروز انجام شده — عالی!");
  });

  it("one honest primary CTA — no plan is never a fake start", () => {
    // With a plan → the suggestion/focus flow; with a project but no plan →
    // generate here; with neither → the real projects page.
    expect(page).toContain("hasPlanItems || !hasPrimary");
    expect(page).toContain("{suggestion.label}");
    expect(page).toContain("ثبت ایدهٔ جدید");
  });

  it("today's actions keep their reasons/approach/resources (decision #64)", () => {
    const hero = page.slice(page.indexOf("Wave 0.42.0 §1"), page.indexOf("Wave #60 §2"));
    expect(hero).toContain("ActionResourcesBlock");
    expect(hero).toContain("Checkbox");
    expect(hero).toContain("togglePlanItem");
  });
});

describe("wave #60 — the assistant is intake-only: one save path", () => {
  const page = read("src/app/(dashboard)/dashboard/page.tsx");

  it("calls the REAL intake endpoint and shows the honest extracted preview", () => {
    expect(page).toContain('"/api/ideas/intake"');
    expect(page).toContain("تولید هوشمند ایده");
    expect(page).toContain("اطمینان مدل");
    expect(page).toContain("پیشنهاد استخراج‌شده — ذخیره‌نشده");
    expect(page).toContain("هیچ‌چیز ذخیره نشده است");
  });

  it("the dashboard NEVER saves ideas — the hand-off goes to /ideas?intake=", () => {
    // No direct idea creation from the dashboard (no POST /api/ideas).
    expect(page).not.toContain('"/api/ideas"');
    expect(page).not.toContain("method: \"POST\", body: JSON.stringify({ title");
    // The single save path stays on the ideas page via the deep-link.
    expect(page).toContain("/ideas?intake=");
  });

  it("starter chips fill a full sentence (intake needs ≥10 chars)", () => {
    expect(page).toContain("IDEA_STARTERS");
    expect(page).toContain("setIntakeSentence(starter.sentence)");
    // The button stays disabled below the API's own 10-char minimum.
    expect(page).toContain("intakeSentence.trim().length < 10");
  });

  it("the ideas page accepts the ?intake= deep-link and pre-fills the dialog", () => {
    const ideas = read("src/app/(dashboard)/ideas/sections/ideas-section.tsx");
    expect(ideas).toContain('params.get("intake")');
    expect(ideas).toContain("setIntakeOpen(true)");
    expect(ideas).toContain("no AI call without explicit intent");
  });
});

describe("wave #60 — real data surfaces on the template sections", () => {
  const page = read("src/app/(dashboard)/dashboard/page.tsx");

  it("recent projects come from GET /api/projects with honest empty/error states", () => {
    expect(page).toContain('"/api/projects"');
    expect(page).toContain("مشاهده همه");
    expect(page).toContain("پروژه‌ای ثبت نشده است");
    expect(page).toContain("فهرست پروژه‌ها در دسترس نیست");
  });

  it("quick-action cards describe the loaded report (no invented numbers)", () => {
    expect(page).toContain('href="/tasks?tab=plan"');
    expect(page).toContain('href="/finance"');
    expect(page).toContain('href="/finance?tab=opportunities"');
    expect(page).toContain('href="/reports"');
    expect(page).toContain("report.finance.hasTransactions");
    expect(page).toContain("report.ideas.backlog");
    expect(page).toContain("report.time.focusMinutesWeek");
  });
});

describe("wave #60 — responsive ladder (the template must survive mobile)", () => {
  const page = read("src/app/(dashboard)/dashboard/page.tsx");

  it("quick cards collapse 4 → 2 → 1 columns", () => {
    expect(page).toContain("grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4");
  });

  it("hero text scales across breakpoints", () => {
    expect(page).toContain("sm:text-2xl sm:leading-10 lg:text-3xl");
    expect(page).toContain("p-5 sm:p-7 lg:p-8");
  });

  it("assistant actions and chips stack on mobile", () => {
    expect(page).toContain("flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between");
    expect(page).toContain("flex flex-wrap items-center gap-2");
    expect(page).toContain("w-full font-semibold sm:w-auto");
  });

  it("recent projects grid collapses 3 → 2 → 1 columns", () => {
    expect(page).toContain("grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3");
  });
});

describe("wave #60 — the EMERALD_GOLD palette ships the template look", () => {
  const theme = read("src/lib/theme.ts");
  const css = read("src/app/globals.css");

  it("the preset is registered as a dark-family curated palette", () => {
    expect(theme).toContain('value: "EMERALD_GOLD"');
    expect(theme).toContain('label: "اکوسیستم زرین"');
    expect(theme).toContain('cssClass: "theme-emerald-gold"');
    expect(theme).toContain('EMERALD_GOLD:["dark","theme-dark","theme-emerald-gold"]');
    // Dark family ⇒ both the Tailwind convention and the FocusOS-owned class.
    expect(theme).toContain("kind: \"dark\"");
  });

  it("globals.css defines the palette and the token-only hero utility", () => {
    expect(css).toContain(".theme-emerald-gold");
    expect(css).toContain("@utility focusos-hero");
    // The hero gradient is built from tokens only — no hard-coded hex inside
    // the utility (the owner template look must follow every palette).
    const heroBlock = css.slice(css.indexOf("@utility focusos-hero"), css.indexOf("@media (prefers-reduced-motion"));
    expect(heroBlock).not.toMatch(/#[0-9A-Fa-f]{3,6}/);
    expect(heroBlock).toContain("var(--primary)");
    expect(heroBlock).toContain("var(--accent)");
  });

  it("the settings schema accepts the new theme (server-side validation)", () => {
    const schemas = read("src/lib/validation/schemas.ts");
    expect(schemas).toContain('"EMERALD_GOLD"');
  });
});
