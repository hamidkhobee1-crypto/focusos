#!/usr/bin/env bash
# v0.16.0 live smoke (waves #80 + #81) — the pause ledger «دفتر توقف‌ها» and
# the honest performance block «شاخص عملکرد», on PRODUCTION (both domains).
#
# What can honestly be verified from OUTSIDE the Worker:
#   1. health (db:ok, rateLimitTable:ok) on both domains;
#   2. GET /api/pauses refuses unauthenticated calls with the honest 401;
#   3. BACKEND ENFORCEMENT, the review's core demand: PATCHing a real task
#      into BLOCKED without the three structured pause fields answers
#      400 PAUSE_FIELDS_REQUIRED — hiding buttons is not enforcement, the
#      server itself refuses;
#   4. a reason-less POST /api/pauses is rejected 400;
#   5. a valid pause creates a REAL ledger record (OPEN, pausedMinutes null —
#      never a guess) and the task lands BLOCKED in the same transaction;
#   6. RESUMED resolution: record RESOLVED with a REAL computed pausedMinutes
#      (a number, not null) and the task returns IN_PROGRESS;
#   7. GET /api/reports/summary carries the wave-#81 performance block
#      (weeklyConsistency / planCompletionRate / pauseAttribution /
#      crossPeriod) — a fresh probe user shows the honest nulls/zeros;
#   8. regression pins: sw.js both handlers, wave-#76 sweep gate 401,
#      GET /api/push honest 401.
#
# Usage: bash scripts/smoke-decision-80-81.sh
set -euo pipefail
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  PASS  $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL  $1"; }
check() { if [ "$2" = "$3" ]; then ok "$1 ($2)"; else bad "$1 — expected [$3] got [$2]"; fi }

if [ -n "${SMOKE_DOMAINS:-}" ]; then
  DOMAINS=("$SMOKE_DOMAINS")
else
  DOMAINS=(
    "https://focusos.hamid-khobee1.workers.dev"
    "https://foco.xxx2.qzz.io"
  )
fi
STAMP=$(date +%s)
EMAIL="probe80-smoke-${STAMP}@probe.focusos.local"
PASSW="probe80-smoke-${STAMP}k7"
COOKIE_JAR=/tmp/smoke80.cookies
rm -f "$COOKIE_JAR"
TODAY=$(date +%F)

echo "=== v0.16.0 live smoke (waves 80+81) on ${#DOMAINS[@]} domains ==="

# bounded honest retry for the documented transient Turso windows (503
# DB_TIMEOUT, waves #53–#79 pattern): only 5xx/network errors retry — a real
# 4xx answer (400/401/404/409) is a REAL verdict and is never retried away.
api_retry() { # outfile method url [data]
  local out="$1" method="$2" url="$3" data="${4:-}"
  local code i
  local args=(-sS --max-time 25 -H "${AUTH:-}" -H 'content-type: application/json' -o "$out" -w '%{http_code}' -X "$method" "$url")
  if [ -n "$data" ]; then args+=(-d "$data"); fi
  for i in 1 2 3 4 5 6 7 8; do
    code=$(curl "${args[@]}" || echo 000)
    case "$code" in
      5*|000) echo "  ...retry $i (code $code — documented transient window)" >&2; sleep 12;;
      *) break;;
    esac
  done
  echo "$code"
}

for BASE in "${DOMAINS[@]}"; do
  LABEL="${BASE#https://}"
  echo "--- $BASE"

  # 1. health — bounded honest polling for documented transient Turso windows
  H_OK=0
  for i in 1 2 3 4 5 6 7 8 9 10; do
    H=$(curl -sS --max-time 20 "$BASE/api/health" || true)
    if [[ "$H" == *'"db":"ok"'* && "$H" == *'"rateLimitTable":"ok"'* ]]; then H_OK=1; break; fi
    echo "  ...health retry $i (documented transient window)"; sleep 8
  done
  [ "$H_OK" = "1" ] && ok "[$LABEL] health db:ok + rateLimitTable:ok" || bad "[$LABEL] health: $H"

  # 2. the ledger refuses unauthenticated calls honestly
  C1=$(curl -sS --max-time 20 -o /tmp/smoke80-noauth.json -w '%{http_code}' "$BASE/api/pauses")
  check "[$LABEL] /api/pauses unauthenticated" "$C1" "401"

  # 3. probe session — bounded honest retries; shared backend 409 → login
  REG=0
  for i in 1 2 3 4 5 6 7 8; do
    REG=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o /tmp/smoke80.reg.json -w '%{http_code}' \
         -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
         -d "{\"name\":\"Probe 80 Smoke\",\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
    if [ "$REG" = "200" ] || [ "$REG" = "409" ]; then break; fi
    echo "  ...register retry $i (code $REG — documented transient window)"; sleep 12
  done
  if [ "$REG" = "200" ]; then
    ok "[$LABEL] probe account registered (200)"
  elif [ "$REG" = "409" ]; then
    ok "[$LABEL] probe email already on the shared backend (409 honest)"
    for i in 1 2 3 4 5 6 7 8; do
      LOGIN=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o /tmp/smoke80.login.json -w '%{http_code}' \
           -X POST "$BASE/api/auth/login" -H 'content-type: application/json' \
           -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
      if [ "$LOGIN" = "200" ]; then break; fi
      echo "  ...login retry $i (code $LOGIN — documented transient window)"; sleep 12
    done
    [ "${LOGIN:-}" = "200" ] && ok "[$LABEL] probe session via login (200)" || bad "[$LABEL] login unhealthy: ${LOGIN:-}"
  else
    bad "[$LABEL] register stayed unhealthy after honest retries: $REG"
  fi
  SESS=$(grep fos_session "$COOKIE_JAR" 2>/dev/null | awk '{print $NF}' | tail -1 || true)
  if [ -n "${SESS:-}" ]; then ok "[$LABEL] probe session cookie present"; else bad "[$LABEL] no fos_session cookie"; fi

  AUTH="cookie: fos_session=${SESS}"

  # 4. real project + real task for the enforcement proof
  C4=$(api_retry /tmp/smoke80.proj.json POST "$BASE/api/projects" \
       "{\"title\":\"دمو موج ۸۰\",\"reviewDeadline\":\"${TODAY}\"}")
  check "[$LABEL] project created" "$C4" "200"
  PROJ=$(node -e 'const v=JSON.parse(require("fs").readFileSync("/tmp/smoke80.proj.json","utf8"));const s=v.data??v;process.stdout.write(s.project?.id||s.id||"")')
  [ -n "$PROJ" ] && ok "[$LABEL] project id present" || bad "[$LABEL] no project id: $(head -c 200 /tmp/smoke80.proj.json)"

  C5=$(api_retry /tmp/smoke80.task.json POST "$BASE/api/tasks" \
       "{\"projectId\":\"${PROJ}\",\"title\":\"وظیفهٔ آزمون دفتر توقف\",\"estimatedMinutes\":30,\"startDate\":\"${TODAY}\",\"dueDate\":\"${TODAY}\"}")
  check "[$LABEL] task created" "$C5" "200"
  TASK=$(node -e 'const v=JSON.parse(require("fs").readFileSync("/tmp/smoke80.task.json","utf8"));const s=v.data??v;process.stdout.write(s.task?.id||s.id||"")')
  [ -n "$TASK" ] && ok "[$LABEL] task id present" || bad "[$LABEL] no task id: $(head -c 200 /tmp/smoke80.task.json)"

  # 5. THE BACKEND ENFORCEMENT PROOF — BLOCKED without pause fields → 400
  C6=$(api_retry /tmp/smoke80.enf.json PATCH "$BASE/api/tasks/${TASK}" '{"status":"BLOCKED"}')
  check "[$LABEL] BLOCKED without pause fields refused" "$C6" "400"
  if grep -q "PAUSE_FIELDS_REQUIRED" /tmp/smoke80.enf.json; then
    ok "[$LABEL] honest PAUSE_FIELDS_REQUIRED code in body"
  else
    bad "[$LABEL] body missing PAUSE_FIELDS_REQUIRED: $(head -c 200 /tmp/smoke80.enf.json)"
  fi

  # 6. reason-less ledger POST rejected honestly
  C7=$(api_retry /tmp/smoke80.noreason.json POST "$BASE/api/pauses" \
       "{\"taskId\":\"${TASK}\",\"category\":\"TECHNICAL\",\"reason\":\"\",\"nextAction\":\"ادامه\"}")
  check "[$LABEL] reason-less pause rejected" "$C7" "400"

  # 7. valid pause → real ledger record (OPEN, pausedMinutes null)
  C8=$(api_retry /tmp/smoke80.pause.json POST "$BASE/api/pauses" \
       "{\"taskId\":\"${TASK}\",\"category\":\"TECHNICAL\",\"reason\":\"دموی واقعی دفتر توقف روی تولید\",\"nextAction\":\"پس از دمو از سر گرفته می‌شود\"}")
  check "[$LABEL] valid pause created" "$C8" "200"
  node -e '
    const v = JSON.parse(require("fs").readFileSync("/tmp/smoke80.pause.json", "utf8"));
    const r = (v.data ?? v).record;
    if (!r) { console.log("RECORD_MISSING"); process.exit(0); }
    console.log("REC", r.id, r.kind, r.status ?? (r.resolvedAt ? "RESOLVED" : "OPEN"), "pausedMinutes:", r.pausedMinutes);
  ' > /tmp/smoke80.rec.txt
  PAUSE_ID=$(awk '{print $2}' /tmp/smoke80.rec.txt)
  if grep -q "REC" /tmp/smoke80.rec.txt && [ -n "$PAUSE_ID" ]; then
    ok "[$LABEL] ledger record present ($(cat /tmp/smoke80.rec.txt))"
  else
    bad "[$LABEL] no ledger record: $(head -c 200 /tmp/smoke80.pause.json)"
  fi

  # 8. the task landed BLOCKED in the same transaction
  api_retry /tmp/smoke80.tasks.json GET "$BASE/api/tasks?projectId=${PROJ}" >/dev/null
  if node -e '
    const v = JSON.parse(require("fs").readFileSync("/tmp/smoke80.tasks.json", "utf8"));
    const t = ((v.data ?? v).tasks || []).find(x => x.id === process.argv[1]);
    process.stdout.write(t ? t.status : "NOT_FOUND");
  ' "$TASK" > /tmp/smoke80.tstatus.txt && [ "$(cat /tmp/smoke80.tstatus.txt)" = "BLOCKED" ]; then
    ok "[$LABEL] task is BLOCKED after the pause"
  else
    bad "[$LABEL] task status: $(cat /tmp/smoke80.tstatus.txt)"
  fi

  # 9. resolve RESUMED → record RESOLVED with REAL pausedMinutes, task IN_PROGRESS
  C9=$(api_retry /tmp/smoke80.resolve.json POST "$BASE/api/pauses/${PAUSE_ID}/resolve" '{"resolution":"RESUMED"}')
  check "[$LABEL] RESUMED resolution" "$C9" "200"
  api_retry /tmp/smoke80.resolved.json GET "$BASE/api/pauses?status=RESOLVED" >/dev/null
  if node -e '
    const v = JSON.parse(require("fs").readFileSync("/tmp/smoke80.resolved.json", "utf8"));
    const rows = ((v.data ?? v).pauses || (v.data ?? v).records || (v.data ?? v).items || []);
    const r = rows.find(x => x.id === process.argv[1]);
    if (!r) { process.stdout.write("MISSING"); process.exit(0); }
    const m = r.pausedMinutes;
    process.stdout.write(r.resolvedAt && typeof m === "number" && Number.isFinite(m) ? "REAL_MINUTES" : "NOT_HONEST");
  ' "$PAUSE_ID" > /tmp/smoke80.minutes.txt && [ "$(cat /tmp/smoke80.minutes.txt)" = "REAL_MINUTES" ]; then
    ok "[$LABEL] resolved record carries a REAL computed pausedMinutes"
  else
    bad "[$LABEL] resolved record honesty: $(cat /tmp/smoke80.minutes.txt)"
  fi
  api_retry /tmp/smoke80.tasks2.json GET "$BASE/api/tasks?projectId=${PROJ}" >/dev/null
  if node -e '
    const v = JSON.parse(require("fs").readFileSync("/tmp/smoke80.tasks2.json", "utf8"));
    const t = ((v.data ?? v).tasks || []).find(x => x.id === process.argv[1]);
    process.stdout.write(t ? t.status : "NOT_FOUND");
  ' "$TASK" > /tmp/smoke80.tstatus2.txt && [ "$(cat /tmp/smoke80.tstatus2.txt)" = "IN_PROGRESS" ]; then
    ok "[$LABEL] task back IN_PROGRESS after RESUMED"
  else
    bad "[$LABEL] task status after resolve: $(cat /tmp/smoke80.tstatus2.txt)"
  fi

  # 10. the wave-#81 performance block on the summary report
  C10=$(api_retry /tmp/smoke80.summary.json GET "$BASE/api/reports/summary")
  check "[$LABEL] reports/summary authenticated" "$C10" "200"
  node -e '
    const v = JSON.parse(require("fs").readFileSync("/tmp/smoke80.summary.json", "utf8"));
    const s = v.data ?? v;
    const p = s.performance;
    if (!p) { console.log("PERF_MISSING"); process.exit(0); }
    const need = ["weeklyConsistency", "planCompletionRate", "pauseAttribution", "crossPeriod"];
    const missing = need.filter((k) => !(k in p));
    if (missing.length === 0) {
      console.log("PERF_OK planCompletionRate:", JSON.stringify(p.planCompletionRate),
        "attribution.TECHNICAL:", p.pauseAttribution?.TECHNICAL,
        "consistency.days:", p.weeklyConsistency?.daysElapsed ?? p.weeklyConsistency?.elapsedDays ?? "?");
    } else { console.log("PERF_MISSING " + missing.join(",")); }
  ' > /tmp/smoke80.perf.txt
  if grep -q "PERF_OK" /tmp/smoke80.perf.txt; then
    ok "[$LABEL] performance block complete ($(cat /tmp/smoke80.perf.txt))"
  else
    bad "[$LABEL] performance block: $(cat /tmp/smoke80.perf.txt)"
  fi

  # 11. regression pins — the wave-#74/76 paths untouched
  SW_CODE=$(curl -sS --max-time 20 -o /tmp/smoke80-sw.js -w '%{http_code}' "$BASE/sw.js")
  check "[$LABEL] sw.js served" "$SW_CODE" "200"
  if rg -q 'addEventListener\("push"' /tmp/smoke80-sw.js && rg -q 'notificationclick' /tmp/smoke80-sw.js; then
    ok "[$LABEL] sw.js both handlers intact"
  else
    bad "[$LABEL] sw.js handlers missing"
  fi
  C11=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' -X POST "$BASE/api/notifications/sweep")
  check "[$LABEL] wave-76 sweep gate still refuses" "$C11" "401"
  C12=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/push")
  check "[$LABEL] GET /api/push unauthenticated" "$C12" "401"
done

echo "=== summary: PASS=$PASS FAIL=$FAIL ==="
[ "$FAIL" = "0" ] && echo "ALL GREEN" || echo "FAILURES PRESENT (honest, not hidden)"
exit $([ "$FAIL" = "0" ] && echo 0 || echo 1)
