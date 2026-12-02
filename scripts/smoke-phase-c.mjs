#!/usr/bin/env node
/**
 * FocusOS — Phase C authenticated smoke on production.
 * Uses the E2E test account (created via the real signup flow) to prove the
 * deployed version contains the Phase C additions:
 *   1) GET /api/focus returns additive `stats` + `recent` fields
 *   2) GET /api/finance?kind=ESTIMATED filter works
 *   3) PATCH settle (status→COMPLETED) moves pending into received/net
 * Credentials come from env only (EMAIL/PASSWORD) — never hardcoded.
 * Usage: BASE_URL=... EMAIL=... PASSWORD=... node scripts/smoke-phase-c.mjs
 */

const BASE = process.env.BASE_URL;
const EMAIL = process.env.EMAIL;
const PASSWORD = process.env.PASSWORD;

if (!BASE || !EMAIL || !PASSWORD) {
  console.error("BASE_URL, EMAIL and PASSWORD env vars are required");
  process.exit(1);
}

let passed = 0;
let failed = 0;
function ok(name, condition, extra = "") {
  if (condition) {
    passed++;
    console.log(`PASS ${name} ${extra}`);
  } else {
    failed++;
    console.error(`FAIL ${name} ${extra}`);
  }
}

let cookie = "";
async function req(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Origin: BASE,
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON */
  }
  return { status: res.status, json };
}

async function main() {
  let res = await req("POST", "/api/auth/login", { email: EMAIL, password: PASSWORD });
  ok("login with E2E test account", res.status === 200, `got ${res.status}`);

  // 1) Phase C additive fields on /api/focus
  res = await req("GET", "/api/focus");
  const stats = res.json?.data?.stats;
  const recent = res.json?.data?.recent;
  ok(
    "focus stats additive fields present (new version live)",
    res.status === 200 &&
      stats &&
      typeof stats.todayMinutes === "number" &&
      typeof stats.weekMinutes === "number" &&
      typeof stats.todayCompletedSessions === "number" &&
      typeof stats.todayAbandonedSessions === "number",
    JSON.stringify(stats ?? null)
  );
  ok("focus recent history is an array", res.status === 200 && Array.isArray(recent), `len=${Array.isArray(recent) ? recent.length : "?"}`);

  // 2) kind filter (Phase C UI calls this server filter)
  res = await req("GET", "/api/finance?kind=ESTIMATED");
  const estRows = res.json?.data?.transactions ?? [];
  ok(
    "finance kind=ESTIMATED filter works",
    res.status === 200 && estRows.every((t) => t.kind === "ESTIMATED"),
    `rows=${estRows.length}`
  );

  // 3) settle: the six-way contract — pending receivables only exist for
  //    kind=ACTUAL income; ESTIMATED/POTENTIAL rows never enter received/net
  //    (documented in src/modules/finance/calc.ts). Ensure a PENDING ACTUAL
  //    income exists in the test account, settle it, verify the exact move.
  res = await req("GET", "/api/finance");
  let pending = (res.json?.data?.transactions ?? []).find(
    (t) => t.status === "PENDING" && (t.kind ?? "ACTUAL") === "ACTUAL"
  );
  if (!pending) {
    res = await req("POST", "/api/finance", {
      type: "INCOME",
      status: "PENDING",
      kind: "ACTUAL",
      amount: 300000,
      category: "تسویهٔ آزمون",
      occurredAt: new Date().toISOString(),
    });
    ok("test PENDING ACTUAL income created", res.status === 200, `got ${res.status}`);
    pending = res.json?.data?.transaction;
  }
  if (pending) {
    res = await req("GET", "/api/finance");
    const before = res.json.data.summary;
    res = await req("PATCH", `/api/finance/${pending.id}`, { status: "COMPLETED" });
    ok("settle PATCH accepted", res.status === 200, `got ${res.status}`);
    res = await req("GET", "/api/finance");
    const after = res.json?.data?.summary;
    const movedReceived = after.receivedRevenue - before.receivedRevenue;
    const movedPending = before.pendingReceivables - after.pendingReceivables;
    ok(
      "settle moves pending → received/net in summary (ACTUAL only)",
      movedReceived === movedPending && movedReceived === pending.amount && after.netProfit === after.receivedRevenue - after.actualExpenses,
      `moved=${movedReceived} pendingBefore=${before.pendingReceivables} pendingAfter=${after.pendingReceivables}`
    );
  } else {
    ok("settle PATCH accepted", false, "could not ensure a PENDING ACTUAL transaction");
  }

  console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("smoke crashed:", e);
  process.exit(1);
});
