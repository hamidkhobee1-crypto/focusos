#!/usr/bin/env bash
# Wave #82 live smoke — the Adaptive Persistence & Strategy Memory engines on
# PRODUCTION (both domains).
#
# What can honestly be verified from OUTSIDE the Worker:
#   1. health; the new routes refuse unauthenticated calls (401);
#   2. a REAL probe task: start attempt → OPEN ledger row (outcome null —
#      never a guess) with the advisory memory report attached;
#   3. one-open-attempt rule → second start 409 OPEN_ATTEMPT_EXISTS;
#   4. success without evidence → 400 SUCCESS_EVIDENCE_REQUIRED (the mandate's
#      acceptance #11, enforced server-side);
#   5. FAILED without the structured analysis → 400; a complete failure close
#      records cause+evidence+confidence (acceptance #1);
#   6. the rename/version dodge of a failed strategy → 400
#      REUSE_JUSTIFICATION_REQUIRED without a stated reason (acceptance #4);
#   7. three failures of ONE strategy → the fourth (renamed) start → 409
#      STRATEGY_CAP_REACHED — the METHOD stops (acceptance #2);
#   8. the memory endpoint returns the advisory avoid/prefer with real counts
#      (acceptance #3/#6/#7);
#   9. three DISTINCT failed strategies → escalation → new start 409
#      HUMAN_REVIEW_REQUIRED (acceptance #5/#8 — no auto-cancel, the task
#      stays open); the explicit CONTINUE_NEW_ROUND decision with a mandatory
#      reason re-opens the window and a new strategy starts (acceptance #8);
#  10. GET /api/adaptive carries the real summary (attempts, byOutcome,
#      escalatedTasks) — acceptance #10;
#  11. regression pins: sw.js handlers, wave-#76 sweep gate 401, /api/push
#      401, wave-#80 /api/pauses 401.
#
# Honest boundaries: the exact UI rendering is covered by the repo's test
# suite; the derived guard is proven through the API's 409/400 codes.
# Usage: bash scripts/smoke-decision-82.sh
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
EMAIL="probe82-smoke-${STAMP}@probe.focusos.local"
PASSW="probe82-smoke-${STAMP}k7"
COOKIE_JAR=/tmp/smoke82.cookies
STATE=/tmp/smoke82-state.env
rm -f "$COOKIE_JAR"
TODAY=$(date +%F)

# bounded honest retry for the documented transient Turso windows: only
# 5xx/network retries — real 4xx verdicts are never retried away.
api_retry() { # outfile method url [data]
  local out="$1" method="$2" url="$3" data="${4:-}"
  local code i
  local args=(-sS --max-time 25 -H "${AUTH:-}" -H 'content-type: application/json' -o "$out" -w '%{http_code}' -X "$method" "$url")
  if [ -n "$data" ]; then args+=(-d "$data"); fi
  for i in 1 2 3 4 5 6 7 8 9 10; do
    code=$(curl "${args[@]}" || echo 000)
    case "$code" in
      5*|000) echo "  ...retry $i (code $code — documented transient window)" >&2; sleep 12;;
      *) break;;
    esac
  done
  echo "$code"
}

get_json() { node -e "const v=JSON.parse(require('fs').readFileSync('$1','utf8')); process.stdout.write(JSON.stringify(v.data ?? v))"; }

echo "=== v0.17.0 live smoke PHASE 1 (wave 82) on ${#DOMAINS[@]} domains ==="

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

  # 2. the new routes refuse unauthenticated calls honestly
  C1=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/attempts")
  check "[$LABEL] GET /api/attempts unauthenticated" "$C1" "401"
  C2=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/adaptive")
  check "[$LABEL] GET /api/adaptive unauthenticated" "$C2" "401"

  # 3. probe session
  REG=0
  for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
    REG=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o /tmp/smoke82.reg.json -w '%{http_code}' \
         -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
         -d "{\"name\":\"Probe 82 Smoke\",\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
    if [ "$REG" = "200" ] || [ "$REG" = "409" ]; then break; fi
    echo "  ...register retry $i (code $REG — documented transient window)"; sleep 12
  done
  if [ "$REG" = "200" ]; then
    ok "[$LABEL] probe account registered (200)"
  elif [ "$REG" = "409" ]; then
    ok "[$LABEL] probe email already on the shared backend (409 honest)"
    LOGIN=0
    for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
      LOGIN=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o /tmp/smoke82.login.json -w '%{http_code}' \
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
  if [ -n "${SESS:-}" ]; then ok "[$LABEL] probe session cookie present"; else bad "[$LABEL] no fos_session cookie"; continue; fi
  AUTH="cookie: fos_session=${SESS}"

  # 4. real project + task
  C4=$(api_retry /tmp/smoke82.proj.json POST "$BASE/api/projects" \
       "{\"title\":\"دمو موج ۸۲\",\"reviewDeadline\":\"${TODAY}\"}")
  check "[$LABEL] project created" "$C4" "200"
  PROJ=$(node -e 'const v=JSON.parse(require("fs").readFileSync("/tmp/smoke82.proj.json","utf8"));const s=v.data??v;process.stdout.write(s.project?.id||s.id||"")' || true)
  if [ -z "$PROJ" ]; then bad "[$LABEL] project id missing — skipping the rest of this domain"; continue; fi
  [ -n "$PROJ" ] && ok "[$LABEL] project id present" || bad "[$LABEL] no project id"
  C5=$(api_retry /tmp/smoke82.task.json POST "$BASE/api/tasks" \
       "{\"projectId\":\"${PROJ}\",\"title\":\"به‌دست آوردن اولین مشتری\",\"estimatedMinutes\":30,\"startDate\":\"${TODAY}\",\"dueDate\":\"${TODAY}\",\"acceptanceCriteria\":\"یک پیش‌فروش واقعی ثبت شود\"}")
  check "[$LABEL] task created" "$C5" "200"
  TASK=$(node -e 'const v=JSON.parse(require("fs").readFileSync("/tmp/smoke82.task.json","utf8"));const s=v.data??v;process.stdout.write(s.task?.id||s.id||"")' || true)
  if [ -z "$TASK" ]; then bad "[$LABEL] task id missing — skipping the rest of this domain"; continue; fi
  [ -n "$TASK" ] && ok "[$LABEL] task id present" || bad "[$LABEL] no task id"

  # 5. start attempt #1 — OPEN ledger row + advisory memory in the response
  C6=$(api_retry /tmp/smoke82.start1.json POST "$BASE/api/tasks/${TASK}/attempts" \
       '{"strategyTitle":"فروش با تماس تلفنی","hypothesis":"ده تماس یک مشتری"}')
  check "[$LABEL] attempt #1 started" "$C6" "200"
  A1=$(node -e '
    const v = JSON.parse(require("fs").readFileSync("/tmp/smoke82.start1.json","utf8")).data;
    if (!v.attempt || !v.memory) { console.log("SHAPE_BAD"); process.exit(0); }
    console.log("OK", v.attempt.id, v.attempt.outcome, "advisory:", v.memory.advisory);
  ')
  if [[ "$A1" == OK* ]]; then ok "[$LABEL] attempt #1 OPEN with advisory memory ($A1)"; else bad "[$LABEL] attempt #1 shape: $A1"; fi
  ATT1=$(echo "$A1" | awk '{print $2}')
  if [ -z "$ATT1" ]; then bad "[$LABEL] attempt #1 id missing — skipping the rest of this domain"; continue; fi

  # 6. one open attempt per task
  C7=$(api_retry /tmp/smoke82.start2.json POST "$BASE/api/tasks/${TASK}/attempts" \
       '{"strategyTitle":"فروش با پیام مستقیم"}')
  check "[$LABEL] second open attempt refused" "$C7" "409"

  # 7. success without evidence is refused (acceptance #11)
  C8=$(api_retry /tmp/smoke82.close1.json POST "$BASE/api/attempts/${ATT1}/close" \
       '{"outcome":"SUCCEEDED","minutesSpent":10}')
  check "[$LABEL] success without evidence refused" "$C8" "400"
  # FAILED without the structured analysis is refused
  C9=$(api_retry /tmp/smoke82.close2.json POST "$BASE/api/attempts/${ATT1}/close" \
       '{"outcome":"FAILED","minutesSpent":10}')
  check "[$LABEL] failure without analysis refused" "$C9" "400"

  # 8. failure #1 of strategy A — complete honest analysis
  C10=$(api_retry /tmp/smoke82.close3.json POST "$BASE/api/attempts/${ATT1}/close" \
       '{"outcome":"FAILED","minutesSpent":45,"failureCategory":"WRONG_ASSUMPTION","failureReason":"تماس‌ها در ساعت اشتباه گرفته شد و نرخ پاسخ صفر بود","failureEvidence":"گزارش ۱۰ تماس بدون پاسخ در پنل","failureConfidence":"HIGH","failureTemporality":"TEMPORARY"}')
  check "[$LABEL] failure #1 closed with cause+evidence" "$C10" "200"

  # 9. rename-dodge without justification → 400 (acceptance #4)
  C11=$(api_retry /tmp/smoke82.start3.json POST "$BASE/api/tasks/${TASK}/attempts" \
       '{"strategyTitle":"فروش با تماس تلفنی نسخهٔ ۲"}')
  check "[$LABEL] rename-dodge demands justification" "$C11" "400"
  # with justification → allowed
  C12=$(api_retry /tmp/smoke82.start4.json POST "$BASE/api/tasks/${TASK}/attempts" \
       '{"strategyTitle":"فروش با تماس تلفنی نسخهٔ ۲","reuseJustification":"شرایط عوض شد: ساعت تماس‌ها بر اساس دادهٔ واقعی عوض شد"}')
  check "[$LABEL] justified re-attempt allowed" "$C12" "200"
  ATT2=$(node -e 'const v=JSON.parse(require("fs").readFileSync("/tmp/smoke82.start4.json","utf8")).data; process.stdout.write(v?.attempt?.id ?? "")' || true)
  if [ -z "$ATT2" ]; then bad "[$LABEL] attempt #2 id missing — skipping the rest of this domain"; continue; fi
  C13=$(api_retry /tmp/smoke82.close4.json POST "$BASE/api/attempts/${ATT2}/close" \
       '{"outcome":"FAILED","minutesSpent":30,"failureCategory":"EXECUTION_ERROR","failureReason":"لیست تماس ناقص بود و نیمی از مخاطبان تماس نگرفتند","failureEvidence":"مقایسهٔ لیست با تماس‌های انجام‌شده","failureConfidence":"MEDIUM","failureTemporality":"DEFINITIVE"}')
  check "[$LABEL] failure #2 closed" "$C13" "200"
  # failure #3 of the SAME strategy cluster
  C14=$(api_retry /tmp/smoke82.start5.json POST "$BASE/api/tasks/${TASK}/attempts" \
       '{"strategyTitle":"فروش با تماس تلفنی مجدد","reuseJustification":"این بار لیست مخاطبان کامل شد و اسکریپت بازنویسی شد"}')
  check "[$LABEL] third same-strategy attempt started" "$C14" "200"
  ATT3=$(node -e 'const v=JSON.parse(require("fs").readFileSync("/tmp/smoke82.start5.json","utf8")).data; process.stdout.write(v?.attempt?.id ?? "")' || true)
  if [ -z "$ATT3" ]; then bad "[$LABEL] attempt #3 id missing — skipping the rest of this domain"; continue; fi
  C15=$(api_retry /tmp/smoke82.close5.json POST "$BASE/api/attempts/${ATT3}/close" \
       '{"outcome":"FAILED","minutesSpent":25,"failureCategory":"RESOURCE_MISSING","failureReason":"اعتبار تماس تمام شد و ادامه ممکن نشد","failureEvidence":"پیام پایان اعتبار پنل تماس","failureConfidence":"HIGH","failureTemporality":"EXTERNAL_LIMITATION"}')
  check "[$LABEL] failure #3 closed" "$C15" "200"

  # 10. the FOURTH (renamed) attempt of the same strategy → hard 409 (acceptance #2)

  C16=$(api_retry /tmp/smoke82.start6.json POST "$BASE/api/tasks/${TASK}/attempts" \
       '{"strategyTitle":"فروش با تماس تلفنی مجدد نسخهٔ ۳","reuseJustification":"این بار با شمارهٔ جدید و اسکریپت تازه"}')
  check "[$LABEL] fourth same-strategy attempt hard-stopped" "$C16" "409"
  # Phase-1 state for phase 2 (shared-backend session + the real task id)
  printf 'SESS=%s\nPROJ=%s\nTASK=%s\n' "$SESS" "$PROJ" "$TASK" > "$STATE"
done

echo "=== PHASE-1 summary: PASS=$PASS FAIL=$FAIL ==="
[ "$FAIL" = "0" ] && echo "ALL GREEN" || echo "FAILURES PRESENT (honest, not hidden)"
exit $([ "$FAIL" = "0" ] && echo 0 || echo 1)
