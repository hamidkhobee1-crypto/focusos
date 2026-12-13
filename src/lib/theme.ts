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
 * Default contract (audit §8, 2026-12-11 — supersedes the dark-first default
 * of 2026-12-04): users who never picked a theme start on the LIGHT green
 * palette (#F1F2EF / #688B78 / #C69B64 — the audit's preferred system).
 * DARK and SYSTEM remain fully available, and EXISTING users keep whatever
 * they stored: only the never-chose default flips, no stored preference is
 * touched (the DB default changes for new rows only).
 */

/** Theme for users who have never picked one (client + boot script fallback). */
export const DEFAULT_THEME: ThemeValue = "LIGHT";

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
  // Wave #60 — the «golden ecosystem» dashboard palette (owner template).
  "EMERALD_GOLD",
  "OCEAN",
  "FOREST",
  "SUNSET",
  "SEPIA",
  "MIDNIGHT",
  "AURORA",
  // OfficeFlow pack (decision #42) — 12 palettes, 5 light + 7 dark.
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

export type ThemeValue = (typeof THEME_VALUES)[number];

/** Which visual family a preset belongs to (picker grouping, decision #42). */
export type ThemeFamily = "focusos" | "officeflow";

export interface ThemePreset {
  value: ThemeValue;
  /** Persian display label (RTL UI). */
  label: string;
  /** Short Persian description shown under the label. */
  description: string;
  /** "system" resolves through prefers-color-scheme; others are fixed. */
  kind: "system" | "light" | "dark";
  /** Picker grouping: the curated FocusOS set vs the OfficeFlow pack. */
  family: ThemeFamily;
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
    family: "focusos",
    cssClass: null,
    swatch: ["#F1F2EF", "#688B78", "#C69B64"],
  },
  {
    value: "LIGHT",
    label: "روشن",
    description: "سبز مریم‌گلی روشن",
    kind: "light",
    family: "focusos",
    cssClass: null,
    swatch: ["#F1F2EF", "#688B78", "#C69B64"],
  },
  {
    value: "DARK",
    label: "تاریک",
    description: "پیش‌فرض؛ سبز تیرهٔ کم‌خیرگی",
    kind: "dark",
    family: "focusos",
    cssClass: null,
    swatch: ["#171C1B", "#7FA893", "#D0A877"],
  },
  {
    // Wave #60 (owner request — «چرا شبیه این قالب نشود»): the dashboard
    // template's own look — deep green surfaces with GOLD as the primary
    // action color. Contrast pre-validated by scripts/validate-golden-palette.mjs.
    value: "EMERALD_GOLD",
    label: "اکوسیستم زرین",
    description: "سبز زمردی با طلایی — قالب داشبورد",
    kind: "dark",
    family: "focusos",
    cssClass: "theme-emerald-gold",
    swatch: ["#0B120E", "#E3B84B", "#1D4A36"],
  },
  {
    value: "OCEAN",
    label: "اقیانوس",
    description: "آبی آرام و شفاف",
    kind: "light",
    family: "focusos",
    cssClass: "theme-ocean",
    swatch: ["#EEF4F8", "#23698F", "#E76F51"],
  },
  {
    value: "FOREST",
    label: "جنگل",
    description: "سبز عمیق طبیعت",
    kind: "light",
    family: "focusos",
    cssClass: "theme-forest",
    swatch: ["#F1F5EE", "#3F6B44", "#C97B3D"],
  },
  {
    value: "SUNSET",
    label: "غروب",
    description: "گرمای نارنجی خاک‌رس",
    kind: "light",
    family: "focusos",
    cssClass: "theme-sunset",
    swatch: ["#FAF2EA", "#C25E3A", "#2F6F6A"],
  },
  {
    value: "SEPIA",
    label: "کاغذی",
    description: "حالت مطالعه‌ی خوش‌خوان",
    kind: "light",
    family: "focusos",
    cssClass: "theme-sepia",
    swatch: ["#F6F0E4", "#7C5B33", "#50775A"],
  },
  {
    value: "MIDNIGHT",
    label: "نیمه‌شب",
    description: "سرمه‌ای عمیق با طلایی",
    kind: "dark",
    family: "focusos",
    cssClass: "theme-midnight",
    swatch: ["#0B1220", "#6D9BEA", "#E8B45A"],
  },
  {
    value: "AURORA",
    label: "شفق",
    description: "بنفش شبانه با نعنایی",
    kind: "dark",
    family: "focusos",
    cssClass: "theme-aurora",
    swatch: ["#0E1222", "#8F7FF0", "#3FD9A6"],
  },
  // ── OfficeFlow pack (decision #42) — 12 palettes, 5 light + 7 dark. ──
  {
    value: "OF_LIGHT",
    label: "روشن سرد",
    description: "آبی کلاسیک روی زمینهٔ روشن",
    kind: "light",
    family: "officeflow",
    cssClass: "theme-of-light",
    swatch: ["#f4f6fb", "#1f4fd8", "#d97706"] as const,
  },
  {
    value: "OF_CREAM",
    label: "کرم کاراملی",
    description: "گرمای کرم با قهوه‌ای ملایم",
    kind: "light",
    family: "officeflow",
    cssClass: "theme-of-cream",
    swatch: ["#f6efe3", "#b06926", "#7d5bbd"] as const,
  },
  {
    value: "OF_ROSE",
    label: "رزگلد",
    description: "رزگلد مدرن و آرام",
    kind: "light",
    family: "officeflow",
    cssClass: "theme-of-rose",
    swatch: ["#faf1ef", "#c2504e", "#7d5bbd"] as const,
  },
  {
    value: "OF_MINT",
    label: "نعنایی",
    description: "سبز نعنایی تازه و شاداب",
    kind: "light",
    family: "officeflow",
    cssClass: "theme-of-mint",
    swatch: ["#eff7f2", "#0d9268", "#b07714"] as const,
  },
  {
    value: "OF_SAND",
    label: "شنی صحرا",
    description: "طلایی شنی گرم و خوش‌خوان",
    kind: "light",
    family: "officeflow",
    cssClass: "theme-of-sand",
    swatch: ["#f7f1e4", "#a07d2c", "#8a6bbd"] as const,
  },
  {
    value: "OF_WARM",
    label: "تیره گرم",
    description: "تیرهٔ خوش‌رنگ با نارنجی گرم",
    kind: "dark",
    family: "officeflow",
    cssClass: "theme-of-warm",
    swatch: ["#171210", "#e8954c", "#c792ea"] as const,
  },
  {
    value: "OF_DARK",
    label: "تیره آبی",
    description: "تیرهٔ کم‌خیرگی با آبی روشن",
    kind: "dark",
    family: "officeflow",
    cssClass: "theme-of-dark",
    swatch: ["#0f1420", "#5b8cff", "#f59e0b"] as const,
  },
  {
    value: "OF_NIGHT",
    label: "شب بنفش",
    description: "بنفش شبانهٔ عمیق",
    kind: "dark",
    family: "officeflow",
    cssClass: "theme-of-night",
    swatch: ["#131020", "#a48bff", "#5cc8ff"] as const,
  },
  {
    value: "OF_FOREST",
    label: "جنگل سبز",
    description: "سبز جنگل روی زمینهٔ تیره",
    kind: "dark",
    family: "officeflow",
    cssClass: "theme-of-forest",
    swatch: ["#0d1410", "#4ade80", "#fbbf24"] as const,
  },
  {
    value: "OF_OCEAN",
    label: "اقیانوس",
    description: "فیروزه‌ای عمیق اقیانوس",
    kind: "dark",
    family: "officeflow",
    cssClass: "theme-of-ocean",
    swatch: ["#08131c", "#38c8f0", "#a78bfa"] as const,
  },
  {
    value: "OF_MOCHA",
    label: "شکلاتی",
    description: "شکلاتی با رز ملایم",
    kind: "dark",
    family: "officeflow",
    cssClass: "theme-of-mocha",
    swatch: ["#171010", "#e58ea0", "#6fb3d8"] as const,
  },
  {
    value: "OF_NEON",
    label: "نئون سایبری",
    description: "نئون سبز روی مشکی براق",
    kind: "dark",
    family: "officeflow",
    cssClass: "theme-of-neon",
    swatch: ["#08090f", "#00e5a0", "#b388ff"] as const,
  },
] as const;

const PRESET_BY_VALUE = new Map(THEME_PRESETS.map((p) => [p.value, p]));

export function getThemePreset(value: string | null | undefined): ThemePreset | undefined {
  return PRESET_BY_VALUE.get(value as ThemeValue);
}

export function isThemeValue(value: string | null | undefined): value is ThemeValue {
  return PRESET_BY_VALUE.has(value as ThemeValue);
}

/** Picker grouping metadata (decision #42) — key order defines render order. */
export const THEME_FAMILY_META = {
  focusos: {
    label: "تم‌های FocusOS",
    hint: "پالت‌های منتخب اصلی محصول",
  },
  officeflow: {
    label: "بستهٔ تم OfficeFlow",
    hint: "۱۲ پالت حرفه‌ای؛ ۵ روشن و ۷ تیره",
  },
} as const satisfies Record<ThemeFamily, { label: string; hint: string }>;

/** Render order of the theme families in the picker. */
export const THEME_FAMILY_ORDER: readonly ThemeFamily[] = ["focusos", "officeflow"];

/** All presets of one family, in catalog order. */
export function presetsOfFamily(family: ThemeFamily): ThemePreset[] {
  return THEME_PRESETS.filter((p) => p.family === family);
}

/**
 * Merged picker order (decision #48, owner request): ONE theme section —
 * the OfficeFlow pack FIRST (owner priority), then the curated FocusOS set.
 * The header theme button walks the SAME order, so the product has exactly
 * one «ترتیب تم‌ها» contract. Nothing is lost: same 21 presets, same order
 * within each family.
 */
export const THEME_MERGED_PRESETS: readonly ThemePreset[] = [
  ...presetsOfFamily("officeflow"),
  ...presetsOfFamily("focusos"),
];

/**
 * Next theme in the header carousel (decision #48, owner request): advances
 * through ALL presets in merged order and wraps around — the header sun/moon
 * button is a full theme carousel covering every palette, not a light/dark
 * toggle. Unknown/legacy values re-enter at the top instead of crashing.
 */
export function nextThemeInCycle(current: ThemeValue): ThemeValue {
  const idx = THEME_MERGED_PRESETS.findIndex((p) => p.value === current);
  const base = idx < 0 ? 0 : idx;
  return THEME_MERGED_PRESETS[(base + 1) % THEME_MERGED_PRESETS.length].value;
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
var m={LIGHT:[],DARK:["dark","theme-dark"],OCEAN:["theme-ocean"],FOREST:["theme-forest"],SUNSET:["theme-sunset"],SEPIA:["theme-sepia"],MIDNIGHT:["dark","theme-dark","theme-midnight"],AURORA:["dark","theme-dark","theme-aurora"],EMERALD_GOLD:["dark","theme-dark","theme-emerald-gold"],OF_LIGHT:["theme-of-light"],OF_CREAM:["theme-of-cream"],OF_ROSE:["theme-of-rose"],OF_MINT:["theme-of-mint"],OF_SAND:["theme-of-sand"],OF_WARM:["dark","theme-dark","theme-of-warm"],OF_DARK:["dark","theme-dark","theme-of-dark"],OF_NIGHT:["dark","theme-dark","theme-of-night"],OF_FOREST:["dark","theme-dark","theme-of-forest"],OF_OCEAN:["dark","theme-dark","theme-of-ocean"],OF_MOCHA:["dark","theme-dark","theme-of-mocha"],OF_NEON:["dark","theme-dark","theme-of-neon"]};
var c=m[t]||((window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches)?["dark","theme-dark"]:[]);
document.documentElement.className=c.join(" ");
}catch(e){}})();`;
