import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Page-heading coverage lock for wave #54 (decision #54, 2026-12-12).
 *
 * The live page sweep on production caught a real accessibility defect: seven
 * dashboard pages rendered their loading/fallback state as a bare skeleton
 * with NO <h1> — a screen-reader user on a slow connection (or anyone during
 * the Turso latency window, documented since #32) landed on an unlabeled page
 * for seconds, and the heading popped in later, shifting layout.
 *
 * The contract: **the page heading exists from the first paint** — every
 * loading / Suspense-fallback / error branch of every dashboard page renders
 * PageHeader (or an explicit <h1>), with the same title the loaded state uses,
 * so exactly one heading is present at any moment.
 *
 * Detection (same grep-shaped rules as scripts/audit-h1-loading-54.py, kept
 * in lockstep on purpose):
 *  - every `return (...)` block of every (dashboard) page must contain
 *    PageHeader or a literal h1 whenever it also contains Skeleton or
 *    EmptyState (loading, Suspense fallback and error branches alike);
 *  - every page must mention its heading source at least once (a page with
 *    neither PageHeader nor <h1> can never satisfy the contract).
 */

const SRC = path.resolve(__dirname, "../../src/app/(dashboard)");

function extractReturnBlocks(src: string): string[] {
  const blocks: string[] = [];
  const re = /return\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    const start = m.index + m[0].length;
    let depth = 1;
    let i = start;
    while (i < src.length && depth > 0) {
      const c = src[i];
      if (c === "(") depth += 1;
      else if (c === ")") depth -= 1;
      i += 1;
    }
    if (depth === 0) blocks.push(src.slice(start, i - 1));
  }
  return blocks;
}

function listPages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? listPages(full) : full.endsWith("page.tsx") ? [full] : [];
  });
}

function listAllTsx(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? listAllTsx(full) : full.endsWith(".tsx") ? [full] : [];
  });
}

describe("page-heading coverage — the heading exists from the first paint (wave #54)", () => {
  // Wave #86 — «ترکیب و ادغام منوها»: merged surfaces render SECTION files;
  // each section IS a first-paint surface (tab bar + its PageHeader), so the
  // scan covers sections too. Redirect stubs render nothing (immediate
  // redirect) — there is no first paint to label, exactly like
  // scripts/audit-h1-loading-54.py's rule after the consolidation.
  const pages = listPages(SRC).filter((f) => {
    const src = readFileSync(f, "utf8");
    return !src.includes("redirect(");
  });
  const sections = listAllTsx(SRC).filter((f) => f.includes(`${path.sep}sections${path.sep}`));
  const surfaces = [...pages, ...sections];

  it("discovers the full dashboard page set (guard against the scan silently going empty)", () => {
    expect(pages.length).toBeGreaterThanOrEqual(13);
    expect(surfaces.length).toBeGreaterThanOrEqual(26);
  });

  it("every page renders a heading in every skeleton/empty branch", () => {
    const offenders: string[] = [];
    for (const file of surfaces) {
      const src = readFileSync(file, "utf8");
      const rel = path.relative(SRC, file);
      const hasHeadingSource = src.includes("PageHeader") || src.includes("<h1");
      if (!hasHeadingSource) {
        offenders.push(`${rel}: never renders a heading at all`);
        continue;
      }
      const bad = extractReturnBlocks(src).filter(
        (block) =>
          (block.includes("Skeleton") || block.includes("EmptyState")) &&
          !block.includes("PageHeader") &&
          !block.includes("<h1"),
      );
      for (const b of bad) {
        offenders.push(`${rel}: skeleton/empty branch without heading — ${b.replace(/\s+/g, " ").slice(0, 100)}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
