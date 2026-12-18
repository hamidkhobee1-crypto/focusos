import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { THEME_MERGED_PRESETS, THEME_PRESETS, htmlClassesFor } from "@/lib/theme";

/**
 * Theme picker stability (decision #53, owner request — SUPERSEDES the #49
 * hover preview): the owner reported the live hover preview as a defect —
 * merely moving the pointer across the picker repainted the WHOLE UI without
 * any selection. The new honesty contract, «هاور هرگز تم را عوض نمی‌کند»:
 *
 *  1. NO hover/focus path may apply a palette anywhere — the provider's
 *     previewTheme/cancelPreview APIs were removed entirely (a removed path
 *     cannot regress; a gated path can).
 *  2. Click (or keyboard Enter/Space on the card button) is the ONLY commit
 *     path — it persists to localStorage AND patches the server.
 *  3. The palette preview lives INSIDE each card (the local swatch), so the
 *     page never repaints while browsing the picker.
 *
 * The provider/page logic is client React, so this follows the project's
 * source-contract DNA (attribution + CSP nonce contracts): the wiring is
 * locked at source level, and the pure class-resolution guarantees behind
 * the single applyTheme mechanism are asserted against the real helpers.
 */

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const providerSrc = readFileSync(
  path.join(PROJECT_ROOT, "src/components/shared/theme-provider.tsx"),
  "utf8",
);
const settingsSrc = readFileSync(
  path.join(PROJECT_ROOT, "src/app/(dashboard)/settings/sections/settings-main.tsx"),
  "utf8",
);

describe("theme provider — one commit path, zero hover paths (decision #53)", () => {
  it("the provider exposes NO preview API anymore (removed, not gated)", () => {
    expect(providerSrc).not.toContain("previewTheme");
    expect(providerSrc).not.toContain("cancelPreview");
    // The context value carries exactly the commit surface — no hidden extras.
    expect(providerSrc).toMatch(
      /\(\) => \(\{ theme, resolvedTheme: resolved, setTheme \}\)/,
    );
  });

  it("setTheme remains the single apply mechanism: classes + local + server", () => {
    const setThemeBlock = providerSrc.slice(
      providerSrc.indexOf("const setTheme = React.useCallback"),
      providerSrc.indexOf("const value = React.useMemo"),
    );
    expect(setThemeBlock).toContain("applyTheme(value)");
    expect(setThemeBlock).toContain("localStorage.setItem(THEME_STORAGE_KEY");
    expect(setThemeBlock).toContain('fetch("/api/settings"');
  });

  it("every preset resolves to deterministic classes for the commit path", () => {
    for (const p of THEME_PRESETS) {
      const classes = htmlClassesFor(p.value, false);
      if (p.value === "SYSTEM") continue; // device-dependent by design
      // The base LIGHT palette legitimately resolves to [] (root carries no
      // class); every OTHER preset must paint at least one class.
      if (p.value === "LIGHT") {
        expect(classes).toEqual([]);
        continue;
      }
      expect(classes.length, p.value).toBeGreaterThan(0);
    }
    expect(htmlClassesFor("OF_NEON", false)).toEqual([
      "dark",
      "theme-dark",
      "theme-of-neon",
    ]);
  });
});

describe("settings picker — hover never paints the page (decision #53)", () => {
  it("no mouse/keyboard REST handler applies a palette on the cards", () => {
    // The old wiring — these must never return in any form:
    expect(settingsSrc).not.toContain("onMouseEnter");
    expect(settingsSrc).not.toContain("onMouseLeave");
    expect(settingsSrc).not.toMatch(/onFocus=\{[^}]*[Pp]review/);
    expect(settingsSrc).not.toMatch(/onBlur=\{[^}]*[Pp]review/);
    // And the removed page-side helpers/marker must be gone too:
    expect(settingsSrc).not.toContain("startPreview");
    expect(settingsSrc).not.toContain("endPreview");
    expect(settingsSrc).not.toContain("previewing");
    expect(settingsSrc).not.toContain("data-previewing");
  });

  it("click remains the ONLY commit path on every card", () => {
    expect(settingsSrc).toMatch(/onClick=\{\(\) => changeTheme\(preset\.value\)\}/);
    // changeTheme commits through the provider (apply + persist) — no other
    // applier exists between the card and the provider.
    const changeBlock = settingsSrc.slice(
      settingsSrc.indexOf("const changeTheme"),
      settingsSrc.indexOf("// Applied on mount so the switch reflects"),
    );
    expect(changeBlock).toContain("setTheme(value)");
    expect(changeBlock).not.toContain("applyTheme(");
    expect(changeBlock).not.toContain("localStorage");
    expect(changeBlock).not.toContain("fetch(");
  });

  it("the card copy announces the click-only contract honestly", () => {
    expect(settingsSrc).toContain("(کلیک برای اعمال)");
    expect(settingsSrc).toContain("(تم فعلی)");
    // The user-facing helper text states the new contract explicitly.
    expect(settingsSrc).toContain("هرگز تم برنامه را عوض نمی‌کند");
    expect(settingsSrc).toContain("فقط کلیک");
    // The superseded #49 affordance sentence must be gone.
    expect(settingsSrc).not.toContain("هاور برای پیش‌نمایش زنده");
  });
});

describe("picker structure stays merged & swatch-driven (decisions #48/#53)", () => {
  it("the picker is still the 21-preset merged radiogroup with OfficeFlow first", () => {
    expect(settingsSrc).toContain("THEME_MERGED_PRESETS.map((preset) => {");
    expect(THEME_MERGED_PRESETS).toHaveLength(THEME_PRESETS.length);
    expect(THEME_MERGED_PRESETS[0].value).toBe("OF_LIGHT");
  });

  it("every preset carries a local swatch — the in-card preview surface", () => {
    for (const p of THEME_MERGED_PRESETS) {
      expect(p.swatch).toHaveLength(3);
      for (const c of p.swatch) {
        expect(c).toMatch(/^#[0-9a-fA-F]{6}$/);
      }
    }
    // The cards render the swatch (bg/primary/accent) locally.
    expect(settingsSrc).toContain("preset.swatch[0]");
    expect(settingsSrc).toContain("preset.swatch[1]");
    expect(settingsSrc).toContain("preset.swatch[2]");
  });

  it("the card swatch keeps an active checkmark badge (visible chosen state)", () => {
    expect(settingsSrc).toContain("rounded-full bg-primary text-primary-foreground");
    expect(settingsSrc).toContain('<Check className="size-3"');
  });
});
