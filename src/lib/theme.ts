/**
 * FocusOS theme presets — pure data + pure helpers, unit-tested.
 *
 * A theme is either:
 *  - SYSTEM: follows the OS `prefers-color-scheme` (light/dark base palette)
 *  - a curated palette: its own CSS class on <html>; dark-family palettes
 *    also carry the `dark` class so Tailwind `dark:` utilities activate.
 *
 * Applying classes REPLACES the class list on <html> (the document element
 * carries only theme classes in FocusOS — nothing else must live there).
 *
 * Dark-first (2026-12-04): the DEFAULT for users who never picked a theme is
 * the professional low-glare DARK palette — regardless of the OS preference.
 * SYSTEM remains available as an explicit "follow the device" choice.
 */

/** Theme for users who have never picked one (client + boot script fallback). */
export const DEFAULT_THEME: ThemeValue = "DARK";

/**
 * FocusOS-owned class carried by EVERY dark-family presentation (decision
 * #13, 2026-12-04). `dark` is a shared ecosystem convention (Tailwind,
 * shadcn, extensions) that other code may toggle independently; if that ever
 * happens, the palette tokens and dark: variants must still resolve. CSS keys
 * the dark tokens off `.dark, .theme-dark`, so either class alone suffices —
 * both are applied together under normal operation.
 */
export const DARK_FAMILY_CLASS = "theme-dark";

export const THEME_VALUES = [
  "SYSTEM",
  "LIGHT",
  "DARK",
  "OCEAN",
  "FOREST",
  "SUNSET",
  "SEPIA",
  "MIDNIGHT",
  "AURORA",
] as const;

export type ThemeValue = (typeof THEME_VALUES)[number];

export interface ThemePreset {
  value: ThemeValue;
  /** Persian display label (RTL UI). */
  label: string;
  /** Short Persian description shown under the label. */
  description: string;
  /** "system" resolves through prefers-color-scheme; others are fixed. */
  kind: "system" | "light" | "dark";
  /** CSS class applied to <html>; null for SYSTEM (managed by media query). */
  cssClass: string | null;
  /** Mini-preview colors [page background, primary, accent] for the picker. */
  swatch: readonly [bg: string, primary: string, accent: string];
}

export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    value: "SYSTEM",
    label: "سیستم",
    description: "هماهنگ با حالت دستگاه",
    kind: "system",
    cssClass: null,
    swatch: ["#F1F2EF", "#688B78", "#C69B64"],
  },
  {
    value: "LIGHT",
    label: "روشن",
    description: "سبز مریم‌گلی روشن",
    kind: "light",
    cssClass: null,
    swatch: ["#F1F2EF", "#688B78", "#C69B64"],
  },
  {
    value: "DARK",
    label: "تاریک",
    description: "پیش‌فرض؛ سبز تیرهٔ کم‌خیرگی",
    kind: "dark",
    cssClass: null,
    swatch: ["#171C1B", "#7FA893", "#D0A877"],
  },
  {
    value: "OCEAN",
    label: "اقیانوس",
    description: "آبی آرام و شفاف",
    kind: "light",
    cssClass: "theme-ocean",
    swatch: ["#EEF4F8", "#23698F", "#E76F51"],
  },
  {
    value: "FOREST",
    label: "جنگل",
    description: "سبز عمیق طبیعت",
    kind: "light",
    cssClass: "theme-forest",
    swatch: ["#F1F5EE", "#3F6B44", "#C97B3D"],
  },
  {
    value: "SUNSET",
    label: "غروب",
    description: "گرمای نارنجی خاک‌رس",
    kind: "light",
    cssClass: "theme-sunset",
    swatch: ["#FAF2EA", "#C25E3A", "#2F6F6A"],
  },
  {
    value: "SEPIA",
    label: "کاغذی",
    description: "حالت مطالعه‌ی خوش‌خوان",
    kind: "light",
    cssClass: "theme-sepia",
    swatch: ["#F6F0E4", "#7C5B33", "#50775A"],
  },
  {
    value: "MIDNIGHT",
    label: "نیمه‌شب",
    description: "سرمه‌ای عمیق با طلایی",
    kind: "dark",
    cssClass: "theme-midnight",
    swatch: ["#0B1220", "#6D9BEA", "#E8B45A"],
  },
  {
    value: "AURORA",
    label: "شفق",
    description: "بنفش شبانه با نعنایی",
    kind: "dark",
    cssClass: "theme-aurora",
    swatch: ["#0E1222", "#8F7FF0", "#3FD9A6"],
  },
] as const;

const PRESET_BY_VALUE = new Map(THEME_PRESETS.map((p) => [p.value, p]));

export function getThemePreset(value: string | null | undefined): ThemePreset | undefined {
  return PRESET_BY_VALUE.get(value as ThemeValue);
}

export function isThemeValue(value: string | null | undefined): value is ThemeValue {
  return PRESET_BY_VALUE.has(value as ThemeValue);
}

/** Where Sonner / charts should read their light/dark behavior from. */
export function resolveBase(
  value: ThemeValue,
  prefersDark: boolean
): "light" | "dark" {
  if (value === "SYSTEM") return prefersDark ? "dark" : "light";
  const preset = PRESET_BY_VALUE.get(value);
  return preset?.kind === "dark" ? "dark" : "light";
}

/**
 * Full class list for <html>. Dark-family presentations carry `dark` (Tailwind
 * `dark:` utilities for charts, shadcn internals) plus the FocusOS-owned
 * `theme-dark` (decision #13) — see DARK_FAMILY_CLASS.
 */
export function htmlClassesFor(value: ThemeValue, prefersDark: boolean): string[] {
  // Explicit base palettes ignore the OS preference by definition.
  if (value === "LIGHT") return [];
  if (value === "DARK") return ["dark", DARK_FAMILY_CLASS];
  if (value === "SYSTEM") return prefersDark ? ["dark", DARK_FAMILY_CLASS] : [];
  const preset = PRESET_BY_VALUE.get(value);
  if (!preset) return prefersDark ? ["dark", DARK_FAMILY_CLASS] : [];
  if (preset.kind === "dark") {
    return ["dark", DARK_FAMILY_CLASS, ...(preset.cssClass ? [preset.cssClass] : [])];
  }
  return preset.cssClass ? [preset.cssClass] : [];
}

/** localStorage key for the client-side theme preference. */
export const THEME_STORAGE_KEY = "focusos.theme";

/**
 * Inline script (runs before paint, prevents theme flash). Kept as a plain
 * string on purpose — it must survive without modules or framework.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{
var t=localStorage.getItem("${THEME_STORAGE_KEY}")||"${DEFAULT_THEME}";
var m={LIGHT:[],DARK:["dark","theme-dark"],OCEAN:["theme-ocean"],FOREST:["theme-forest"],SUNSET:["theme-sunset"],SEPIA:["theme-sepia"],MIDNIGHT:["dark","theme-dark","theme-midnight"],AURORA:["dark","theme-dark","theme-aurora"]};
var c=m[t]||((window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches)?["dark","theme-dark"]:[]);
document.documentElement.className=c.join(" ");
}catch(e){}})();`;
