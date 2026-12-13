/**
 * Palette contrast contract (2026-12-04) — locks the WCAG fixes of decision
 * record #12 and the notice (toast) tokens of decision #13 into CI. Parses
 * globals.css and asserts, for every palette:
 *  - all text pairs >= 4.5:1 (AA normal text)
 *  - destructive-as-text on card >= 4.5:1, destructive button label >= 4.5:1
 *  - every chart series >= 3:1 on its card
 *  - notice text (toast text/bg) >= 4.5:1 — toasts carry real Persian text
 * Border/hairline pairs are intentionally NOT asserted (advisory per the
 * shadcn/GitHub-dark practice documented in the README decision record).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const CSS = readFileSync(path.join(PROJECT_ROOT, "src/app/globals.css"), "utf8");

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrast(a: string, b: string): number {
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (hi + 0.05) / (lo + 0.05);
}

function tokens(block: string): Record<string, string> {
  // Block names mirror the source selector (".dark, .theme-dark" spans two
  // lines in globals.css) — dots are literal, whitespace is flexible.
  const escaped = block.includes(":root")
    ? ":root"
    : block.replace(/\./g, "\\.").replace(/\s+/g, "\\s*");
  const m = CSS.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`));
  if (!m) throw new Error(`palette block ${block} not found`);
  return Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map(([, k, v]) => [k, v]));
}

// 21 CSS blocks = :root (implicit LIGHT + SYSTEM-light base) + the grouped
// dark base (`.dark, .theme-dark`) + 7 curated classes (incl. the wave #60
// emerald-gold) + 12 OfficeFlow pack classes (decision #42); LIGHT/DARK
// presets intentionally have no dedicated class (decision #13).

const BLOCKS = [
  ":root",
  ...[...CSS.matchAll(/(\.dark,\s*\.theme-dark|\.theme-[\w-]+)\s*\{/g)].map((m) => m[1].replace(/\s+/g, " ")),
];
const TEXT_PAIRS: Array<[string, string]> = [
  ["foreground", "background"],
  ["foreground", "card"],
  ["card-foreground", "card"],
  ["popover-foreground", "popover"],
  ["muted-foreground", "background"],
  ["muted-foreground", "card"],
  ["primary-foreground", "primary"],
  ["accent-foreground", "accent"],
  ["secondary-foreground", "secondary"],
  ["sidebar-foreground", "sidebar"],
  ["sidebar-primary-foreground", "sidebar-primary"],
  ["sidebar-accent-foreground", "sidebar-accent"],
  // notice (toast) tokens — decision #13: Sonner richColors read these.
  ["notice-success-text", "notice-success-bg"],
  ["notice-info-text", "notice-info-bg"],
  ["notice-warning-text", "notice-warning-bg"],
  ["notice-error-text", "notice-error-bg"],
];

describe("palette contrast contract (WCAG 2.1 AA)", () => {
  it("globals.css exposes the documented palette blocks", () => {
    expect(BLOCKS).toContain(":root");
    expect(BLOCKS).toContain(".dark, .theme-dark");
    expect(BLOCKS).toContain(".theme-midnight");
    expect(BLOCKS).toContain(".theme-aurora");
    expect(BLOCKS).toContain(".theme-emerald-gold");
    // OfficeFlow pack (decision #42) — all 12 present.
    for (const id of [
      "light", "cream", "rose", "mint", "sand", "warm",
      "dark", "night", "forest", "ocean", "mocha", "neon",
    ]) {
      expect(BLOCKS).toContain(`.theme-of-${id}`);
    }
    expect(BLOCKS).toHaveLength(21);
  });

  for (const block of BLOCKS) {
    describe(block, () => {
      const t = tokens(block);

      it("meets 4.5:1 for every semantic text pair", () => {
        for (const [fg, bg] of TEXT_PAIRS) {
          if (!t[fg] || !t[bg]) continue;
          expect(contrast(t[fg], t[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
        }
      });

      it("meets 4.5:1 for destructive text on card and its button label", () => {
        if (t.destructive && t.card) {
          expect(contrast(t.destructive, t.card), "destructive text on card").toBeGreaterThanOrEqual(4.5);
        }
        if (t["destructive-foreground"] && t.destructive) {
          expect(
            contrast(t["destructive-foreground"], t.destructive),
            "destructive-foreground on destructive"
          ).toBeGreaterThanOrEqual(4.5);
        }
      });

      it("meets 3:1 for every chart series on its card", () => {
        for (let i = 1; i <= 5; i++) {
          const c = t[`chart-${i}`];
          if (!c || !t.card) continue;
          expect(contrast(c, t.card), `chart-${i} on card`).toBeGreaterThanOrEqual(3);
        }
      });
    });
  }

  it("dark palette keeps the audited corrected values", () => {
    const t = tokens(".dark, .theme-dark");
    expect(t.destructive).toBe("#D18079");
    expect(t["destructive-foreground"]).toBe("#2A100D");
    expect(t["chart-3"]).toBe("#628074");
    expect(t.border).toBe("#3F4A47");
  });

  it("color-scheme follows the theme classes for native browser controls", () => {
    expect(CSS).toMatch(/:root\s*\{[^}]*color-scheme:\s*light/);
    expect(CSS).toMatch(/\.dark,\s*\.theme-dark\s*\{[^}]*color-scheme:\s*dark/);
  });
});
