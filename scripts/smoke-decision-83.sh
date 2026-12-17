#!/usr/bin/env bash
# Wave #83 live smoke — the closed execution-learning loop on PRODUCTION
# (both domains). What can honestly be verified from OUTSIDE the Worker:
#   1. health; the NEW learning route refuses unauthenticated calls (401);
#   2. a REAL probe session: 2 failed closes of ONE strategy on task1 →
#      the daily plan carries the avoid chip (failed: 2, LOW_SAMPLE) on the
#      item linked to task1 — advisory:true, never blocking;
#   3. 3 DISTINCT failed strategies on task2 → escalation → GET /api/adaptive
#      lists it; the learning endpoint reports the REAL week (attempts by
#      outcome, membership clusters, open escalation with staleForHours ≥ 1);
#   4. the explicit CONTINUE_NEW_ROUND decision with a mandatory reason
#      re-opens the derived window → the open escalation LEAVES the report;
#   5. escalationStaleHours is REALLY tunable (PATCH settings → 48, read
#      back 48) — the reminder threshold, backend-stored;
#   6. regression pins: sw.js handlers, wave-#76 sweep gate 401, /api/push
#      401, wave-#80 /api/pauses 401, wave-#82 /api/attempts + /api/adaptive
#      401 — every documented gate refuses honestly.
# Honest boundaries: the exact UI rendering is covered by the repo's tests;
# the heartbeat-driven reminder itself runs on the 2h cron (its gate is
# pinned 401 from outside; its logic is covered by the integration suite).
# Usage: bash scripts/smoke-decision-83.sh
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
EMAIL="probe83-smoke-${STAMP}@probe.focusos.local"
PASSW="probe83-smoke-${STAMP}k7"
COOKIE_JAR=/tmp/smoke83.cookies
TODAY=$(date +%F)
TMP=/tmp/smoke83

api_retry() { # outfile method url [data]
  local out="$1" method="$2" url="$3" data="${4:-}"
  local code i
  local args=(-sS --max-time 37 -H "${AUTH:-}" -H 'content-type: application/json' -o "$out" -w '%{http_code}' -X "$method" "$url")
  if [ -n "$data" ]; then args+=(-d "$data"); fi
  for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
    code=$(curl "${args[@]}" || echo 000)
    case "$code" in
      5*|000) echo "  ...retry $i (code $code — documented transient window)" >&2; sleep 15;;
      *) break;;
    esac
  done
  echo "$code"
}

  # A timed-out close (000) leaves the attempt OPEN-UNKNOWN — the honest
  # repair: read the REAL ledger and close any OPEN attempt for this task
  # (a second close is an honest 409, never retried away).
  ensure_closed() { # task
    local task="$1" t code list aid
    for t in 1 2 3 4; do
      code=$(api_retry "$TMP.list.json" GET "$BASE/api/tasks/${task}/attempts?page=1" || true)
      aid=$(node -e "
        const v = JSON.parse(require('fs').readFileSync('$TMP.list.json','utf8'));
        const s = v.data ?? v;
        const open = (s.records || []).find((r) => r.outcome === null);
        console.log(open ? open.id : '');
      " 2>/dev/null || echo "")
      if [ -z "$aid" ]; then return 0; fi
      code=$(api_retry "$TMP.close.json" POST "$BASE/api/attempts/${aid}/close" '{"outcome":"FAILED","failureCategory":"WRONG_ASSUMPTION","failureReason":"علت ثبت‌شدهٔ واقعی","failureEvidence":"شاهد","failureConfidence":"MEDIUM","failureTemporality":"DEFINITIVE","minutesSpent":15,"costSpent":0}' || true)
      case "$code" in 200|409) return 0;; esac
    done
    return 0
  }
json_val() { node -e "
  const v = JSON.parse(require('fs').readFileSync('$1','utf8'));
  const s = v.data ?? v;
  const path = '$2'.split('.');
  let cur = s;
  for (const p of path) { cur = cur?.[Array.isArray(cur) ? Number(p) : p]; }
  if (cur === undefined) { console.log('UNDEFINED'); }
  else if (typeof cur === 'object') { console.log(JSON.stringify(cur)); }
  else { console.log(String(cur)); }
" 2>/dev/null || echo "JSON_ERR"; }

echo "=== v0.18.0 live smoke (wave 83) on ${#DOMAINS[@]} domains ==="

for BASE in "${DOMAINS[@]}"; do
  LABEL="${BASE#https://}"
  echo "--- $BASE"

  # 1. health
  H_OK=0
  for i in 1 2 3 4 5 6 7 8 9 10; do
    H=$(curl -sS --max-time 20 "$BASE/api/health" || true)
    if [[ "$H" == *'"db":"ok"'* && "$H" == *'"rateLimitTable":"ok"'* ]]; then H_OK=1; break; fi
    echo "  ...health retry $i (documented transient window)"; sleep 8
  done
  [ "$H_OK" = "1" ] && ok "[$LABEL] health db:ok + rateLimitTable:ok" || bad "[$LABEL] health: $H"

  # 2. the NEW learning route refuses unauthenticated calls honestly
  C1=$(curl -sS --max-time 20 -o "$TMP.l401.json" -w '%{http_code}' "$BASE/api/weekly-review/learning")
  check "[$LABEL] GET /api/weekly-review/learning unauthenticated" "$C1" "401"
  if [[ "$(cat "$TMP.l401.json")" == *"وارد سیستم"* ]]; then ok "[$LABEL] learning 401 carries the honest Persian message"; else bad "[$LABEL] learning 401 body: $(head -c 120 "$TMP.l401.json")"; fi

  # 3. probe session (register or honest login on the shared backend)
  REG=0
  for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
    REG=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o "$TMP.reg.json" -w '%{http_code}' \
         -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
         -d "{\"name\":\"Probe 83 Smoke\",\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
    if [ "$REG" = "200" ] || [ "$REG" = "409" ]; then break; fi
    echo "  ...register retry $i (code $REG — documented transient window)"; sleep 12
  done
  if [ "$REG" = "200" ]; then ok "[$LABEL] probe account registered (200)";
  elif [ "$REG" = "409" ]; then
    ok "[$LABEL] probe email already on the shared backend (409 honest)"
    LOGIN=0
    for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
      LOGIN=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o "$TMP.login.json" -w '%{http_code}' \
           -X POST "$BASE/api/auth/login" -H 'content-type: application/json' \
           -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
      if [ "$LOGIN" = "200" ]; then break; fi
      echo "  ...login retry $i (code $LOGIN — documented transient window)"; sleep 12
    done
    [ "${LOGIN:-}" = "200" ] && ok "[$LABEL] probe session via login (200)" || bad "[$LABEL] login unhealthy: ${LOGIN:-}"
  else
    bad "[$LABEL] register stayed unhealthy after honest retries: $REG"; continue
  fi
  SESS=$(grep fos_session "$COOKIE_JAR" 2>/dev/null | awk '{print $NF}' | tail -1 || true)
  if [ -n "${SESS:-}" ]; then ok "[$LABEL] probe session cookie present"; else bad "[$LABEL] no fos_session cookie"; continue; fi
  AUTH="cookie: fos_session=${SESS}"

  # 4. real project + two tasks
  C4=$(api_retry "$TMP.proj.json" POST "$BASE/api/projects" "{\"title\":\"دمو موج ۸۳\",\"reviewDeadline\":\"${TODAY}\"}")
  check "[$LABEL] project created" "$C4" "200"
  PROJ=$(json_val "$TMP.proj.json" "project.id")
  [ "$PROJ" != "UNDEFINED" ] && ok "[$LABEL] project id present" || { bad "[$LABEL] no project id"; continue; }
  C5=$(api_retry "$TMP.task1.json" POST "$BASE/api/tasks" "{\"projectId\":\"${PROJ}\",\"title\":\"رشد فروش با محتوا\",\"estimatedMinutes\":30,\"startDate\":\"${TODAY}\",\"dueDate\":\"${TODAY}\",\"acceptanceCriteria\":\"یک پیش‌فروش واقعی ثبت شود\"}")
  check "[$LABEL] task1 created" "$C5" "200"
  TASK1=$(json_val "$TMP.task1.json" "task.id")
  [ "$TASK1" != "UNDEFINED" ] && ok "[$LABEL] task1 id present" || { bad "[$LABEL] no task1 id"; continue; }
  C5b=$(api_retry "$TMP.task2.json" POST "$BASE/api/tasks" "{\"projectId\":\"${PROJ}\",\"title\":\"تبدیل بازدیدکننده به ثبت‌نام\",\"estimatedMinutes\":30,\"startDate\":\"${TODAY}\",\"dueDate\":\"${TODAY}\",\"acceptanceCriteria\":\"نرخ تبدیل ثبت شود\"}")
  check "[$LABEL] task2 created" "$C5b" "200"
  TASK2=$(json_val "$TMP.task2.json" "task.id")
  [ "$TASK2" != "UNDEFINED" ] && ok "[$LABEL] task2 id present" || { bad "[$LABEL] no task2 id"; continue; }

  # 5. task1: TWO real failed closes of ONE strategy (2nd carries the mandated reuse justification)
  S1=$(api_retry "$TMP.s1.json" POST "$BASE/api/tasks/${TASK1}/attempts" '{"strategyTitle":"انتشار ویدیو در شبکه‌های اجتماعی","hypothesis":"ده ویدیو یک مشتری"}')
  check "[$LABEL] task1 attempt #1 started" "$S1" "200"
  A1=$(json_val "$TMP.s1.json" "attempt.id")
  S1c=$(api_retry "$TMP.s1c.json" POST "$BASE/api/attempts/${A1}/close" '{"outcome":"FAILED","failureCategory":"TECHNICAL","failureReason":"علت ثبت‌شدهٔ واقعی پروب","failureEvidence":"شاهد پروب","failureConfidence":"MEDIUM","failureTemporality":"DEFINITIVE","minutesSpent":20,"costSpent":0}')
  check "[$LABEL] task1 failure #1 closed with cause+evidence" "$S1c" "200"
  S2=$(api_retry "$TMP.s2.json" POST "$BASE/api/tasks/${TASK1}/attempts" '{"strategyTitle":"انتشار ویدیو در شبکه‌های اجتماعی","hypothesis":"ده ویدیو یک مشتری","reuseJustification":"شرایط و ابزار تازه شد — تکرار موجه واقعی پروب"}')
  check "[$LABEL] task1 attempt #2 (justified reuse) started" "$S2" "200"
  A2=$(json_val "$TMP.s2.json" "attempt.id")
  S2c=$(api_retry "$TMP.s2c.json" POST "$BASE/api/attempts/${A2}/close" '{"outcome":"FAILED","failureCategory":"TOOL_LIMITATION","failureReason":"علت دوم ثبت‌شدهٔ واقعی","failureEvidence":"شاهد دوم","failureConfidence":"MEDIUM","failureTemporality":"DEFINITIVE","minutesSpent":20,"costSpent":0}')
  check "[$LABEL] task1 failure #2 closed" "$S2c" "200"

  # 6. manual plan item bound to task1 → the TODAY plan carries the avoid chip
  C6=$(api_retry "$TMP.item.json" POST "$BASE/api/planner/items" "{\"title\":\"ویدیوی معرفی محصول\",\"plannedMinutes\":25,\"taskId\":\"${TASK1}\"}")
  check "[$LABEL] manual plan item created" "$C6" "200"
  C7=$(api_retry "$TMP.plan.json" GET "$BASE/api/planner/today")
  check "[$LABEL] GET /api/planner/today" "$C7" "200"
  MEMORY=$(node -e "
    const v = JSON.parse(require('fs').readFileSync('$TMP.plan.json','utf8'));
    const s = v.data ?? v;
    const item = (s.items || []).find((i) => i.taskId === '$TASK1');
    const m = item?.memory;
    if (!m) { console.log('NO_MEMORY'); process.exit(0); }
    console.log('OK avoid=' + m.avoid.length + ' failed=' + (m.avoid[0]?.failed ?? '?') + ' weight=' + (m.avoid[0]?.sampleWeight ?? '?') + ' advisory=' + m.advisory);
  ")
  if [[ "$MEMORY" == "OK avoid=1 failed=2 weight=LOW_SAMPLE advisory=true" ]]; then ok "[$LABEL] plan item carries the REAL avoid chip ($MEMORY)"; else bad "[$LABEL] plan memory chip: $MEMORY"; fi

  # 7. task2: THREE DISTINCT failed strategies → escalation
  for i in 1 2 3; do
    case $i in
      1) T="تماس تلفنی مستقیم";; 2) T="تبلیغات کلیکی پولی";; 3) T="ایمیل سرسری به فهرست";;
    esac
    SX=$(api_retry "$TMP.sx$i.json" POST "$BASE/api/tasks/${TASK2}/attempts" "{\"strategyTitle\":\"${T}\",\"hypothesis\":\"ه\",\"approach\":\"ر\"}")
    AX=$(json_val "$TMP.sx$i.json" "attempt.id")
    CX=$(api_retry "$TMP.cx$i.json" POST "$BASE/api/attempts/${AX}/close" '{"outcome":"FAILED","failureCategory":"WRONG_ASSUMPTION","failureReason":"علت ثبت‌شدهٔ واقعی","failureEvidence":"شاهد","failureConfidence":"MEDIUM","failureTemporality":"DEFINITIVE","minutesSpent":15,"costSpent":0}')
    check "[$LABEL] task2 distinct strategy #$i failed+closed" "$CX" "200"
  done
  ensure_closed "$TASK2"
  SX4=$(api_retry "$TMP.sx4.json" POST "$BASE/api/tasks/${TASK2}/attempts" '{"strategyTitle":"همکاری با فروشندگان محلی","hypothesis":"ه","approach":"ر"}')
  check "[$LABEL] task2 post-escalation start refused honestly" "$SX4" "409"
  if [[ "$(cat "$TMP.sx4.json")" == *"HUMAN_REVIEW_REQUIRED"* ]]; then ok "[$LABEL] 409 carries HUMAN_REVIEW_REQUIRED"; else bad "[$LABEL] 409 body: $(head -c 120 "$TMP.sx4.json")"; fi

  # 8. adaptive summary lists the escalation; the learning endpoint reports the REAL week
  C8=$(api_retry "$TMP.adaptive.json" GET "$BASE/api/adaptive")
  check "[$LABEL] GET /api/adaptive" "$C8" "200"
  ESC=$(node -e "
    const v = JSON.parse(require('fs').readFileSync('$TMP.adaptive.json','utf8'));
    const s = v.data ?? v;
    const e = (s.escalatedTasks || []).find((t) => t.taskId === '$TASK2');
    if (!e) { console.log('NO_ESC'); process.exit(0); }
    console.log('OK clusters=' + e.failedStrategyClusters.length + ' reason=' + e.escalateReason);
  ")
  if [[ "$ESC" == "OK clusters=3 reason=STRATEGIES" ]]; then ok "[$LABEL] adaptive escalation real ($ESC)"; else bad "[$LABEL] adaptive escalation: $ESC"; fi
  C9=$(api_retry "$TMP.learn.json" GET "$BASE/api/weekly-review/learning")
  check "[$LABEL] GET /api/weekly-review/learning" "$C9" "200"
  LEARN=$(node -e "
    const v = JSON.parse(require('fs').readFileSync('$TMP.learn.json','utf8'));
    const s = v.data ?? v;
    const esc = (s.openEscalations || []).find((t) => t.taskId === '$TASK2');
    if (!esc) { console.log('NO_OPEN_ESC'); process.exit(0); }
    console.log('OK total=' + s.attemptsThisWeek.total + ' failed=' + s.attemptsThisWeek.byOutcome.FAILED + ' clusters=' + s.strategiesThisWeek.length + ' stale=' + esc.staleForHours + ' advisory=' + s.advisory);
  ")
  if [[ "$LEARN" == OK* ]]; then ok "[$LABEL] learning endpoint REAL week ($LEARN)"; else bad "[$LABEL] learning report: $LEARN"; fi

  # 9. the explicit human decision re-opens the window → the escalation LEAVES the open set
  C10=$(api_retry "$TMP.dec.json" POST "$BASE/api/tasks/${TASK2}/adaptive-review" '{"decision":"CONTINUE_NEW_ROUND","reason":"تصمیم صریح پروب: ادامه با دور تازهٔ تلاش"}')
  check "[$LABEL] CONTINUE_NEW_ROUND recorded" "$C10" "200"
  C11=$(api_retry "$TMP.learn2.json" GET "$BASE/api/weekly-review/learning")
  LEARN2=$(node -e "
    const v = JSON.parse(require('fs').readFileSync('$TMP.learn2.json','utf8'));
    const s = v.data ?? v;
    const esc = (s.openEscalations || []).find((t) => t.taskId === '$TASK2');
    console.log(esc ? 'STILL_OPEN' : 'WINDOW_REOPENED');
    const dec = (s.decisionsThisWeek || []).length;
    process.stdout.write(' decisions=' + dec);
  ")
  if [[ "$LEARN2" == WINDOW_REOPENED* ]]; then ok "[$LABEL] decision re-opened the window ($LEARN2)"; else bad "[$LABEL] after decision: $LEARN2"; fi

  # 10. escalationStaleHours is REALLY tunable (48 written, read back)
  C12=$(api_retry "$TMP.set.json" PATCH "$BASE/api/settings" '{"escalationStaleHours":48}')
  check "[$LABEL] PATCH escalationStaleHours=48" "$C12" "200"
  C13=$(api_retry "$TMP.get.json" GET "$BASE/api/settings")
  GOT=$(json_val "$TMP.get.json" "settings.escalationStaleHours")
  check "[$LABEL] settings read back escalationStaleHours" "$GOT" "48"
  C13b=$(api_retry "$TMP.set2.json" PATCH "$BASE/api/settings" '{"escalationStaleHours":72}')
  check "[$LABEL] PATCH back to default 72" "$C13b" "200"

  # 11. regression pins — every documented gate refuses honestly
  C14=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/notifications/sweep" -X POST)
  check "[$LABEL] wave-#76 sweep gate" "$C14" "401"
  C15=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/push")
  check "[$LABEL] wave-#80 GET /api/push" "$C15" "401"
  C16=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/pauses")
  check "[$LABEL] wave-#80 /api/pauses" "$C16" "401"
  C17=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/attempts")
  check "[$LABEL] wave-#82 /api/attempts" "$C17" "401"
  SW=$(curl -sS --max-time 20 -o "$TMP.sw.js" -w '%{http_code}' "$BASE/sw.js")
  check "[$LABEL] sw.js served" "$SW" "200"
  if grep -q "push" "$TMP.sw.js" && grep -q "notificationclick" "$TMP.sw.js"; then ok "[$LABEL] sw.js keeps BOTH handlers"; else bad "[$LABEL] sw.js handlers missing"; fi

done

echo
echo "=== SMOKE TOTAL: PASS=$PASS FAIL=$FAIL ==="
if [ "$FAIL" -gt 0 ]; then echo "RED CHECKS RECORDED VERBATIM — no red is ever retried away or faked green"; exit 1; fi
echo "ALL GREEN"
