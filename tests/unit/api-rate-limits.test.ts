import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Rate-limit coverage pin (decision #37): EVERY mutation endpoint
 * (POST/PATCH/PUT/DELETE) must declare a `rateLimit` in its withApi options.
 * Before this pin, 44 of 57 mutation routes ran unlimited while lighter AI
 * endpoints were capped — backups/restore, the heaviest destructive write in
 * the app, was among the unlimited ones. The wall must never silently erode:
 * a new mutation route without a rateLimit fails this test at CI time.
 *
 * Self-protection guards (the contract must never rot into a tautology):
 *  - the scan must find a real minimum of mutation exports (a broken glob
 *    must not silently pass)
 *  - the special heavy routes (restore, planner generation) must keep their
 *    stricter-than-write ceilings, not merely "a" limit
 *  - read-only routes (GET-only) are asserted to exist, so the matcher
 *    itself is proven live
 */

const API_ROOT = "src/app/api";
const MUTATION_RE =
  /export\s+(?:const|async\s+function)\s+(POST|PATCH|PUT|DELETE)\b/g;
const WITHAPI_RE = /withApi\s*(?:<[\s\S]*?>)?\s*\(/g;

/** Below this the scan is considered broken (decision #37 found 57 routes). */
const MIN_MUTATIONS = 50;
const MIN_ROUTES = 60;

function optionsAfter(src: string, from: number): string | null {
  WITHAPI_RE.lastIndex = from;
  const m = WITHAPI_RE.exec(src);
  if (!m) return null;
  const open = src.indexOf("{", m.index + m[0].length);
  if (open === -1) return null;
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  return null;
}

function walk(dir: string): string[] {
  const out: string[] = [];
  const entries = readDirSafe(dir);
  for (const entry of entries) {
    if (entry.isDirectory()) out.push(...walk(entry.path));
    else if (entry.name === "route.ts") out.push(entry.path);
  }
  return out;
}

function readDirSafe(dir: string): Array<{ name: string; path: string; isDirectory: () => boolean }> {
  return readdirSync(dir).map((name) => {
    const path = join(dir, name);
    return { name, path, isDirectory: () => statSync(path).isDirectory() };
  });
}

describe("rate-limit coverage pin (decision #37)", () => {
  const routeFiles = walk(join(process.cwd(), API_ROOT));
  const mutations: Array<{ file: string; method: string; options: string }> = [];
  let getOnlyRoutes = 0;

  for (const file of routeFiles) {
    const src = readFileSync(file, "utf8");
    let hasMutation = false;
    for (const m of src.matchAll(MUTATION_RE)) {
      hasMutation = true;
      const options = optionsAfter(src, m.index);
      expect(options, `${file} ${m[1]} has no withApi options`).not.toBeNull();
      mutations.push({ file, method: m[1], options: options as string });
    }
    if (!hasMutation) getOnlyRoutes++;
  }

  it("scan finds a realistic number of routes and mutations", () => {
    expect(routeFiles.length).toBeGreaterThanOrEqual(MIN_ROUTES);
    expect(mutations.length).toBeGreaterThanOrEqual(MIN_MUTATIONS);
    expect(getOnlyRoutes).toBeGreaterThanOrEqual(1); // /api/health proves the matcher sees read-only routes
  });

  it("every mutation export declares a rateLimit", () => {
    const missing = mutations.filter((m) => !m.options.includes("rateLimit"));
    expect(
      missing.map((m) => `${m.file} ${m.method}`),
      `mutation endpoints without rate limits: ${missing.map((m) => `${m.file} ${m.method}`).join(", ")}`
    ).toEqual([]);
  });

  it("heaviest destructive write (backup restore) stays stricter than ordinary writes", () => {
    const found = mutations.find((m) => m.file.includes("backups") && m.file.includes("restore"));
    expect(found).toBeDefined();
    // numeric separators (300_000) are part of the source format — strip them
    const num = (opts: string, name: string) =>
      Number(opts.match(new RegExp(`${name}:\\s*([\\d_]+)`))?.[1]?.replaceAll("_", "") ?? "0");
    const max = num((found as { options: string }).options, "max");
    const windowMs = num((found as { options: string }).options, "windowMs");
    // stricter than the 60/min write preset: at most 3 per 5 minutes
    expect(max).toBeLessThanOrEqual(3);
    expect(windowMs).toBeGreaterThanOrEqual(300_000);
  });

  it("planner generation (engine run) stays below the ordinary write ceiling", () => {
    const found = mutations.find((m) => m.file.includes("planner") && m.file.includes("generate"));
    expect(found).toBeDefined();
    const num = (opts: string, name: string) =>
      Number(opts.match(new RegExp(`${name}:\\s*([\\d_]+)`))?.[1]?.replaceAll("_", "") ?? "0");
    expect(num((found as { options: string }).options, "max")).toBeLessThanOrEqual(10);
  });
});
