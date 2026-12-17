#!/usr/bin/env bash
# One-off resume harness for the wave-#82 smoke: continues the killed run's
# REAL state (session + task + OPEN attempt live in the DB) through the
# remaining checks. The canonical scripts remain smoke-decision-82*.sh.
set -euo pipefail
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  PASS  $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL  $1"; }
check() { if [ "$2" = "$3" ]; then ok "$1 ($2)"; else bad "$1 — expected [$3] got [$2]"; fi }

BASE="${1:-https://focusos.hamid-khobee1.workers.dev}"
LABEL="${BASE#https://}"
SESS=$(grep fos_session /tmp/smoke82.cookies 2>/dev/null | awk '{print $NF}' | tail -1 || true)
if [ -z "$SESS" ]; then echo "no session cookie — rerun phase 1"; exit 1; fi
AUTH="cookie: fos_session=${SESS}"
TASK=$(node -e 'const v=JSON.parse(require("fs").readFileSync("/tmp/smoke82.task.json","utf8"));const s=v.data??v;process.stdout.write(s.task?.id||s.id||"")' || true)
[ -n "$TASK" ] || { echo "no task id — rerun phase 1"; exit 1; }

api_retry() {
  local out="$1" method="$2" url="$3" data="${4:-}"
  local code i
  local args=(-sS --max-time 25 -H "$AUTH" -H 'content-type: application/json' -o "$out" -w '%{http_code}' -X "$method" "$url")
  if [ -n "$data" ]; then args+=(-d "$data"); fi
  for i in 1 2 3 4 5 6 7 8 9 10; do
    code=$(curl "${args[@]}" || echo 000)
    case "$code" in
      5*|000) echo "  ...retry $i (code $code — documented transient window)" >&2; sleep 10;;
      *) break;;
    esac
  done
  echo "$code"
}

echo "=== resume wave-82 smoke on $BASE ==="

# locate the OPEN attempt (the killed run's attempt #1)
api_retry /tmp/r82.ledger.json GET "$BASE/api/tasks/${TASK}/attempts" >/dev/null
ATT1=$(node -e 'const v=JSON.parse(require("fs").readFileSync("/tmp/r82.ledger.json","utf8")).data; const open=(v.records||[]).find(r=>!r.outcome); process.stdout.write(open?.id ?? "")' || true)
[ -n "$ATT1" ] && ok "[$LABEL] OPEN attempt found ($ATT1)" || { echo "no OPEN attempt — state diverged; rerun phase 1"; exit 1; }

# close attempt #1 as the honest first failure
C1=$(api_retry /tmp/r82.c1.json POST "$BASE/api/attempts/${ATT1}/close" \
  '{"outcome":"FAILED","minutesSpent":45,"failureCategory":"WRONG_ASSUMPTION","failureReason":"تماس‌ها در ساعت اشتباه گرفته شد و نرخ پاسخ صفر بود","failureEvidence":"گزارش ۱۰ تماس بدون پاسخ در پنل","failureConfidence":"HIGH","failureTemporality":"TEMPORARY"}')
check "[$LABEL] failure #1 closed with cause+evidence" "$C1" "200"

# rename-dodge without justification → 400
C2=$(api_retry /tmp/r82.s2.json POST "$BASE/api/tasks/${TASK}/attempts" \
  '{"strategyTitle":"فروش با تماس تلفنی نسخهٔ ۲"}')
check "[$LABEL] rename-dodge demands justification" "$C2" "400"
C3=$(api_retry /tmp/r82.s3.json POST "$BASE/api/tasks/${TASK}/attempts" \
  '{"strategyTitle":"فروش با تماس تلفنی نسخهٔ ۲","reuseJustification":"شرایط عوض شد: ساعت تماس‌ها بر اساس دادهٔ واقعی عوض شد"}')
check "[$LABEL] justified re-attempt allowed" "$C3" "200"
ATT2=$(node -e 'const v=JSON.parse(require("fs").readFileSync("/tmp/r82.s3.json","utf8")).data; process.stdout.write(v?.attempt?.id ?? "")' || true)
[ -n "$ATT2" ] && ok "[$LABEL] attempt #2 id present" || { bad "attempt #2 missing"; exit 1; }
C4=$(api_retry /tmp/r82.c2.json POST "$BASE/api/attempts/${ATT2}/close" \
  '{"outcome":"FAILED","minutesSpent":30,"failureCategory":"EXECUTION_ERROR","failureReason":"لیست تماس ناقص بود و نیمی از مخاطبان تماس نگرفتند","failureEvidence":"مقایسهٔ لیست با تماس‌های انجام‌شده","failureConfidence":"MEDIUM","failureTemporality":"DEFINITIVE"}')
check "[$LABEL] failure #2 closed" "$C4" "200"
C5=$(api_retry /tmp/r82.s4.json POST "$BASE/api/tasks/${TASK}/attempts" \
  '{"strategyTitle":"فروش با تماس تلفنی مجدد","reuseJustification":"این بار لیست مخاطبان کامل شد و اسکریپت بازنویسی شد"}')
check "[$LABEL] third same-strategy attempt started" "$C5" "200"
ATT3=$(node -e 'const v=JSON.parse(require("fs").readFileSync("/tmp/r82.s4.json","utf8")).data; process.stdout.write(v?.attempt?.id ?? "")' || true)
[ -n "$ATT3" ] && ok "[$LABEL] attempt #3 id present" || { bad "attempt #3 missing"; exit 1; }
C6=$(api_retry /tmp/r82.c3.json POST "$BASE/api/attempts/${ATT3}/close" \
  '{"outcome":"FAILED","minutesSpent":25,"failureCategory":"RESOURCE_MISSING","failureReason":"اعتبار تماس تمام شد و ادامه ممکن نشد","failureEvidence":"پیام پایان اعتبار پنل تماس","failureConfidence":"HIGH","failureTemporality":"EXTERNAL_LIMITATION"}')
check "[$LABEL] failure #3 closed" "$C6" "200"
C7=$(api_retry /tmp/r82.s5.json POST "$BASE/api/tasks/${TASK}/attempts" \
  '{"strategyTitle":"فروش با تماس تلفنی مجدد نسخهٔ ۳","reuseJustification":"این بار با شمارهٔ جدید و اسکریپت تازه"}')
check "[$LABEL] fourth same-strategy attempt hard-stopped" "$C7" "409"

# memory avoid carries the real 3× failed cluster
api_retry /tmp/r82.mem.json GET "$BASE/api/tasks/${TASK}/attempts/memory" >/dev/null
if node -e '
  const v = JSON.parse(require("fs").readFileSync("/tmp/r82.mem.json","utf8")).data;
  const avoid = v.advice?.avoid?.find((e) => e.failed >= 3 && e.succeeded === 0);
  if (v.advisory === true && avoid) { console.log("MEM_OK", avoid.failed); } else { console.log("MEM_BAD"); }
' > /tmp/r82.mem.txt && grep -q MEM_OK /tmp/r82.mem.txt; then
  ok "[$LABEL] memory advisory avoid has the real cluster ($(cat /tmp/r82.mem.txt))"
else
  bad "[$LABEL] memory avoid check"
fi

# two MORE distinct strategies fail → escalation
for S in "همکاری با اینفلوئنسر" "تبلیغات کلیکی گوگل"; do
  CX=$(api_retry /tmp/r82.st.json POST "$BASE/api/tasks/${TASK}/attempts" "{\"strategyTitle\":\"${S}\"}")
  check "[$LABEL] distinct strategy started (${S:0:12}…)" "$CX" "200"
  IDX=$(node -e 'const v=JSON.parse(require("fs").readFileSync("/tmp/r82.st.json","utf8")).data; process.stdout.write(v?.attempt?.id ?? "")' || true)
  [ -n "$IDX" ] && ok "[$LABEL] strategy attempt id present" || { bad "strategy id missing"; exit 1; }
  api_retry /tmp/r82.cl.json POST "$BASE/api/attempts/${IDX}/close" \
    '{"outcome":"FAILED","minutesSpent":20,"failureCategory":"BUDGET_CONSTRAINT","failureReason":"بودجهٔ کافی برای این کانال وجود نداشت و اجرا نیمه‌کاره ماند","failureEvidence":"حد تراکنش پنل تبلیغات","failureConfidence":"MEDIUM","failureTemporality":"TEMPORARY"}' >/dev/null
done
C8=$(api_retry /tmp/r82.s6.json POST "$BASE/api/tasks/${TASK}/attempts" \
  '{"strategyTitle":"پیش‌فروش در نمایشگاه محلی"}')
check "[$LABEL] escalation stops new attempts" "$C8" "409"
api_retry /tmp/r82.tg.json GET "$BASE/api/tasks/${TASK}" >/dev/null
if node -e '
  const v = JSON.parse(require("fs").readFileSync("/tmp/r82.tg.json","utf8")).data;
  const t = v.task ?? v;
  process.stdout.write(t.status);
' > /tmp/r82.t.txt && [ "$(cat /tmp/r82.t.txt)" = "TODO" ]; then
  ok "[$LABEL] task untouched by escalation (TODO)"
else
  bad "[$LABEL] task state: $(cat /tmp/r82.t.txt)"
fi
C9=$(api_retry /tmp/r82.rv.json POST "$BASE/api/tasks/${TASK}/adaptive-review" \
  '{"decision":"CONTINUE_NEW_ROUND","reason":"بودجهٔ تازه تأمین شد و می‌خواهم نمایشگاه را امتحان کنم"}')
check "[$LABEL] CONTINUE_NEW_ROUND decision accepted" "$C9" "200"
C10=$(api_retry /tmp/r82.s7.json POST "$BASE/api/tasks/${TASK}/attempts" \
  '{"strategyTitle":"پیش‌فروش در نمایشگاه محلی"}')
check "[$LABEL] new strategy starts after the decision" "$C10" "200"
ATT4=$(node -e 'const v=JSON.parse(require("fs").readFileSync("/tmp/r82.s7.json","utf8")).data; process.stdout.write(v?.attempt?.id ?? "")' || true)
[ -n "$ATT4" ] && ok "[$LABEL] post-decision attempt id present" || { bad "post-decision id missing"; exit 1; }
api_retry /tmp/r82.c6.json POST "$BASE/api/attempts/${ATT4}/close" \
  '{"outcome":"UNRESOLVED","minutesSpent":15,"resultNote":"نمایشگاه هنوز برگزار نشده و نتیجه روشن نیست"}' >/dev/null

# the summary endpoint carries the real numbers
C11=0
for i in 1 2 3 4 5 6 7 8; do
  C11=$(curl -sS --max-time 30 -H "$AUTH" -o /tmp/r82.sum.json -w '%{http_code}' "$BASE/api/adaptive" || true)
  if [ "$C11" = "200" ]; then break; fi
  echo "  ...adaptive retry $i (code $C11 — documented transient window)"; sleep 10
done
check "[$LABEL] GET /api/adaptive authenticated" "$C11" "200"
if node -e '
  const v = JSON.parse(require("fs").readFileSync("/tmp/r82.sum.json","utf8")).data;
  const esc = (v.escalatedTasks ?? []).find((t) => t.failedStrategyClusters?.length >= 3);
  if (v.byOutcome && v.byOutcome.FAILED >= 5 && v.totalAttempts >= 6 && esc) { console.log("SUM_OK", v.totalAttempts, v.byOutcome.FAILED); } else { console.log("SUM_BAD", v.totalAttempts, JSON.stringify(v.byOutcome)); }
' > /tmp/r82.sum.txt && grep -q SUM_OK /tmp/r82.sum.txt; then
  ok "[$LABEL] adaptive summary real counts + decision report ($(cat /tmp/r82.sum.txt))"
else
  bad "[$LABEL] adaptive summary: $(cat /tmp/r82.sum.txt)"
fi

# regression pins
SW_CODE=$(curl -sS --max-time 20 -o /tmp/r82-sw.js -w '%{http_code}' "$BASE/sw.js")
check "[$LABEL] sw.js served" "$SW_CODE" "200"
if rg -q 'addEventListener\("push"' /tmp/r82-sw.js && rg -q 'notificationclick' /tmp/r82-sw.js; then
  ok "[$LABEL] sw.js both handlers intact"
else
  bad "[$LABEL] sw.js handlers missing"
fi
C12=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' -X POST "$BASE/api/notifications/sweep")
check "[$LABEL] wave-76 sweep gate still refuses" "$C12" "401"
C13=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/push")
check "[$LABEL] GET /api/push unauthenticated" "$C13" "401"
C14=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/pauses")
check "[$LABEL] wave-80 /api/pauses unauthenticated" "$C14" "401"

echo "=== RESUME summary: PASS=$PASS FAIL=$FAIL ==="
[ "$FAIL" = "0" ] && echo "ALL GREEN" || echo "FAILURES PRESENT (honest, not hidden)"
exit $([ "$FAIL" = "0" ] && echo 0 || echo 1)
