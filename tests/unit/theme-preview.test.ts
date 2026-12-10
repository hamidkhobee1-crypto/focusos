import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { THEME_MERGED_PRESETS, THEME_PRESETS, htmlClassesFor } from "@/lib/theme";

/**
 * Live theme preview (decision #49, owner request): resting the pointer on —
 * or keyboard-focusing — a picker card paints that palette across the whole
 * UI WITHOUT committing it. The critical honesty property: a preview is
 * never a choice — it must not write localStorage, must not PATCH the
 * server, and cancelling must restore the committed palette exactly (no
 * residue). The provider/page logic is client React, so this follows the
 * project's source-contract DNA (attribution + CSP nonce contracts): the
 * wiring is locked at source level, and the pure class-resolution guarantees
 * the preview path relies on are asserted against the real helpers.
 */

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const providerSrc = readFileSync(
  path.join(PROJECT_ROOT, "src/components/shared/theme-provider.tsx"),
  "utf8",
);
const settingsSrc = readFileSync(
  path.join(PROJECT_ROOT, "src/app/(dashboard)/settings/page.tsx"),
  "utf8",
);

describe("theme preview non-persistence (decision #49)", () => {
  const previewBlock = providerSrc.slice(
    providerSrc.indexOf("const previewTheme"),
    providerSrc.indexOf("const cancelPreview"),
  );
  const cancelBlock = providerSrc.slice(
    providerSrc.indexOf("const cancelPreview"),
    providerSrc.indexOf("const setTheme"),
  );

  it("provider exposes previewTheme + cancelPreview to every consumer", () => {
    expect(providerSrc).toMatch(/const previewTheme = React\.useCallback\(/);
    expect(providerSrc).toMatch(/const cancelPreview = React\.useCallback\(/);
    // Both must actually reach the context value (not dead code).
    expect(providerSrc).toMatch(
      /\(\) => \(\{ theme, resolvedTheme: resolved, setTheme, previewTheme, cancelPreview \}\)/,
    );
  });

  it("preview is a class-swap only: no localStorage, no server PATCH, no commit", () => {
    // The whole preview implementation sits between the two declarations —
    // any persistence there would break the "a preview is never a choice"
    // honesty contract.
    expect(previewBlock).toContain("applyTheme(");
    expect(previewBlock).not.toContain("localStorage");
    expect(previewBlock).not.toContain("fetch(");
    expect(previewBlock).not.toContain("setThemeState");
    expect(previewBlock).not.toContain("THEME_STORAGE_KEY");
  });

  it("cancel restores the COMMITTED palette via the same applyTheme mechanism", () => {
    expect(cancelBlock).toContain("applyTheme(theme)");
    // No residue guarantee: cancel re-runs the exact whole-classList replace
    // the commit/boot paths use — it cannot leave a stale palette class.
    expect(cancelBlock).not.toContain("localStorage");
    expect(cancelBlock).not.toContain("fetch(");
  });

  it("every preset resolves to deterministic classes for the preview", () => {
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
    // Commit and preview read the SAME helper — one mechanism, zero drift.
    expect(htmlClassesFor("OF_NEON", false)).toEqual([
      "dark",
      "theme-dark",
      "theme-of-neon",
    ]);
  });
});

describe("settings picker preview wiring (decision #49)", () => {
  it("tracks the previewed palette in page-local state, not shared context", () => {
    // Putting preview state in the shared theme context would re-render every
    // useTheme consumer (app shell, toasts, command palette) on every hover.
    expect(settingsSrc).toMatch(
      /const \[previewing, setPreviewing\] = React\.useState<ThemeValue \| null>\(null\)/,
    );
  });

  it("every card wires hover AND keyboard-focus preview with a safe cancel", () => {
    expect(settingsSrc).toMatch(/onMouseEnter=\{\(\) => startPreview\(preset\.value\)\}/);
    expect(settingsSrc).toMatch(/onMouseLeave=\{endPreview\}/);
    expect(settingsSrc).toMatch(/onFocus=\{\(\) => startPreview\(preset\.value\)\}/);
    expect(settingsSrc).toMatch(/onBlur=\{endPreview\}/);
    // startPreview delegates to the provider's non-persisting previewTheme;
    // endPreview delegates to cancelPreview.
    expect(settingsSrc).toMatch(/const startPreview = \(value: ThemeValue\) => \{/);
    expect(settingsSrc).toMatch(/previewTheme\(value\)/);
    expect(settingsSrc).toMatch(/cancelPreview\(\)/);
  });

  it("click remains the ONLY commit path and resets an in-flight preview", () => {
    expect(settingsSrc).toMatch(/onClick=\{\(\) => changeTheme\(preset\.value\)\}/);
    // changeTheme commits (setTheme) and clears the local preview hint — a
    // click is a choice; hover never is.
    const changeBlock = settingsSrc.slice(
      settingsSrc.indexOf("const changeTheme"),
      settingsSrc.indexOf("const startPreview"),
    );
    expect(changeBlock).toContain("setTheme(value)");
    expect(changeBlock).toContain("setPreviewing(null)");
    expect(changeBlock).not.toContain("previewTheme(");
  });

  it("marks the previewed palette in the DOM for assistive tooling and smoke", () => {
    // Per-card flag + radiogroup-level marker carrying the previewed VALUE.
    expect(settingsSrc).toContain('data-previewing={previewingThis ? "true" : undefined}');
    expect(settingsSrc).toContain("data-previewing={previewing ?? undefined}");
  });

  it("announces the preview affordance in each card's accessible name", () => {
    expect(settingsSrc).toContain("(هاور برای پیش‌نمایش زنده، کلیک برای اعمال)");
    expect(settingsSrc).toContain("(تم فعلی)");
    // The user-facing helper text explains the preview contract honestly.
    expect(settingsSrc).toContain("پیش‌نمایش هیچ‌چیز را ذخیره نمی‌کند");
  });
});

describe("preview respects the merged-order contract (decision #48)", () => {
  it("the picker the preview rides on is still the 21-preset merged radiogroup", () => {
    expect(settingsSrc).toContain("THEME_MERGED_PRESETS.map((preset) => {");
    expect(THEME_MERGED_PRESETS).toHaveLength(THEME_PRESETS.length);
    // First card must still be the OfficeFlow pack head (owner priority).
    expect(THEME_MERGED_PRESETS[0].value).toBe("OF_LIGHT");
  });
});
