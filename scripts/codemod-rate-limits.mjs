/**
 * Codemod: add rate limits to every mutation endpoint that lacks one.
 * Decision #37 — audit finding: 44 mutation routes ran unlimited while lighter
 * AI endpoints were capped; backups/restore (the heaviest destructive write)
 * was unlimited too.
 *
 * Rules:
 *  - backups/restore            → 3 per 5 minutes (restore preset)
 *  - planner/generate           → 10 per minute (engine preset)
 *  - every other mutation       → 60 per minute (write preset)
 *  - key derived from path family: segments minus `api`, `route.ts`, `[...]`
 *  - NEVER touches GET/HEAD exports (reads stay unlimited, per Phase F/G
 *    pagination contract and to keep integration tests hammering lists).
 *
 * Idempotent: skips options objects that already contain `rateLimit:`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { globSync } from "node:fs";

const files = globSync("src/app/api/**/route.ts");

const MUTATION_RE =
  /export\s+(?:const|async\s+function)\s+(POST|PATCH|PUT|DELETE)\b/g;

function presetFor(path) {
  if (path.includes("backups/restore")) return { max: 3, windowMs: 300_000 };
  if (path.includes("planner/generate")) return { max: 10, windowMs: 60_000 };
  return { max: 60, windowMs: 60_000 };
}

function keyFor(path) {
  return path
    .replace(/^src\/app\/api\//, "")
    .replace(/\/route\.ts$/, "")
    .split("/")
    .filter((seg) => !seg.startsWith("["))
    .join("-");
}

/** Find the first withApi<...>( call at/after `from` and insert into its options. */
const WITHAPI_RE = /withApi\s*(?:<[\s\S]*?>)?\s*\(/g;
function insertRateLimit(src, from, path) {
  WITHAPI_RE.lastIndex = from;
  const m2 = WITHAPI_RE.exec(src);
  if (!m2) return { src, changed: false, reason: "no withApi" };
  const callOpen = m2.index + m2[0].length;
  const open = src.indexOf("{", callOpen);
  if (open === -1) return { src, changed: false, reason: "no options object" };
  // find matching close brace of the options object
  let depth = 0;
  let i = open;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  const options = src.slice(open, i + 1);
  if (options.includes("rateLimit")) return { src, changed: false, reason: "already limited" };
  const { max, windowMs } = presetFor(path);
  const key = keyFor(path);
  const injection = `rateLimit: { max: ${max}, windowMs: ${windowMs}, key: "${key}" }, `;
  return {
    src: src.slice(0, open + 1) + injection + src.slice(open + 1),
    changed: true,
    reason: `injected ${max}/${windowMs / 1000}s key=${key}`,
  };
}

let touched = 0;
const report = [];
for (const file of files) {
  let src = readFileSync(file, "utf8");
  let fileChanged = false;
  const notes = [];
  // Process in REVERSE so earlier match indices stay valid after insertions.
  const matches = [...src.matchAll(MUTATION_RE)].reverse();
  for (const m of matches) {
    const res = insertRateLimit(src, m.index, file);
    if (res.changed) {
      src = res.src;
      fileChanged = true;
      notes.push(`${m[1]}: ${res.reason}`);
    } else if (res.reason !== "already limited") {
      notes.push(`${m[1]}: SKIPPED (${res.reason})`);
    }
  }
  if (fileChanged) {
    writeFileSync(file, src);
    touched++;
    report.push(`${file}\n  ${notes.join("\n  ")}`);
  }
}
console.log(`files touched: ${touched}/${files.length}`);
console.log(report.join("\n") || "(nothing to do)");
