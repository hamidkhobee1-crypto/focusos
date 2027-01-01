import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Neutral professional sidebar lock (decision #61) — owner feedback:
 * «منو کناری … حرفه‌ای‌تر و مشخص‌تر کن و رنگی نباشد ولی واکنشگرا و زیباتر
 * باشد» + «سازنده: Dr.Hamid در وسط و مشخص نیست». These source contracts
 * pin the redesign so silent drift is impossible (same self-guard pattern
 * as attribution.test.ts):
 *  1. NO per-group color system anywhere — GROUP_TONES is deleted; the
 *     nav (sidebar + command palette) is monochrome via semantic tokens.
 *  2. Menu typography/geometry: 15px semibold (tracking-tight) labels on 44px
 *     rows, 12px group headers, compact rows 44px — readable sizes, never the
 *     old 13px/10px whisper scale. (Wave 0.42.0 — owner feedback «فونت منو
 *     کناری باید بزرگتر و حرفه‌ای‌تر باشد»: labels grew 14px → 15px semibold,
 *     rows 40px → 44px, group headers 11px → 12px, icon tiles 28px → 32px
 *     with 18px glyphs, and every group got a real full-token hairline.)
 *  3. Reactive affordances: transition-all + press scale + focus rings on
 *     links, hover feedback on group headers, animated chevrons.
 *  4. Active state is neutral emphasis: inverted tile (bg-foreground →
 *     text-background) + soft row tint + logical-start bar — never a hue.
 *  5. Creator attribution is the LAST sidebar element (below the user
 *     card), a bordered signature card with the visible label «سازنده:»
 *     and a 12px bold name; compact rail keeps a centered semibold name.
 *  6. The mobile sheet hides the duplicate radix close button and the
 *     sidebar body fills the sheet via flex-1 (attribution reachable at
 *     the bottom on mobile).
 *  7. The icon-tile DOM contract (span.grid.rounded-md per link) survives
 *     for the production smoke (scripts/smoke-decision-53.sh check M7).
 */

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("sidebar neutral redesign (decision #61)", () => {
  const navGroups = read("src/components/shared/nav-groups.ts");
  const shell = read("src/components/shared/app-shell.tsx");
  const palette = read("src/components/shared/command-palette.tsx");

  it("nav-groups carries no tone field and no GROUP_TONES export", () => {
    expect(navGroups).not.toContain("GROUP_TONES:");
    expect(navGroups).not.toContain("tone:");
    expect(navGroups).not.toContain("group.tone");
  });

  it("nav color system is gone — zero palette-family utilities in nav sources", () => {
    // The old GROUP_TONES taught emerald/amber/rose/violet/sky into Tailwind.
    for (const hue of [
      "emerald-",
      "amber-",
      "rose-",
      "violet-",
      "sky-",
    ]) {
      expect(navGroups, `nav-groups ${hue}`).not.toContain(hue);
    }
    // app-shell still colors NON-nav surfaces (skip link, bottom nav use the
    // semantic --primary token which is theme-driven, not a fixed hue), so
    // only fixed-hue utilities are banned here.
    for (const hue of ["emerald-", "amber-", "rose-", "violet-", "sky-"]) {
      expect(shell, `app-shell ${hue}`).not.toContain(hue);
    }
  });

  it("menu typography: 15px labels on 44px rows, 12px group headers (wave 0.42.0)", () => {
    expect(shell).toContain('"group relative flex h-11 items-center gap-3 rounded-lg px-2.5 text-[15px] font-semibold tracking-tight');
    expect(shell).toContain("text-xs font-bold tracking-wider text-muted-foreground");
    expect(shell).toContain('compact && "justify-center px-0"');
    // The old small type must not return on nav rows.
    expect(shell).not.toContain('h-9 items-center gap-2.5');
    expect(shell).not.toContain("text-[13px] font-medium transition-colors");
    // Wave 0.42.0 negatives — the pre-0.42.0 row/header scale must not return.
    expect(shell).not.toContain("h-10 items-center gap-2.5");
    expect(shell).not.toContain("text-[11px] font-semibold tracking-wide");
  });

  it("active state is neutral emphasis, never a hue", () => {
    expect(shell).toContain('bg-foreground/[0.07] font-semibold text-foreground');
    expect(shell).toContain('"bg-foreground text-background shadow-sm"');
    expect(shell).toContain('"absolute inset-y-[7px] start-0 w-[3px] rounded-full bg-foreground/80"');
    // The colored active row is gone.
    expect(shell).not.toContain("bg-primary/10 font-semibold text-primary");
  });

  it("reactive affordances: transitions, press scale, focus rings, hover headers", () => {
    expect(shell).toContain("transition-all duration-150 active:scale-[0.99] focus-visible:ring-2");
    expect(shell).toContain("hover:bg-foreground/[0.04] focus-visible:ring-2");
    expect(shell).toContain("group-hover/g:text-foreground");
    expect(shell).toContain("transition-transform duration-200");
  });

  it("icon-tile DOM contract survives (span.grid.rounded-md per link — smoke M7), upgraded to 32px tiles with 18px glyphs", () => {
    expect(shell).toContain('"grid size-8 shrink-0 place-items-center rounded-md');
    expect(shell).toContain('size-[18px]" strokeWidth={1.9}');
    expect(shell).toContain('compact && "size-9"');
    // The pre-0.42.0 smaller tile must not return.
    expect(shell).not.toContain("size-7 shrink-0");
    expect(shell).toContain('aria-label="ناوبری اصلی"');
  });

  it("professional group hairlines: full sidebar-border token with breathing room (wave 0.42.0)", () => {
    expect(shell).toContain('mt-3 border-t border-sidebar-border pt-3');
    // The old faint 60%-alpha separator must not return.
    expect(shell).not.toContain("border-sidebar-border/60");
  });

  it("creator attribution: visible signature card as the LAST sidebar element", () => {
    expect(shell).toContain("سازنده:");
    expect(shell).toContain("ساختهٔ"); // attribution.test.ts contract
    expect(shell).toContain("Dr.Hamid");
    // Below the user card: the attribution block appears after the email row.
    // (Search AFTER the marker — «سازنده:» also appears in the doc comment.)
    const userEmailIdx = shell.indexOf('user?.email ?? ""');
    const attributionIdx = shell.indexOf("سازنده:", userEmailIdx);
    expect(userEmailIdx).toBeGreaterThan(-1);
    expect(attributionIdx).toBeGreaterThan(userEmailIdx);
    // Readable scale: 12px bold name + 11px label (never 10px again).
    expect(shell).toContain('text-[12px] font-bold leading-4 text-foreground');
    expect(shell).not.toContain("text-[10px] leading-4 text-muted-foreground");
    // Compact rail: centered semibold name.
    expect(shell).toContain('text-center text-[11px] font-semibold leading-4 text-foreground/80');
  });

  it("mobile sheet: duplicate radix close hidden, sidebar body fills the sheet", () => {
    expect(shell).toContain("[&>button]:hidden");
    expect(shell).toContain('className="min-h-0 flex-1"');
    expect(shell).not.toContain("h-[calc(100%-4rem)]");
  });

  it("command palette is monochrome too — no tone import, no dot span", () => {
    expect(palette).not.toContain("GROUP_TONES");
    expect(palette).not.toContain("tone.dot");
  });

  it("group markers in compact rail are uniform neutral dots", () => {
    expect(shell).toContain('bg-foreground/30');
    expect(shell).not.toContain("tone.dot");
  });
});
