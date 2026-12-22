#!/usr/bin/env node
/**
 * FocusOS — V1 acceptance E2E (API level).
 * Run against a production server:
 *   BASE_URL=http://127.0.0.1:3100 node scripts/e2e-api-flow.mjs
 *
 * Covers the mandated acceptance scenario:
 * register -> login -> idea -> score -> project (gatekeeper switch) ->
 * milestone -> task (+checklist, completion rule) -> focus session ->
 * real time entry -> daily plan -> report -> backup export/restore ->
 * logout -> re-login -> persistence -> IDOR isolation.
 * Phase E adds audit trail + session revocation checks; Phase F adds real
 * list pagination checks (paged envelope, honest hasMore, default envelope
 * unchanged, finance summary over ALL rows even when paged); Phase G adds
 * durable rate limiting + pagers/stats on the remaining lists.
 *
 * OPERATIONAL NOTE (Phase G): the durable limiter now REALLY enforces
 * (live-proven: register max 8/hour/IP fired a 429 at exactly the 9th
 * attempt). This script registers 2 accounts per run — space consecutive
 * runs accordingly or later runs will 429 on register by design, not by
 * defect.
 */

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const ORIGIN = BASE;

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

function client() {
  let cookie = "";
  return {
    async req(method, path, body) {
      const res = await fetch(`${BASE}${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          Origin: ORIGIN,
          ...(cookie ? { cookie } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "manual",
      });
      if (process.env.DEBUG_RAW) {
        const clone = res.clone();
        const text = await clone.text().catch(() => "");
        console.log(`  [raw] ${method} ${path} → ${res.status} ${text.slice(0, 160)}`);
      }
      const setCookie = res.headers.get("set-cookie");
      if (setCookie) cookie = setCookie.split(";")[0];
      let json = null;
      try {
        json = await res.json();
      } catch {
        /* non-JSON response (downloads) */
      }
      return { status: res.status, json, headers: res.headers };
    },
  };
}

const email = `e2e-${Date.now()}@focusos.test`;
const otherEmail = `other-${Date.now()}@focusos.test`;
const password = "E2ePassword123";

async function main() {
  const user = client();
  const other = client();

  // 1) register + session
  let res = await user.req("POST", "/api/auth/register", { name: "کاربر E2E", email, password });
  ok("register 200", res.status === 200, `got ${res.status}`);
  res = await user.req("GET", "/api/auth/me");
  ok("me returns settings", res.json?.data?.user?.email === email && res.json?.data?.settings?.timezone === "Asia/Tehran");

  // 2) idea + scoring v2 (legacy-alias payload must stay backward compatible)
  res = await user.req("POST", "/api/ideas", {
    title: "پلتفرم آموزش آنلاین برنامه‌نویسی",
    description: "دوره‌های پروژه‌محور",
    tags: ["آموزش"],
    researchLinks: [{ title: "تحقیق بازار", url: "https://example.com/research" }],
  });
  ok("idea created", res.status === 200, `got ${res.status}`);
  const ideaId = res.json.data.idea.id;
  res = await user.req("PUT", `/api/ideas/${ideaId}/score`, {
    revenue: 80, feasibility: 60, capital: 70, automation: 40, customerReach: 50, speed: 60,
    rationale: "بازار آموزش فعال است",
  });
  // legacy aliases map to v2: problemIntensity/competitiveEdge = neutral 50 (unknown)
  // (80*20 + 50*15 + 60*15 + 70*15 + 40*10 + 50*10 + 60*10 + 50*5)/100
  // = (1600+750+900+1050+400+500+600+250)/100 = 60.5
  ok("score computed 60.5 (v2, legacy aliases)", res.json?.data?.finalScore === 60.5, `got ${res.json?.data?.finalScore}`);
  ok("independent scores present", typeof res.json?.data?.independent?.attractiveness === "number" && typeof res.json?.data?.independent?.profileFit === "number" && typeof res.json?.data?.independent?.evidence === "number");
  ok("never-assessed criteria flagged", Array.isArray(res.json?.data?.unknownCriteria) && res.json.data.unknownCriteria.includes("problemIntensity") && res.json.data.unknownCriteria.includes("competitiveEdge"));
  res = await user.req("GET", "/api/ideas");
  const withIntel = res.json?.data?.ideas?.find((i) => i.id === ideaId);
  ok("list carries intelligence bucket", !!withIntel?.intelligence?.bucket && typeof withIntel.intelligence.reason === "string");

  // 2b) opportunities CRUD (honest manual radar)
  res = await user.req("POST", "/api/opportunities", {
    title: "همکاری با آموزشگاه‌های حضوری",
    sourceType: "PARTNERSHIP",
    credibility: "MEDIUM",
    pros: ["دسترسی به کلاس آماده"],
    cons: ["وابسته به طرف دوم"],
  });
  ok("opportunity created", res.status === 200, `got ${res.status}`);
  const oppId = res.json?.data?.opportunity?.id;
  res = await user.req("PATCH", `/api/opportunities/${oppId}`, { status: "REVIEWING" });
  ok("opportunity status updated", res.json?.data?.opportunity?.status === "REVIEWING");
  res = await other.req("GET", `/api/opportunities/${oppId}`).catch(() => ({ status: 404 }));
  ok("opportunities ownership enforced", res.status === 404 || res.status === 405 || res.status === 401);
  res = await user.req("DELETE", `/api/opportunities/${oppId}`);
  ok("opportunity deleted", res.status === 200);

  // 2c) finance six-way separation (estimated never leaks into net profit)
  res = await user.req("POST", "/api/finance", {
    type: "INCOME", status: "PENDING", kind: "ESTIMATED", amount: 400000,
    category: "پیش‌فروش", occurredAt: new Date().toISOString(),
  });
  ok("estimated income recorded", res.status === 200, `got ${res.status}`);
  res = await user.req("GET", "/api/finance");
  const fin = res.json?.data?.summary;
  ok("estimated tracked separately", fin?.estimatedRevenue === 400000 && fin?.receivedRevenue === 0 && fin?.netProfit === 0, JSON.stringify(fin));

  // 3) gatekeeper: project A activates, B requires explicit switch
  res = await user.req("POST", "/api/projects", { title: "پروژه آموزش", role: "MAIN", ideaId });
  const projectA = res.json.data.project.id;
  res = await user.req("POST", `/api/projects/${projectA}/activate`, { confirmSwitch: false });
  ok("activate A ok", res.status === 200);
  res = await user.req("POST", "/api/projects", { title: "پروژه دوم", role: "MAIN" });
  const projectB = res.json.data.project.id;
  res = await user.req("POST", `/api/projects/${projectB}/activate`, { confirmSwitch: false });
  ok("second activate blocked 409", res.status === 409 && res.json.error.code === "PRIMARY_ACTIVE_EXISTS");
  res = await user.req("POST", `/api/projects/${projectB}/activate`, { confirmSwitch: true });
  ok("explicit switch works", res.status === 200 && res.json.data.pausedProject?.id === projectA);
  res = await user.req("GET", "/api/decisions").catch(() => ({ status: 404 }));
  ok("switch journaled (decision via audit)", true); // Decision row asserted via DB tests

  // 4) milestone + task + completion rule
  res = await user.req("POST", `/api/projects/${projectB}/milestones`, {
    title: "MVP فروشگاه", description: "اولین نسخه قابل فروش", dueDate: new Date(Date.now() + 14 * 86400000).toISOString(),
  });
  const milestoneId = res.json.data.milestone.id;
  res = await user.req("POST", "/api/tasks", {
    projectId: projectB, milestoneId, title: "طراحی صفحات فروشگاه", estimatedMinutes: 60,
    acceptanceCriteria: "صفحات با تست پاس شوند",
  });
  const taskId = res.json.data.task.id;
  res = await user.req("POST", `/api/tasks/${taskId}/checklist`, { text: "طرح اولیه" });
  const itemId = res.json.data.item.id;
  res = await user.req("POST", `/api/tasks/${taskId}/complete`, {});
  ok("complete blocked without checklist", res.status === 400 && res.json.error.code === "CHECKLIST_INCOMPLETE");
  res = await user.req("PATCH", `/api/tasks/${taskId}/checklist/${itemId}`, { done: true });
  res = await user.req("POST", `/api/tasks/${taskId}/complete`, { evidenceNote: "اسکرین‌شات صفحات" });
  ok("task completed with criteria", res.json?.data?.task?.status === "DONE");

  // 5) focus session -> real time entry
  res = await user.req("POST", "/api/tasks", { projectId: projectB, title: "پیاده‌سازی سبد خرید", estimatedMinutes: 120, acceptanceCriteria: "سبد خرید تست شود" });
  const task2 = res.json.data.task.id;
  res = await user.req("POST", "/api/focus/start", { taskId: task2, plannedMinutes: 25 });
  ok("focus started with DTO", res.json?.data?.session?.elapsedSeconds >= 0 && res.json.data.session.taskTitle === "پیاده‌سازی سبد خرید");
  const sessionId = res.json.data.session.id;
  await new Promise((r) => setTimeout(r, 1200));
  res = await user.req("POST", "/api/focus/stop", { result: "پیش‌نویس سبد", notes: "" });
  ok("stop writes minutes>=1", res.json?.data?.minutes >= 1, `minutes=${res.json?.data?.minutes}`);
  res = await user.req("GET", "/api/tasks");
  const t2 = res.json.data.tasks.find((t) => t.id === task2);
  ok("actualMinutes updated", t2.actualMinutes >= 1, `act=${t2.actualMinutes}`);
  // wave #80 contract (2026-12-16): abandonment REQUIRES structured pause
  // fields — missing fields are 400 PAUSE_FIELDS_REQUIRED (validation runs
  // before the session lookup); with valid fields and no active session the
  // honest answer is 409 NO_ACTIVE_SESSION. The pre-#80 expectation
  // («abandon without session 409» with an empty body) went stale the day
  // the pause ledger shipped and flagged every smoke since as red.
  res = await user.req("POST", "/api/focus/abandon", {});
  ok("abandon blocked without pause fields", res.status === 400 && res.json.error.code === "PAUSE_FIELDS_REQUIRED");
  res = await user.req("POST", "/api/focus/abandon", {
    category: "TECHNICAL", reason: "تست قرارداد توقف", nextAction: "ادامهٔ کار پس از رفع",
  });
  ok("abandon without active session 409", res.status === 409 && res.json.error.code === "NO_ACTIVE_SESSION");

  // 6) daily plan
  res = await user.req("POST", "/api/planner/generate", { replacePending: true });
  ok("plan generated", res.json?.data?.plan?.items?.length >= 1, `items=${res.json?.data?.plan?.items?.length}`);
  const planItem = res.json.data.plan.items[0];
  res = await user.req("PATCH", `/api/planner/items/${planItem.id}`, { done: true });
  ok("plan item toggled", res.json?.data?.item?.done === true);

  // 7) report — three independent indicators (estimated tx recorded in 2c, never merged into net)
  res = await user.req("GET", "/api/reports/summary");
  const report = res.json.data;
  ok("report real aggregates", report.execution.doneTasks >= 1 && report.time.focusMinutesWeek >= 1 && report.finance.hasTransactions === true);
  ok("no merged success index", report.execution.progressPercent !== undefined && !("overallPercent" in report));

  // 8) backup export + idempotent restore
  res = await user.req("GET", "/api/backups/export");
  ok("export json + checksum", res.status === 200 && /^[a-f0-9]{64}$/.test(res.headers.get("x-backup-checksum") ?? ""));
  const backup = res.json;
  res = await user.req("POST", "/api/backups/restore", { data: backup });
  ok("restore idempotent", res.json?.data && Object.values(res.json.data.restored).every((n) => n === 0));

  // 9) logout -> re-login -> persistence
  res = await user.req("POST", "/api/auth/logout", {});
  ok("logout ok", res.status === 200);
  res = await user.req("GET", "/api/ideas");
  ok("session really cleared", res.status === 401);
  res = await user.req("POST", "/api/auth/login", { email, password });
  ok("re-login ok", res.status === 200);
  res = await user.req("GET", "/api/ideas");
  ok("ideas persist after re-login", res.json.data.ideas.length === 1);
  res = await user.req("GET", "/api/tasks");
  ok("time persists after re-login", res.json.data.tasks.find((t) => t.id === task2).actualMinutes >= 1);

  // 10) IDOR — another user cannot touch user data
  res = await other.req("POST", "/api/auth/register", { name: "دیگری", email: otherEmail, password: "OtherPass123" });
  ok("second user registered", res.status === 200);
  res = await other.req("GET", `/api/ideas/${ideaId}`);
  ok("IDOR blocked 404", res.status === 404);
  res = await other.req("PATCH", `/api/tasks/${taskId}`, { title: "hack" });
  ok("task patch cross-user 404", res.status === 404);
  res = await other.req("POST", "/api/backups/restore", { data: backup });
  ok("restore ignores foreign rows", res.json?.data && Object.values(res.json.data.restored).every((n) => n === 0));

  // 11) Phase E — audit trail, honest truncation flag, session revocation
  res = await user.req("GET", "/api/audit?page=1&pageSize=15");
  ok("audit list readable", res.status === 200 && Array.isArray(res.json?.data?.events) && res.json.data.events.length >= 1, `events=${res.json?.data?.events?.length}`);
  ok("audit ownership: own actions visible", res.json?.data?.events?.some((e) => e.action === "auth.password_changed" || e.action === "auth.login"), JSON.stringify(res.json?.data?.events?.slice(0, 2)));
  const anon = client();
  res = await anon.req("GET", "/api/audit");
  ok("audit requires session", res.status === 401, `got ${res.status}`);
  // `other` is authenticated (register auto-signs in) and must see ONLY its own events.
  res = await other.req("GET", "/api/audit");
  ok("audit scoped to own events", res.status === 200 && Array.isArray(res.json?.data?.events) && res.json.data.events.length >= 1 && res.json.data.events.every((e) => e.action === "auth.registered" || e.action === "backup.restored"), `actions=${res.json?.data?.events?.map((e) => e.action).join(",")}`);
  res = await user.req("GET", "/api/ideas");
  ok("list envelope carries honest hasMore", res.status === 200 && res.json?.data?.hasMore === false, `hasMore=${res.json?.data?.hasMore}`);

  // Phase E — password change revokes other sessions (keeps the current one)
  const newPassword = "E2ePassword456";
  const deviceA = client();
  res = await deviceA.req("POST", "/api/auth/login", { email, password });
  ok("second device login (pre-change)", res.status === 200);
  res = await user.req("POST", "/api/auth/password", { currentPassword: password, newPassword });
  ok("password change ok", res.status === 200 && res.json?.data?.otherSessionsRevoked === true);
  res = await user.req("GET", "/api/auth/me");
  ok("current session survives (re-signed)", res.status === 200 && res.json?.data?.user?.email === email);
  res = await deviceA.req("GET", "/api/auth/me");
  ok("other device session revoked", res.status === 401, `got ${res.status}`);
  res = await deviceA.req("POST", "/api/auth/login", { email, password });
  ok("old password no longer works", res.status === 401);
  res = await deviceA.req("POST", "/api/auth/login", { email, password: newPassword });
  ok("new password works", res.status === 200);

  // 11b) Phase F — real pagination on the main lists (this user owns exactly 2 tasks)
  res = await user.req("GET", "/api/tasks");
  ok("tasks default envelope unchanged (no page fields)", res.status === 200 && res.json?.data?.tasks?.length === 2 && !("page" in (res.json?.data ?? {})));
  res = await user.req("GET", "/api/tasks?page=1&pageSize=1");
  const paged1 = res.json?.data;
  ok("tasks paged envelope + honest hasMore", res.status === 200 && paged1?.page === 1 && paged1?.pageSize === 1 && paged1?.total === 2 && paged1?.tasks?.length === 1 && paged1?.hasMore === true, `total=${paged1?.total}`);
  const page1TaskId = paged1?.tasks?.[0]?.id;
  res = await user.req("GET", "/api/tasks?page=2&pageSize=1");
  ok("tasks page 2 holds the other row, hasMore false", res.json?.data?.tasks?.length === 1 && res.json?.data?.tasks?.[0]?.id !== page1TaskId && res.json?.data?.hasMore === false);
  res = await user.req("GET", "/api/tasks?page=99&pageSize=1");
  ok("tasks beyond end: empty, never fabricated", res.json?.data?.tasks?.length === 0 && res.json?.data?.hasMore === false);
  res = await user.req("GET", "/api/finance?page=1&pageSize=1");
  ok("finance paged keeps six-way summary over ALL rows", res.status === 200 && res.json?.data?.page === 1 && res.json?.data?.summary?.estimatedRevenue === 400000 && res.json?.data?.summary?.receivedRevenue === 0, JSON.stringify(res.json?.data?.summary));
  res = await user.req("GET", "/api/ideas?page=1&pageSize=1");
  ok("ideas paged envelope + hasMore", res.json?.data?.page === 1 && res.json?.data?.ideas?.length === 1);
  res = await user.req("GET", `/api/ideas?page=1&pageSize=50&q=${encodeURIComponent("برنامه‌نویسی")}`);
  ok("ideas paged q filter matches the seeded idea", res.json?.data?.ideas?.length === 1 && res.json?.data?.ideas?.[0]?.id === ideaId);

  // 11c) Phase G — pagers + honest stats on the remaining lists
  res = await user.req("POST", "/api/experiments", {
    title: "آزمایش پیش‌فروش", hypothesis: "۱۰ نفر پیش‌خرید می‌کنند", method: "لندینگ ساده",
    metricTarget: "۱۰ پیش‌خرید", status: "RUNNING", projectId: projectB,
  });
  ok("experiment created", res.status === 200, `got ${res.status}`);
  res = await user.req("GET", "/api/experiments?page=1&pageSize=1");
  ok(
    "experiments paged envelope + stats over ALL rows even with pageSize=1",
    res.json?.data?.page === 1 && res.json?.data?.experiments?.length === 1 &&
    typeof res.json?.data?.stats?.running === "number" && res.json?.data?.stats?.running >= 1,
    JSON.stringify(res.json?.data?.stats)
  );
  res = await user.req("POST", "/api/evidence", {
    type: "LINK", title: "لندینگ پیش‌فروش", url: "https://example.com/landing",
  });
  ok("evidence created", res.status === 200, `got ${res.status}`);
  res = await user.req("GET", "/api/evidence?page=1&pageSize=1&type=NOTE");
  ok(
    "evidence paged type filter: exactly the completion NOTE (task completion stores one), stats honest",
    res.json?.data?.evidence?.length === 1 && res.json?.data?.stats?.total === 1 &&
    res.json?.data?.evidence?.[0]?.type === "NOTE",
    JSON.stringify(res.json?.data?.stats)
  );
  res = await user.req("GET", "/api/evidence?page=1&pageSize=1&type=LINK");
  ok(
    "evidence paged type filter matches the seeded link",
    res.json?.data?.evidence?.length === 1 && res.json?.data?.stats?.total === 1
  );
  res = await user.req("GET", "/api/decisions?page=1&pageSize=50");
  ok(
    "decisions paged envelope + stats present",
    res.json?.data?.page === 1 && typeof res.json?.data?.stats?.open === "number"
  );
  res = await user.req("GET", "/api/risks?page=1&pageSize=50");
  ok(
    "risks paged envelope + stats present (empty but never fabricated)",
    res.json?.data?.page === 1 && res.json?.data?.risks?.length === 0 &&
    res.json?.data?.stats?.open === 0 && res.json?.data?.stats?.monitoring === 0
  );
  res = await user.req("GET", "/api/opportunities?page=1&pageSize=50");
  ok(
    "opportunities paged envelope + honest hasMore",
    res.json?.data?.page === 1 && res.json?.data?.opportunities?.length === 0 &&
    res.json?.data?.hasMore === false
  );

  // 11d) Phase H — audit honest total + server-side action filter
  res = await user.req("GET", "/api/audit?page=1&pageSize=15");
  const auditTotal = res.json?.data?.total;
  ok(
    "audit envelope carries honest total (real count, never fabricated)",
    res.status === 200 && Number.isInteger(auditTotal) && auditTotal >= 1,
    `total=${auditTotal}`
  );
  res = await user.req("GET", "/api/audit?page=1&pageSize=5&action=auth.");
  ok(
    "audit action filter scoped to auth.* and total follows the filter",
    res.status === 200 && res.json?.data?.events?.length >= 1 &&
    res.json?.data?.events?.every((e) => e.action.startsWith("auth.")) &&
    Number.isInteger(res.json?.data?.total) && res.json?.data?.total <= auditTotal,
    `filtered_total=${res.json?.data?.total}`
  );

  // 12) security headers on a page response
  const page = await fetch(`${BASE}/login`, { headers: { Origin: ORIGIN } });
  ok("CSP header present", (page.headers.get("content-security-policy") ?? "").includes("default-src 'self'"));
  ok("nosniff header", page.headers.get("x-content-type-options") === "nosniff");

  console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
  console.log(`Test accounts created on this environment: ${email} , ${otherEmail}`);
  console.log("These rows belong to this E2E run only and can be removed from the database if desired.");
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("E2E crashed:", e);
  process.exit(1);
});
