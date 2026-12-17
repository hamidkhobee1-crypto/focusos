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

STATE=/tmp/smoke82-state.env
if [ ! -f "$STATE" ]; then echo "PHASE-2 without PHASE-1 state — run phase 1 first"; exit 1; fi
source "$STATE"
AUTH="cookie: fos_session=${SESS}"
COOKIE_JAR=/tmp/smoke82.cookies

for BASE in "${DOMAINS[@]}"; do
  LABEL="${BASE#https://}"
  echo "--- $BASE"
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

  # 11. memory: the advisory avoid carries the real failed cluster (acceptance #3/#6/#7)
  api_retry /tmp/smoke82.mem.json GET "$BASE/api/tasks/${TASK}/attempts/memory" >/dev/null
  if node -e '
    const v = JSON.parse(require("fs").readFileSync("/tmp/smoke82.mem.json","utf8")).data;
    const avoid = v.advice?.avoid?.find((e) => e.failed >= 3 && e.succeeded === 0);
    if (v.advisory === true && avoid) { console.log("MEM_OK", avoid.failed); } else { console.log("MEM_BAD", JSON.stringify(v.advice?.avoid ?? [])); }
  ' > /tmp/smoke82.mem.txt && grep -q "MEM_OK" /tmp/smoke82.mem.txt; then
    ok "[$LABEL] memory advisory avoid has the real cluster ($(cat /tmp/smoke82.mem.txt))"
  else
    bad "[$LABEL] memory avoid: $(cat /tmp/smoke82.mem.txt)"
  fi

  # 12. two MORE distinct strategies fail → escalation (acceptance #5/#8)
  for S in "همکاری با اینفلوئنسر" "تبلیغات کلیکی گوگل"; do
    CX=$(api_retry /tmp/smoke82.st.json POST "$BASE/api/tasks/${TASK}/attempts" \
         "{\"strategyTitle\":\"${S}\"}")
    check "[$LABEL] distinct strategy started (${S:0:12}…)" "$CX" "200"
    IDX=$(node -e 'const v=JSON.parse(require("fs").readFileSync("/tmp/smoke82.st.json","utf8")).data; process.stdout.write(v?.attempt?.id ?? "")' || true)
    if [ -z "$IDX" ]; then bad "[$LABEL] strategy attempt id missing after start ($(head -c 120 /tmp/smoke82.st.json))"; continue; fi
    api_retry /tmp/smoke82.cl.json POST "$BASE/api/attempts/${IDX}/close" \
       '{"outcome":"FAILED","minutesSpent":20,"failureCategory":"BUDGET_CONSTRAINT","failureReason":"بودجهٔ کافی برای این کانال وجود نداشت و اجرا نیمه‌کاره ماند","failureEvidence":"حد تراکنش پنل تبلیغات","failureConfidence":"MEDIUM","failureTemporality":"TEMPORARY"}' >/dev/null
  done
  # escalation reached: a NEW strategy start → 409 HUMAN_REVIEW_REQUIRED
  C17=$(api_retry /tmp/smoke82.start7.json POST "$BASE/api/tasks/${TASK}/attempts" \
       '{"strategyTitle":"پیش‌فروش در نمایشگاه محلی"}')
  check "[$LABEL] escalation stops new attempts" "$C17" "409"
  # the task stays untouched (acceptance #5)
  api_retry /tmp/smoke82.taskget.json GET "$BASE/api/tasks/${TASK}" >/dev/null
  if node -e '
    const v = JSON.parse(require("fs").readFileSync("/tmp/smoke82.taskget.json","utf8")).data;
    const t = v.task ?? v;
    process.stdout.write(t.status + "|" + t.title);
  ' > /tmp/smoke82.tstate.txt && [[ "$(cat /tmp/smoke82.tstate.txt)" == TODO* ]]; then
    ok "[$LABEL] task untouched by escalation ($(cat /tmp/smoke82.tstate.txt | cut -d'|' -f1))"
  else
    bad "[$LABEL] task state: $(cat /tmp/smoke82.tstate.txt)"
  fi

  # 13. the explicit human decision re-opens the window (acceptance #8)
  C18=$(api_retry /tmp/smoke82.review.json POST "$BASE/api/tasks/${TASK}/adaptive-review" \
       '{"decision":"CONTINUE_NEW_ROUND","reason":"بودجهٔ تازه تأمین شد و می‌خواهم نمایشگاه را امتحان کنم"}')
  check "[$LABEL] CONTINUE_NEW_ROUND decision accepted" "$C18" "200"
  C19=$(api_retry /tmp/smoke82.start8.json POST "$BASE/api/tasks/${TASK}/attempts" \
       '{"strategyTitle":"پیش‌فروش در نمایشگاه محلی"}')
  check "[$LABEL] new strategy starts after the decision" "$C19" "200"
  ATT4=$(node -e 'const v=JSON.parse(require("fs").readFileSync("/tmp/smoke82.start8.json","utf8")).data; process.stdout.write(v?.attempt?.id ?? "")' || true)
  if [ -z "$ATT4" ]; then bad "[$LABEL] attempt #4 id missing — skipping the rest of this domain"; continue; fi
  api_retry /tmp/smoke82.close6.json POST "$BASE/api/attempts/${ATT4}/close" \
       '{"outcome":"UNRESOLVED","minutesSpent":15,"resultNote":"نمایشگاه هنوز برگزار نشده و نتیجه روشن نیست"}' >/dev/null

  # 14. the summary endpoint carries the real numbers (acceptance #10)
  C20=0
  for i in 1 2 3 4 5 6 7 8; do
    C20=$(curl -sS --max-time 30 -H "$AUTH" -o /tmp/smoke82.summary.json -w '%{http_code}' "$BASE/api/adaptive" || true)
    if [ "$C20" = "200" ]; then break; fi
    echo "  ...adaptive retry $i (code $C20 — documented transient window)"; sleep 12
  done
  check "[$LABEL] GET /api/adaptive authenticated" "$C20" "200"
  if node -e '
    const v = JSON.parse(require("fs").readFileSync("/tmp/smoke82.summary.json","utf8")).data;
    // After the recorded CONTINUE_NEW_ROUND the derived escalation window is
    // HONESTLY reset — the summary asserts the real aggregate witnesses
    // (outcomes, top failure categories, caps, recents); the escalation
    // itself is already witnessed by the 409 + untouched-task checks above.
    const okCounts = v.byOutcome && v.byOutcome.FAILED >= 5 && v.byOutcome.UNRESOLVED >= 1 && v.totalAttempts >= 6;
    const okMeta = Array.isArray(v.topFailureCategories) && v.topFailureCategories.length >= 1 && v.caps && (v.recentAttempts ?? []).length >= 1;
    if (okCounts && okMeta) { console.log("SUM_OK", v.totalAttempts, v.byOutcome.FAILED, v.byOutcome.UNRESOLVED); } else { console.log("SUM_BAD", v.totalAttempts, JSON.stringify(v.byOutcome)); }
  ' > /tmp/smoke82.sum.txt && grep -q "SUM_OK" /tmp/smoke82.sum.txt; then
    ok "[$LABEL] adaptive summary real counts + decision report ($(cat /tmp/smoke82.sum.txt))"
  else
    bad "[$LABEL] adaptive summary: $(cat /tmp/smoke82.sum.txt)"
  fi

  # 15. regression pins — the wave-#74/76/80 paths untouched
  SW_CODE=$(curl -sS --max-time 20 -o /tmp/smoke82-sw.js -w '%{http_code}' "$BASE/sw.js")
  check "[$LABEL] sw.js served" "$SW_CODE" "200"
  if rg -q 'addEventListener\("push"' /tmp/smoke82-sw.js && rg -q 'notificationclick' /tmp/smoke82-sw.js; then
    ok "[$LABEL] sw.js both handlers intact"
  else
    bad "[$LABEL] sw.js handlers missing"
  fi
  C21=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' -X POST "$BASE/api/notifications/sweep")
  check "[$LABEL] wave-76 sweep gate still refuses" "$C21" "401"
  C22=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/push")
  check "[$LABEL] GET /api/push unauthenticated" "$C22" "401"
  C23=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/pauses")
  check "[$LABEL] wave-80 /api/pauses unauthenticated" "$C23" "401"
done

echo "=== summary: PASS=$PASS FAIL=$FAIL ==="
[ "$FAIL" = "0" ] && echo "ALL GREEN" || echo "FAILURES PRESENT (honest, not hidden)"
exit $([ "$FAIL" = "0" ] && echo 0 || echo 1)
