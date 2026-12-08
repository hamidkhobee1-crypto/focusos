/**
 * Normalizes the codemod-injected rate limits to the repo's established
 * style (options on their own line, auth first, numeric separators).
 * Handles both withApi(...) and withApi<T>(...) forms and repairs the
 * double-comma artifact from the first pass.
 */
import { readFileSync, writeFileSync, globSync } from "node:fs";

const files = globSync("src/app/api/**/route.ts");

// repair: the first pass appended an extra comma after the options object
const REPAIR = /\},, async/g;
const REPL_REPAIR = "},\n  async";

// plain form: withApi({rateLimit: ...}, auth: true })
const RE_PLAIN = /withApi\(\{rateLimit: \{ max: (\d+), windowMs: (\d+), key: "([^"]+)" \},\s+auth: true \}/g;

// generic-type form: withApi<{ id: string }>({rateLimit: ...}, auth: true })
const RE_TYPED = /withApi<([\s\S]*?)>\(\{rateLimit: \{ max: (\d+), windowMs: (\d+), key: "([^"]+)" \},\s+auth: true \}/g;

function fmtWindowMs(n) {
  return n >= 1000 ? `${n / 1000}_000`.replace(/(\d+)(\d{3})/, "$1_$2") : String(n);
}

function opts(max, windowMs, key) {
  return `{ auth: true, rateLimit: { max: ${max}, windowMs: ${fmtWindowMs(Number(windowMs))}, key: "${key}" } }`;
}

let touched = 0;
for (const file of files) {
  let src = readFileSync(file, "utf8");
  const before = src;
  src = src.replace(REPAIR, REPL_REPAIR);
  for (const m of [...src.matchAll(RE_TYPED)].reverse()) {
    const [, type, max, windowMs, key] = m;
    // no trailing comma: the original `, async` tail already follows
    const replacement = `withApi<${type}>(\n  ${opts(max, windowMs, key)}`;
    src = src.slice(0, m.index) + replacement + src.slice(m.index + m[0].length);
  }
  for (const m of [...src.matchAll(RE_PLAIN)].reverse()) {
    const [, max, windowMs, key] = m;
    const replacement = `withApi(\n  ${opts(max, windowMs, key)}`;
    src = src.slice(0, m.index) + replacement + src.slice(m.index + m[0].length);
  }
  // the replacements above may have re-created double commas — repair last
  src = src.replace(REPAIR, REPL_REPAIR);
  if (src !== before) {
    writeFileSync(file, src);
    touched++;
  }
}
console.log(`normalized ${touched} files`);
