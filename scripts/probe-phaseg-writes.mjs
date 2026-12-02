#!/usr/bin/env node
/**
 * Focused probe (Phase G verification) — root-cause the intermittent write-path
 * 500s observed in E2E runs 2/3 on endpoints UNTOUCHED by phase G:
 *   planner item toggle, backup restore idempotency, experiments create+page.
 * Minimal request count, fresh real account, DEBUG_RAW=1 to capture 500 bodies.
 *   BASE_URL=https://focusos... node scripts/probe-phaseg-writes.mjs
 */
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const ORIGIN = BASE;
const STAMP = Date.now();
const EMAIL = `probe-g-${STAMP}@focusos.test`;
const PASS = "Pr0be-G-1404!";

let passed = 0, failed = 0;
const ok = (name, cond, extra = "") => {
  if (cond) { passed++; console.log(`PASS ${name} ${extra}`); }
  else { failed++; console.error(`FAIL ${name} ${extra}`); }
};

function client() {
  let cookie = "";
  return {
    async req(method, path, body) {
      const res = await fetch(`${BASE}${path}`, {
        method,
        headers: { "Content-Type": "application/json", Origin: ORIGIN, ...(cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "manual",
      });
      if (process.env.DEBUG_RAW) {
        const clone = res.clone();
        const text = await clone.text().catch(() => "");
        console.log(`  [raw] ${method} ${path} → ${res.status} ${text.slice(0, 300)}`);
      }
      const sc = res.headers.get("set-cookie");
      if (sc) cookie = sc.split(";")[0];
      let json = null;
      try { json = await res.json(); } catch {}
      return { status: res.status, json };
    },
  };
}

const user = client();

async function main() {
  let res = await user.req("POST", "/api/auth/register", { name: "Probe G", email: EMAIL, password: PASS });
  ok("register", res.status === 200, `got ${res.status}`);

  res = await user.req("POST", "/api/projects", { title: "پروژه پروب" });
  ok("project create", res.status === 200, `got ${res.status}`);
  const projectId = res.json?.data?.project?.id;

  res = await user.req("POST", "/api/tasks", { projectId, title: "وظیفهٔ پروب", estimatedMinutes: 30 });
  ok("task create", res.status === 200, `got ${res.status}`);

  // Flow 1: planner generate → toggle (failed in run 3)
  res = await user.req("POST", "/api/planner/generate", { replacePending: true });
  ok("plan generated", res.json?.data?.plan?.items?.length >= 1, `items=${res.json?.data?.plan?.items?.length}`);
  const item = res.json?.data?.plan?.items?.[0];
  for (let attempt = 1; attempt <= 3; attempt++) {
    res = await user.req("PATCH", `/api/planner/items/${item.id}`, { done: true });
    console.log(`  attempt ${attempt}: PATCH planner item → ${res.status}`);
    if (res.status === 200) break;
    await new Promise((r) => setTimeout(r, 3000));
  }
  ok("plan item toggled (3 attempts max)", res.json?.data?.item?.done === true, `last=${res.status}`);

  // Flow 2: backup export → restore idempotency (failed in runs 2/3)
  res = await user.req("GET", "/api/backups/export");
  ok("export ok", res.status === 200, `got ${res.status}`);
  const backup = res.json;
  for (let attempt = 1; attempt <= 3; attempt++) {
    res = await user.req("POST", "/api/backups/restore", { data: backup });
    console.log(`  attempt ${attempt}: restore → ${res.status}`);
    if (res.status === 200) break;
    await new Promise((r) => setTimeout(r, 3000));
  }
  ok("restore idempotent (3 attempts max)", res.json?.data && Object.values(res.json.data.restored).every((n) => n === 0), `last=${res.status}`);

  // Flow 3: experiments create + paged stats (500 in run 2)
  for (let attempt = 1; attempt <= 3; attempt++) {
    res = await user.req("POST", "/api/experiments", {
      title: "آزمایش پروب", hypothesis: "فرضیهٔ پروب", method: "روش پروب",
      metricTarget: "۱۰", status: "RUNNING", projectId,
    });
    console.log(`  attempt ${attempt}: experiment create → ${res.status}`);
    if (res.status === 200) break;
    await new Promise((r) => setTimeout(r, 3000));
  }
  ok("experiment create (3 attempts max)", res.status === 200, `last=${res.status}`);
  res = await user.req("GET", "/api/experiments?page=1&pageSize=1");
  ok(
    "experiments paged + stats honest",
    res.json?.data?.page === 1 && res.json?.data?.stats?.running >= 1,
    JSON.stringify(res.json?.data?.stats)
  );

  console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => { console.error("probe crashed:", e); process.exit(1); });
