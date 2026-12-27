#!/usr/bin/env node
/**
 * scripts/responsive-audit.mjs — FocusOS wave #75 (owner: «باید تمام بخش
 * ریسپانسیو و قالب مناسب باشد») — a LIVE, honest responsive audit.
 *
 * Visits every dashboard route (plus the guest pages) through a real
 * headless browser (agent-browser CLI) at three device widths — phone 375,
 * tablet 768, desktop 1280 — and measures with the SAME rule a phone uses:
 * document.scrollWidth must never exceed the viewport (horizontal
 * overflow). Offending elements are reported with tag/class so the fix
 * lands on the real culprit, not a guess.
 *
 * Honest contract: every measured route is reported AS MEASURED (including
 * auth redirects and error states); nothing is skipped or assumed. The
 * result is a JSON file + a human table; exit code 1 iff any route overflows.
 *
 * Usage:
 *   node scripts/responsive-audit.mjs [baseUrl] [cookieName=cookieValue] [--out /tmp/report.json]
 * Defaults: baseUrl http://localhost:3000, no cookie (guest audit).
 */

import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const outIdx = argv.indexOf("--out");
const outArg = outIdx >= 0 ? argv.splice(outIdx, 2)[1] : null;
const BASE = argv[0] ?? "http://localhost:3000";
const cookieArg = argv[1] ?? null; // "fos_session=..."

const WIDTHS = JSON.parse(process.env.AUDIT_WIDTHS ?? "[375, 768, 1280]");
const HEIGHT = 812;
const SESSION = "focusos-responsive-audit";

/**
 * Wave #86 — the consolidated surfaces + EVERY tab variant (each tab is a
 * real rendered surface and must be overflow-audited). The pre-consolidation
 * routes (/scoring, /planner, …) are honest redirect stubs now — auditing a
 * redirect is meaningless, so they are replaced by the tab URLs they point
 * at. Guest surfaces unchanged.
 * Wave #90 — «ادغام ایده تا اجرا»: /experiments and /focus are redirect
 * stubs now, replaced by their tab URLs on /ideas and /tasks.
 */
const ROUTES = [
  { path: "/", guest: true, label: "landing" },
  { path: "/login", guest: true, label: "login" },
  { path: "/register", guest: true, label: "register" },
  "/dashboard",
  // Wave 0.27.0-B — the objectives surface joins the funnel head.
  "/objectives",
  "/ideas",
  "/ideas?tab=scoring",
  "/ideas?tab=experiments",
  "/projects",
  "/tasks",
  "/tasks?tab=plan",
  "/tasks?tab=focus",
  "/adaptive",
  "/adaptive?tab=pauses",
  "/agent",
  "/finance",
  "/finance?tab=opportunities",
  // P1-W3 wave 0.32.0 — the customers desk is a real tab surface.
  "/finance?tab=customers",
  "/risks",
  "/risks?tab=decisions",
  "/risks?tab=evidence",
  "/reports",
  "/reports?tab=weekly",
  "/settings",
  "/settings?tab=operational",
  // Wave #84 — the standalone /ai-status page merged into /settings
  // (AiStatusPanel card); the route no longer exists by design.
  "/help",
];

const ab = (args) =>
  execFileSync("agent-browser", [...args, "--session", SESSION], {
    encoding: "utf8",
    timeout: 90_000,
  });

const PROBE = `(() => {
  const vw = window.innerWidth;
  const doc = document.documentElement;
  const overflowX = doc.scrollWidth - vw;
  const offenders = [];
  if (overflowX > 1) {
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (r.width < 24) continue;
      if (r.right > vw + 1 || r.left < -1) {
        offenders.push({
          tag: el.tagName.toLowerCase(),
          cls: String(el.className).slice(0, 110),
          w: Math.round(r.width),
          right: Math.round(r.right),
          left: Math.round(r.left),
        });
        if (offenders.length >= 8) break;
      }
    }
  }
  return JSON.stringify({
    vw,
    scrollWidth: doc.scrollWidth,
    overflowX,
    title: document.title.slice(0, 60),
    pathname: location.pathname,
    offenders,
  });
})()`;

function run() {
  // Fresh session with the audited viewport + optional auth cookie.
  try { ab(["close"]); } catch { /* first run has no session */ }
  ab(["set", "viewport", String(WIDTHS[0]), String(HEIGHT)]);
  // CDP needs an open page to anchor the cookie to a domain — open the base
  // FIRST, then plant the session cookie on that origin.
  ab(["open", `${BASE}/login`]);
  ab(["wait", "--load", "networkidle"]);
  if (cookieArg) {
    const eq = cookieArg.indexOf("=");
    const name = cookieArg.slice(0, eq);
    const value = cookieArg.slice(eq + 1);
    ab(["cookies", "set", name, value]);
    console.error(`[audit] auth cookie "${name}" set (${value.length} chars)`);
  }

  const results = [];
  for (const width of WIDTHS) {
    ab(["set", "viewport", String(width), String(HEIGHT)]);
    for (const route of ROUTES) {
      const rPath = typeof route === "string" ? route : route.path;
      let row = {
        width,
        route: rPath,
        status: "measured",
        scrollWidth: null,
        overflowX: 0,
        offenders: [],
        note: "",
      };
      try {
        ab(["open", `${BASE}${rPath}`]);
        ab(["wait", "--load", "networkidle"]);
        const raw = ab(["eval", PROBE]).trim();
        const jsonLine = raw.split("\n").filter((l) => l.startsWith("{")).pop() ?? raw;
        const probe = JSON.parse(jsonLine);
        row = { ...row, ...probe, status: "measured" };
      } catch (err) {
        row.status = "probe-failed";
        row.note = String(err.message).split("\n")[0].slice(0, 140);
      }
      results.push(row);
      const flag = row.overflowX > 1 ? ` ⚠ OVERFLOW ${row.overflowX}px` : " ✓";
      process.stdout.write(
        `[${width}] ${rPath.padEnd(18)} ${row.status === "measured" ? flag : ` ✗ ${row.note}`}\n`
      );
    }
  }

  try { ab(["close"]); } catch { /* ignore */ }

  const overflowing = results.filter((r) => r.overflowX > 1);
  const failed = results.filter((r) => r.status !== "measured");
  const out = outArg ?? path.join("/tmp", `responsive-audit-${Date.now()}.json`);
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(
    out,
    JSON.stringify(
      {
        base: BASE,
        widths: WIDTHS,
        routesChecked: ROUTES.length,
        measured: results.length,
        overflowingCount: overflowing.length,
        probeFailedCount: failed.length,
        results,
      },
      null,
      2
    )
  );

  console.log(`\n=== SUMMARY ===`);
  console.log(`base: ${BASE}`);
  console.log(`routes: ${ROUTES.length} × widths ${WIDTHS.join("/")} = ${results.length} checks`);
  console.log(`overflowing: ${overflowing.length}  probe-failed: ${failed.length}`);
  console.log(`report: ${out}`);
  for (const r of overflowing) {
    console.log(`⚠ [${r.width}] ${r.route} — ${r.overflowX}px — ${r.offenders.map((o) => `${o.tag}.${o.cls.slice(0, 40)}`).join(" | ")}`);
  }
  process.exitCode = overflowing.length > 0 ? 1 : 0;
}

run();
