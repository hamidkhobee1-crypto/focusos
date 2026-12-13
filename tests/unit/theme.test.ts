import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME,
  DARK_FAMILY_CLASS,
  THEME_FAMILY_META,
  THEME_FAMILY_ORDER,
  THEME_MERGED_PRESETS,
  THEME_PRESETS,
  THEME_VALUES,
  THEME_BOOT_SCRIPT,
  THEME_STORAGE_KEY,
  getThemePreset,
  htmlClassesFor,
  isThemeValue,
  nextThemeInCycle,
  presetsOfFamily,
  resolveBase,
  type ThemeValue,
} from "@/lib/theme";
import { settingsUpdateSchema } from "@/lib/validation/schemas";

describe("theme presets", () => {
  it("exposes exactly the documented set of values", () => {
    expect(THEME_PRESETS.map((p) => p.value)).toEqual([
      "SYSTEM",
      "LIGHT",
      "DARK",
      "EMERALD_GOLD",
      "OCEAN",
      "FOREST",
      "SUNSET",
      "SEPIA",
      "MIDNIGHT",
      "AURORA",
      "OF_LIGHT",
      "OF_CREAM",
      "OF_ROSE",
      "OF_MINT",
      "OF_SAND",
      "OF_WARM",
      "OF_DARK",
      "OF_NIGHT",
      "OF_FOREST",
      "OF_OCEAN",
      "OF_MOCHA",
      "OF_NEON",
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

  it("defaults users who never picked a theme to the LIGHT green palette (audit §8)", () => {
    // The 2026-12-11 audit's preferred system: light green default, dark and
    // system modes retained, stored user preferences never rewritten.
    expect(DEFAULT_THEME).toBe("LIGHT");
    expect(getThemePreset(DEFAULT_THEME)?.kind).toBe("light");
    expect(getThemePreset(DEFAULT_THEME)?.swatch).toEqual(["#F1F2EF", "#688B78", "#C69B64"]);
    // The boot script (runs before paint) must fall back to the same default —
    // otherwise first visitors would see a stale flash.
    expect(THEME_BOOT_SCRIPT).toContain(`||"${DEFAULT_THEME}"`);
    expect(THEME_BOOT_SCRIPT).toContain(`localStorage.getItem("${THEME_STORAGE_KEY}")||"${DEFAULT_THEME}"`);
    // DARK and SYSTEM stay fully available as explicit choices.
    expect(resolveBase("DARK", false)).toBe("dark");
    expect(resolveBase("SYSTEM", false)).toBe("light");
    expect(resolveBase("SYSTEM", true)).toBe("dark");
  });

  it("has unique cssClasses and custom dark palettes carry the dark base", () => {
    const classes = THEME_PRESETS.filter((p) => p.cssClass).map((p) => p.cssClass);
    expect(new Set(classes).size).toBe(classes.length);
    for (const p of THEME_PRESETS) {
      if (p.cssClass) expect(p.cssClass).toMatch(/^theme-[a-z][a-z-]*$/);
    }
    // The base DARK palette has no custom class — it resolves via `.dark` itself.
    expect(getThemePreset("DARK")?.cssClass).toBeNull();
    // Every dark-family presentation carries the FocusOS-owned family class
    // (decision #13) so tokens survive a foreign `dark` toggle.
    for (const p of THEME_PRESETS) {
      const classes = htmlClassesFor(p.value, false);
      if (p.kind === "dark") {
        expect(classes).toContain("dark");
        expect(classes).toContain(DARK_FAMILY_CLASS);
        if (p.cssClass) expect(classes).toContain(p.cssClass);
      } else if (p.value !== "SYSTEM") {
        expect(classes).not.toContain(DARK_FAMILY_CLASS);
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

/**
 * Merged picker + header carousel (decision #48, owner request): the two
 * #42 picker sections merged into ONE with the OfficeFlow pack FIRST; the
 * header sun/moon button walks the SAME merged order through every preset
 * (a full carousel, not a light/dark toggle).
 */
describe("merged picker order + header carousel (decision #48)", () => {
  it("merges all 22 presets into one list with the OfficeFlow pack first", () => {
    expect(THEME_MERGED_PRESETS).toHaveLength(THEME_PRESETS.length);
    expect(new Set(THEME_MERGED_PRESETS.map((p) => p.value))).toEqual(
      new Set(THEME_PRESETS.map((p) => p.value))
    );
    const families = THEME_MERGED_PRESETS.map((p) => p.family);
    expect(families.slice(0, 12).every((f) => f === "officeflow")).toBe(true);
    expect(families.slice(12).every((f) => f === "focusos")).toBe(true);
    expect(THEME_MERGED_PRESETS[0].value).toBe("OF_LIGHT");
    expect(THEME_MERGED_PRESETS[11].value).toBe("OF_NEON");
    expect(THEME_MERGED_PRESETS[12].value).toBe("SYSTEM");
  });

  it("header carousel steps through EVERY theme in merged order and wraps", () => {
    // Wave #60: EMERALD_GOLD sits right after DARK in the curated family.
    expect(nextThemeInCycle("DARK")).toBe("EMERALD_GOLD");
    expect(nextThemeInCycle("EMERALD_GOLD")).toBe("OCEAN");
    expect(nextThemeInCycle("OF_NEON")).toBe("SYSTEM");
    // Full walk: 22 steps from OF_LIGHT visit every preset exactly once and
    // return to the start — no theme is unreachable from the header button.
    const visited: ThemeValue[] = [];
    let cur: ThemeValue = "OF_LIGHT";
    for (let i = 0; i < THEME_MERGED_PRESETS.length; i++) {
      cur = nextThemeInCycle(cur);
      visited.push(cur);
    }
    expect(visited).toHaveLength(THEME_MERGED_PRESETS.length);
    expect(new Set(visited).size).toBe(THEME_MERGED_PRESETS.length);
    expect(cur).toBe("OF_LIGHT");
  });

  it("unknown/legacy values re-enter the carousel at the top, not crash", () => {
    // An unknown value is treated as standing on the FIRST preset
    // (OF_LIGHT), so the announced next palette is the second one.
    expect(nextThemeInCycle("NOPE" as ThemeValue)).toBe("OF_CREAM");
  });
});

/**
 * OfficeFlow pack contract (decision #42): 12 generated palettes, 5 light +
 * 7 dark, grouped separately in the picker and present in the boot script.
 */
describe("officeflow pack (decision #42)", () => {
  const OF_VALUES = [
    "OF_LIGHT",
    "OF_CREAM",
    "OF_ROSE",
    "OF_MINT",
    "OF_SAND",
    "OF_WARM",
    "OF_DARK",
    "OF_NIGHT",
    "OF_FOREST",
    "OF_OCEAN",
    "OF_MOCHA",
    "OF_NEON",
  ] as const;

  it("contains exactly the 12 pack palettes in the officeflow family", () => {
    const of = presetsOfFamily("officeflow");
    expect(of.map((p) => p.value)).toEqual(OF_VALUES);
    expect(of.every((p) => p.family === "officeflow")).toBe(true);
    expect(of.filter((p) => p.kind === "light")).toHaveLength(5);
    expect(of.filter((p) => p.kind === "dark")).toHaveLength(7);
    // The curated set grew by one in wave #60: 10 presets, all focusos-family.
    expect(presetsOfFamily("focusos")).toHaveLength(10);
    expect(THEME_FAMILY_ORDER).toEqual(["focusos", "officeflow"]);
    for (const f of THEME_FAMILY_ORDER) {
      expect(THEME_FAMILY_META[f].label.trim()).not.toBe("");
      expect(THEME_FAMILY_META[f].hint.trim()).not.toBe("");
    }
  });

  it("gives every dark OF palette the dark + theme-dark + its own class", () => {
    for (const v of OF_VALUES) {
      const p = getThemePreset(v)!;
      const classes = htmlClassesFor(v, false);
      if (p.kind === "dark") {
        expect(classes).toEqual(["dark", DARK_FAMILY_CLASS, p.cssClass!]);
      } else {
        expect(classes).toEqual([p.cssClass!]);
      }
      expect(THEME_BOOT_SCRIPT).toContain(`${v}:`);
      expect(THEME_BOOT_SCRIPT).toContain(p.cssClass!);
    }
  });

  it("defines every .theme-of-* palette block with the full token set in globals.css", () => {
    const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
    const css = readFileSync(path.join(PROJECT_ROOT, "src/app/globals.css"), "utf8");
    const kinds = ["success", "info", "warning", "error"];
    for (const v of OF_VALUES) {
      const cls = getThemePreset(v)!.cssClass!;
      const m = css.match(new RegExp(`\\.${cls}\\s*\\{([\\s\\S]*?)\\}`));
      expect(m, cls).toBeTruthy();
      for (const token of [
        "--background", "--foreground", "--card", "--primary",
        "--accent", "--destructive", "--ring", "--chart-1",
        "--sidebar", "--input",
      ]) {
        expect(m![1]).toContain(`${token}:`);
      }
      for (const kind of kinds) {
        expect(m![1]).toContain(`--notice-${kind}-bg:`);
        expect(m![1]).toContain(`--notice-${kind}-text:`);
      }
    }
  });
});

describe("htmlClassesFor", () => {
  it("SYSTEM follows the OS preference", () => {
    expect(htmlClassesFor("SYSTEM", false)).toEqual([]);
    expect(htmlClassesFor("SYSTEM", true)).toEqual(["dark", "theme-dark"]);
  });

  it("LIGHT/DARK map to the base palettes", () => {
    expect(htmlClassesFor("LIGHT", false)).toEqual([]);
    expect(htmlClassesFor("DARK", true)).toEqual(["dark", "theme-dark"]);
  });

  it("light palettes carry only their own class", () => {
    expect(htmlClassesFor("OCEAN", false)).toEqual(["theme-ocean"]);
    expect(htmlClassesFor("SEPIA", true)).toEqual(["theme-sepia"]);
  });

  it("dark palettes carry dark + the family class + their own class", () => {
    expect(htmlClassesFor("MIDNIGHT", false)).toEqual(["dark", "theme-dark", "theme-midnight"]);
    expect(htmlClassesFor("AURORA", false)).toEqual(["dark", "theme-dark", "theme-aurora"]);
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

  it("stamps theme-dark on every dark-family branch including the OS fallback", () => {
    for (const branch of [
      'DARK:["dark","theme-dark"]',
      'MIDNIGHT:["dark","theme-dark","theme-midnight"]',
      'AURORA:["dark","theme-dark","theme-aurora"]',
      'EMERALD_GOLD:["dark","theme-dark","theme-emerald-gold"]',
      '?["dark","theme-dark"]:[]',
    ]) {
      expect(THEME_BOOT_SCRIPT).toContain(branch);
    }
  });
});

/**
 * Regression lock (2026-12-04, decision #13): every dark-family presentation
 * carries the FocusOS-owned `theme-dark` class and the stylesheet keys the
 * dark token block off BOTH `.dark` and `.theme-dark`. `dark` is a shared
 * ecosystem convention other code may toggle independently; if that ever
 * happens, the palette and dark: utilities must still resolve.
 */
describe("theme-dark family class contract", () => {
  const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
  const css = readFileSync(path.join(PROJECT_ROOT, "src/app/globals.css"), "utf8");

  it("resolves dark tokens from theme-dark alone", () => {
    expect(css).toMatch(/\.dark,\s*\.theme-dark\s*\{/);
    expect(css).toContain("--background: #171C1B");
    expect(css).toMatch(/\.dark,\s*\.theme-dark\s*\{[\s\S]*?color-scheme:\s*dark/);
  });

  it("extends the Tailwind dark: variant to theme-dark", () => {
    expect(css).toContain("@custom-variant dark (&:is(.dark *, .theme-dark *));");
  });

  it("every palette defines the notice (toast) token set", () => {
    const kinds = ["success", "info", "warning", "error"];
    const props = ["bg", "border", "text"];
    const blocks = [":root", ...[...css.matchAll(/(\.dark,\s*\.theme-dark|\.theme-[\w-]+)\s*\{/g)].map((m) => m[1])];
    expect(blocks).toHaveLength(21);
    for (const block of blocks) {
      const escaped = block === ":root" ? ":root" : block.replace(".", "\\."); 
      const m = css.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`));
      expect(m, block).toBeTruthy();
      for (const kind of kinds) {
        for (const prop of props) {
          expect(m![1]).toContain(`--notice-${kind}-${prop}:`);
        }
      }
    }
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
