import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME,
  THEME_PRESETS,
  THEME_VALUES,
  THEME_BOOT_SCRIPT,
  THEME_STORAGE_KEY,
  getThemePreset,
  htmlClassesFor,
  isThemeValue,
  resolveBase,
} from "@/lib/theme";
import { settingsUpdateSchema } from "@/lib/validation/schemas";

describe("theme presets", () => {
  it("exposes exactly the documented set of values", () => {
    expect(THEME_PRESETS.map((p) => p.value)).toEqual([
      "SYSTEM",
      "LIGHT",
      "DARK",
      "OCEAN",
      "FOREST",
      "SUNSET",
      "SEPIA",
      "MIDNIGHT",
      "AURORA",
    ]);
    expect(THEME_VALUES).toHaveLength(THEME_PRESETS.length);
  });

  it("gives every preset a Persian label, description, kind and swatch", () => {
    for (const p of THEME_PRESETS) {
      expect(p.label.trim()).not.toBe("");
      expect(p.description.trim()).not.toBe("");
      expect(["system", "light", "dark"]).toContain(p.kind);
      expect(p.swatch).toHaveLength(3);
      for (const color of p.swatch) expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it("is dark-first: users who never picked a theme get the low-glare DARK palette", () => {
    expect(DEFAULT_THEME).toBe("DARK");
    expect(getThemePreset(DEFAULT_THEME)?.kind).toBe("dark");
    // The boot script (runs before paint) must fall back to the same default —
    // otherwise first visitors with a light OS would see a light flash.
    expect(THEME_BOOT_SCRIPT).toContain(`||"${DEFAULT_THEME}"`);
    expect(THEME_BOOT_SCRIPT).toContain(`localStorage.getItem("${THEME_STORAGE_KEY}")||"${DEFAULT_THEME}"`);
    // SYSTEM stays available as an explicit follow-the-device choice.
    expect(resolveBase("SYSTEM", false)).toBe("light");
    expect(resolveBase("SYSTEM", true)).toBe("dark");
  });

  it("has unique cssClasses and custom dark palettes carry the dark base", () => {
    const classes = THEME_PRESETS.filter((p) => p.cssClass).map((p) => p.cssClass);
    expect(new Set(classes).size).toBe(classes.length);
    for (const p of THEME_PRESETS) {
      if (p.cssClass) expect(p.cssClass).toMatch(/^theme-[a-z]+$/);
    }
    // The base DARK palette has no custom class — it resolves via `.dark` itself.
    expect(getThemePreset("DARK")?.cssClass).toBeNull();
    expect(htmlClassesFor("DARK", false)).toEqual(["dark"]);
    // Every custom dark-family palette must carry `dark` + its own class.
    for (const p of THEME_PRESETS) {
      if (p.cssClass && p.kind === "dark") {
        expect(htmlClassesFor(p.value, false)).toContain("dark");
        expect(htmlClassesFor(p.value, false)).toContain(p.cssClass);
      }
    }
  });

  it("kind matches the resolved base for every palette", () => {
    for (const p of THEME_PRESETS) {
      if (p.kind === "light") expect(resolveBase(p.value, true)).toBe("light");
      if (p.kind === "dark") expect(resolveBase(p.value, false)).toBe("dark");
    }
  });
});

describe("htmlClassesFor", () => {
  it("SYSTEM follows the OS preference", () => {
    expect(htmlClassesFor("SYSTEM", false)).toEqual([]);
    expect(htmlClassesFor("SYSTEM", true)).toEqual(["dark"]);
  });

  it("LIGHT/DARK map to the base palettes", () => {
    expect(htmlClassesFor("LIGHT", false)).toEqual([]);
    expect(htmlClassesFor("DARK", true)).toEqual(["dark"]);
  });

  it("light palettes carry only their own class", () => {
    expect(htmlClassesFor("OCEAN", false)).toEqual(["theme-ocean"]);
    expect(htmlClassesFor("SEPIA", true)).toEqual(["theme-sepia"]);
  });

  it("dark palettes carry dark + their own class", () => {
    expect(htmlClassesFor("MIDNIGHT", false)).toEqual(["dark", "theme-midnight"]);
    expect(htmlClassesFor("AURORA", false)).toEqual(["dark", "theme-aurora"]);
  });
});

describe("theme helpers", () => {
  it("isThemeValue / getThemePreset agree with the preset table", () => {
    expect(isThemeValue("OCEAN")).toBe(true);
    expect(isThemeValue("PURPLE")).toBe(false);
    expect(isThemeValue(null)).toBe(false);
    expect(isThemeValue("system")).toBe(false); // legacy lowercase — not a valid stored value
    expect(getThemePreset("MIDNIGHT")?.cssClass).toBe("theme-midnight");
    expect(getThemePreset("NOPE")).toBeUndefined();
  });

  it("settings schema accepts every theme value and rejects unknown ones", () => {
    for (const v of THEME_VALUES) {
      expect(settingsUpdateSchema.safeParse({ theme: v }).success).toBe(true);
    }
    expect(settingsUpdateSchema.safeParse({ theme: "PURPLE" }).success).toBe(false);
    expect(settingsUpdateSchema.safeParse({ theme: "system" }).success).toBe(false);
  });
});

describe("theme boot script", () => {
  it("is plain JS, references the storage key and every palette class", () => {
    expect(THEME_BOOT_SCRIPT).toContain(`localStorage.getItem("${THEME_STORAGE_KEY}")`);
    expect(THEME_BOOT_SCRIPT).toContain("prefers-color-scheme: dark");
    for (const p of THEME_PRESETS) {
      if (p.cssClass) expect(THEME_BOOT_SCRIPT).toContain(p.cssClass);
    }
    // No imports/template placeholders — must run as-is before paint.
    expect(THEME_BOOT_SCRIPT).not.toMatch(/\bimport\b|`/);
  });
});

/**
 * Regression lock (2026-12-04): the CSP in middleware.ts allows only
 * nonce-authorized inline scripts ('strict-dynamic' ignores 'self'), and the
 * boot script is inline. When it shipped without a nonce, the browser silently
 * blocked it — <html> kept no theme class and the dark-first default never
 * painted (first visitors saw the LIGHT palette). These source-level contract
 * tests lock the middleware → layout → script nonce path in place.
 */
describe("theme boot script survives CSP (nonce contract)", () => {
  const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
  const layoutSrc = readFileSync(path.join(PROJECT_ROOT, "src/app/layout.tsx"), "utf8");
  const middlewareSrc = readFileSync(path.join(PROJECT_ROOT, "src/middleware.ts"), "utf8");

  it("middleware forwards the nonce on request headers for server components", () => {
    expect(middlewareSrc).toContain('requestHeaders.set("x-focusos-nonce"');
    expect(middlewareSrc).toContain("NextResponse.next({ request: { headers: requestHeaders } })");
    // strict-dynamic is exactly why the nonce stamp is mandatory: host
    // allow-lists (including 'self') are ignored for parser-inserted scripts.
    expect(middlewareSrc).toContain("'strict-dynamic'");
  });

  it("root layout stamps the boot script with the per-request nonce", () => {
    expect(layoutSrc).toMatch(/headers\(\)\)\.get\("x-focusos-nonce"\)/);
    expect(layoutSrc).toMatch(/<script\s+nonce=\{nonce\}/);
    expect(layoutSrc).toContain("THEME_BOOT_SCRIPT");
  });
});
