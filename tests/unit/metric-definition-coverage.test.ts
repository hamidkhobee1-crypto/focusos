/**
 * Unit — metric-definition coverage (wave 0.27.0-D, source-pin style like
 * the nav/voice guards). The master requirement: every key dashboard metric
 * must expose its DEFINITION (formula + data source) to the user, not keep
 * it buried in code comments. StatCard renders that definition in a
 * keyboard-focusable tooltip; this pin guarantees the audit-facing surfaces
 * (dashboard + reports) actually USE it for every KPI they show — so the
 * coverage can never silently regress.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

/** Every <StatCard … /> block in a source file (self-closing, multiline). */
function statCardBlocks(src: string): string[] {
  const blocks: string[] = [];
  const re = /<StatCard\b[\s\S]*?\/>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) blocks.push(m[0]);
  return blocks;
}

/** The named card must carry a definition (formula + source) in its block. */
function expectDefined(src: string, label: string, file: string): void {
  const block = statCardBlocks(src).find((b) => b.includes(`label="${label}"`));
  expect(block, `${file}: no StatCard with label "${label}" found`).toBeTruthy();
  expect(block!.includes("definition={{"), `${file}: "${label}" lost its definition`).toBe(true);
  expect(block!.includes("formula:"), `${file}: "${label}" definition without a formula`).toBe(true);
  expect(block!.includes("source:"), `${file}: "${label}" definition without a data source`).toBe(true);
}

describe("StatCard renders definitions accessibly", () => {
  const src = read("src/components/shared/stat-card.tsx");
  it("the definition tooltip is keyboard-reachable (button trigger, aria-labelled)", () => {
    expect(src).toContain("<TooltipTrigger asChild>");
    expect(src).toContain('type="button"');
    expect(src).toContain("aria-label={`تعریف و منبع داده: ${label}`}");
  });
  it("the tooltip carries BOTH the formula and the data source", () => {
    expect(src).toContain("definition.formula");
    expect(src).toContain("منبع داده: {definition.source}");
  });
});

describe("dashboard key metrics carry their definitions", () => {
  const src = read("src/app/(dashboard)/dashboard/page.tsx");
  it("focus time cards", () => {
    expectDefined(src, "امروز", "dashboard");
    expectDefined(src, "این هفته", "dashboard");
  });
  it("recovery cards", () => {
    expectDefined(src, "توقف‌های باز", "dashboard");
    expectDefined(src, "وقفه‌های این هفته", "dashboard");
  });
  it("performance cards", () => {
    expectDefined(src, "روزهای فعال", "dashboard");
    expectDefined(src, "وظایف تکمیل‌شده", "dashboard");
  });
  it("ideas cards", () => {
    expectDefined(src, "در صندوق", "dashboard");
    expectDefined(src, "تحلیل‌شده", "dashboard");
  });
});

describe("reports key metrics carry their definitions", () => {
  const src = read("src/app/(dashboard)/reports/sections/reports-section.tsx");
  it("execution cards", () => {
    expectDefined(src, "انجام‌شده", "reports");
    expectDefined(src, "باز", "reports");
    expectDefined(src, "این هفته", "reports");
  });
  it("time cards", () => {
    expectDefined(src, "تمرکز امروز", "reports");
    expectDefined(src, "تمرکز هفته", "reports");
  });
  it("the strict six-way finance cards", () => {
    expectDefined(src, "دریافت‌شده", "reports");
    expectDefined(src, "در انتظار دریافت", "reports");
    expectDefined(src, "هزینه واقعی", "reports");
    expectDefined(src, "سود خالص", "reports");
  });
});
