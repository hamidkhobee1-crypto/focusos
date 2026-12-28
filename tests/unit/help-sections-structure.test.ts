/**
 * The help-page declutter wave (0.37.0) — structural pins.
 *
 * The help page used to be a wall of 13 stacked cards; wave 0.37.0 turned
 * the twelve content sections into ONE multiple-open accordion (only
 * «شروع سریع» expanded by default) with باز کردن همه / بستن همه controls.
 * Same silent-drift class as decision #19 (voice index): nothing stops a
 * future wave from dropping a section, renaming a value, or losing the
 * upgrade-log render — so this test pins the structure at the source level,
 * in the same style as tests/unit/voice-guides.test.ts.
 *
 * Pinned here:
 *  1. the exact accordion section list, in order (journey first, upgrades last);
 *  2. expand-all covers every declared section — no orphan values;
 *  3. only «شروع سریع» is open on first paint;
 *  4. the upgrade log (0.35.0 standing contract) is still rendered on the page;
 *  5. the philosophy card stays always-visible above the accordion;
 *  6. the client wrapper really drives a Radix multiple accordion.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const PAGE = path.resolve(__dirname, "../../src/app/(dashboard)/help/page.tsx");
const SHELL = path.resolve(
  __dirname,
  "../../src/components/shared/help-sections.tsx",
);

const pageSource = readFileSync(PAGE, "utf8");
const shellSource = readFileSync(SHELL, "utf8");

const EXPECTED_SECTIONS = [
  "journey",
  "quick-start",
  "assistant",
  "ai-steps",
  "voice",
  "personas",
  "modules",
  "scoring",
  "example",
  "faq",
  "security",
  "upgrades",
];

describe("help page declutter (0.37.0) — the collapsible structure stays pinned", () => {
  it("declares exactly the expected accordion sections, in order", () => {
    const found = [...pageSource.matchAll(/AccordionItem value="([a-z-]+)"/g)].map(
      (m) => m[1],
    );
    expect(found.length, "accordion section count drifted").toBe(
      EXPECTED_SECTIONS.length,
    );
    expect(found).toEqual(EXPECTED_SECTIONS);
  });

  it("expand-all covers every declared section — no orphan values", () => {
    const declared = [
      ...pageSource.matchAll(/AccordionItem value="([a-z-]+)"/g),
    ].map((m) => m[1]);
    const arrMatch = pageSource.match(
      /const HELP_SECTION_VALUES = \[([^\]]+)\]/,
    );
    expect(arrMatch, "HELP_SECTION_VALUES moved or renamed").not.toBeNull();
    const listed = arrMatch?.[1].match(/"[a-z-]+"/g) ?? [];
    expect(listed.map((v) => v.replaceAll('"', ""))).toEqual(declared);
  });

  it("only «شروع سریع» is open on first paint", () => {
    expect(pageSource).toContain('defaultOpen={["quick-start"]}');
  });

  it("the upgrade log (0.35.0 standing contract) is still rendered here", () => {
    expect(pageSource).toContain("<UpgradeLogCard />");
    const item = pageSource.indexOf('AccordionItem value="upgrades"');
    const card = pageSource.indexOf("<UpgradeLogCard />");
    expect(item).toBeGreaterThan(-1);
    expect(card).toBeGreaterThan(item);
  });

  it("the philosophy card stays always-visible above the accordion", () => {
    const philosophy = pageSource.indexOf("اصل راهنما");
    const shell = pageSource.indexOf("<HelpSections");
    expect(philosophy).toBeGreaterThan(-1);
    expect(shell).toBeGreaterThan(philosophy);
    // The philosophy card keeps its own Card shell (not an accordion item).
    expect(pageSource.slice(philosophy - 400, philosophy)).toContain("<Card");
  });

  it("the client shell drives a real multiple accordion with both controls", () => {
    expect(shellSource).toContain('type="multiple"');
    expect(shellSource).toContain("باز کردن همه");
    expect(shellSource).toContain("بستن همه");
    expect(shellSource).toContain("onValueChange={setOpen}");
  });

  it("the twelve section bodies still carry their original lead texts", () => {
    // A light content-preservation floor: the collapsed sections keep the
    // texts users search for. Full verbatim rendering is covered by the
    // build + voice-guides pins; this guards against accidental deletion.
    for (const text of [
      "شروع سریع — مسیر ۶ مرحله‌ای با مثال واقعی",
      "راهنمای صوتی فارسی — بشنوید، آسان انجام دهید",
      "پرسش‌های پرتکرار",
      "فرمول امتیازدهی — کاملاً شفاف",
      "امنیت و مالکیت داده",
    ]) {
      expect(pageSource).toContain(text);
    }
  });
});
