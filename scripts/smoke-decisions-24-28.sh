#!/usr/bin/env bash
# FocusOS production smoke for the user-reported UX batch (decisions #24-#28,
# commit f604eaf). Verifies the five reported complaints ON LIVE PRODUCTION
# from inside a real authenticated session — beyond guest-side bundle scans:
#   #24 idea AI fills ALL analytical fields (real model call, 8 texts + 8 scores)
#   #25 hard project delete: DELETE -> {deleted:true,cascade} -> GET 404
#   #26 AI insight endpoint answers for ALL TEN sections (real model calls)
#   #27 tasks page served chunk contains the flex-wrap overflow fix
#   #28 planner hero markers are actually served on /planner
# Plus honest 401 guards and health probe. Read-only except the smoke user's
# own rows (fresh throwaway account). Exit non-zero on any failure.
set -u
BASE="https://focusos.hamid-khobee1.workers.dev"
JAR="/tmp/fos-smoke-2428-cookies.txt"
ORIGIN="$BASE"
STAMP="$(date +%s)"
EMAIL="smoke-2428-${STAMP}@example.com"
PASS="Sm0ke-Test-1404!"
FAILS=0

ok()   { echo "  OK: $1"; }
fail() { echo "  FAIL: $1"; FAILS=$((FAILS+1)); }

# jpy <expr>  — read JSON from stdin, print value of expr (python), or NOT_JSON
jpy() { python3 -c "
import json,sys
try:
    d=json.load(sys.stdin)
except Exception:
    print('NOT_JSON'); raise SystemExit
try:
    print($1)
except Exception as e:
    print('EVAL_ERR:',e)
"; }

echo "== 0) health probe =="
h=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/health")
echo "GET /api/health -> $h"
[ "$h" = "200" ] && ok "health 200" || fail "health $h"

echo "== 1) register fresh smoke user =="
r=$(curl -s -c "$JAR" -X POST "$BASE/api/auth/register" \
  -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d "{\"name\":\"Smoke 24-28\",\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" \
  -w '\nHTTP=%{http_code}')
echo "$r" | tail -1
echo "$r" | head -c 160; echo

echo "== 2) #24 create idea -> suggest-scores must fill ALL 8 analytical fields =="
r=$(curl -s -b "$JAR" -X POST "$BASE/api/ideas" \
  -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d '{"title":"فروشگاه آنلاین کیف دست‌دوز","problem":"کیف‌های باکیفیت ایرانی به‌سختی پیدا می‌شوند","targetCustomer":"زنان ۲۵ تا ۴۰ سال شهرهای بزرگ","revenueModel":"فروش مستقیم آنلاین"}' \
  -w '\nHTTP=%{http_code}')
echo "POST /api/ideas -> $(echo "$r" | tail -1)"
BODY=$(echo "$r" | sed '$d')
IDEA_ID=$(echo "$BODY" | jpy "d['data']['idea']['id'] if isinstance(d.get('data',{}),dict) and 'idea' in d['data'] else d['data'].get('id')")
echo "idea id: $IDEA_ID"
if [ -z "$IDEA_ID" ] || [ "$IDEA_ID" = "None" ]; then fail "#24 idea id not parsed"; IDEA_ID=""; fi
if [ -n "$IDEA_ID" ]; then
  r=$(curl -s -b "$JAR" --max-time 150 -X POST "$BASE/api/ideas/suggest-scores" \
    -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
    -d "{\"ideaId\":\"$IDEA_ID\"}" -w '\nHTTP=%{http_code}')
  echo "POST /api/ideas/suggest-scores -> $(echo "$r" | tail -1)"
  BODY=$(echo "$r" | sed '$d')
  SCORES_OK=$(echo "$BODY" | jpy "sum(1 for k in ('revenue','problemIntensity','technicalFeasibility','lowCapital','automation','customerReach','testSpeed','competitiveEdge') if isinstance(d['data']['suggestion'].get(k),dict) and d['data']['suggestion'][k].get('score',0)>0)")
  TEXTS_FILLED=$(echo "$BODY" | jpy "sum(1 for k in ('strengths','weaknesses','costEstimate','timeEstimate','assumptions','missingInfo','risks','nextResearchAction') if len((d['data']['suggestion'].get(k) or '').strip())>=10)")
  TEXTS_SAMPLE=$(echo "$BODY" | jpy "(d['data']['suggestion'].get('nextResearchAction') or '')[:90]")
  echo "  criterion scores present: $SCORES_OK/8 ; analytical texts filled: $TEXTS_FILLED/8"
  echo "  sample nextResearchAction: $TEXTS_SAMPLE"
  [ "$SCORES_OK" = "8" ] && ok "#24 all 8 criterion scores drafted" || fail "#24 scores $SCORES_OK/8"
  [ "$TEXTS_FILLED" = "8" ] && ok "#24 all 8 analytical fields filled" || fail "#24 texts $TEXTS_FILLED/8"
fi

echo "== 3) #25 hard project delete with cascade =="
r=$(curl -s -b "$JAR" -X POST "$BASE/api/projects" \
  -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d '{"title":"پروژهٔ آزمون حذف کامل","description":"ساخت برای تست DELETE","role":"MAIN","continueCondition":"۱۰ فروش","reviseCondition":"هزینه بالا","stopCondition":"عدم جذب مشتری"}' \
  -w '\nHTTP=%{http_code}')
echo "POST /api/projects -> $(echo "$r" | tail -1)"
PROJ_ID=$(echo "$r" | sed '$d' | jpy "d['data']['project']['id'] if 'project' in d.get('data',{}) else d['data']['id']")
echo "project id: $PROJ_ID"
r=$(curl -s -b "$JAR" -X DELETE "$BASE/api/projects/$PROJ_ID" \
  -H "Origin: $ORIGIN" -w '\nHTTP=%{http_code}')
echo "DELETE /api/projects/$PROJ_ID -> $(echo "$r" | tail -1)"
BODY=$(echo "$r" | sed '$d')
DEL_OK=$(echo "$BODY" | jpy "d['data']['deleted'] and len(d['data'].get('cascade',{}))>0")
CASCADE_KEYS=$(echo "$BODY" | jpy "','.join(sorted(d['data'].get('cascade',{}).keys()))")
echo "  cascade keys: $CASCADE_KEYS"
echo "$BODY" | jpy "d['data']['deleted']" | grep -q True && ok "#25 DELETE returned deleted:true" || fail "#25 DELETE payload"
r2=$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$BASE/api/projects/$PROJ_ID")
echo "GET deleted project -> $r2"
[ "$r2" = "404" ] && ok "#25 project gone after hard delete (404)" || fail "#25 GET after delete = $r2"
r3=$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X DELETE "$BASE/api/projects/does-not-exist-999")
echo "DELETE nonexistent id -> $r3"
if [ "$r3" = "404" ]; then
  ok "#25 nonexistent delete is 404"
elif [[ "$r3" == 5* ]]; then
  sleep 6
  r3b=$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X DELETE "$BASE/api/projects/does-not-exist-999")
  echo "  retry after transient $r3 -> $r3b"
  [ "$r3b" = "404" ] && ok "#25 nonexistent delete 404 after retry" || fail "#25 nonexistent delete $r3b"
else
  fail "#25 nonexistent delete = $r3"
fi

echo "== 4) #26 AI insight answers for ALL TEN sections =="
for s in experiments focus finance risks evidence decisions reports weekly-review profile settings; do
  r=$(curl -s -b "$JAR" --max-time 150 -X POST "$BASE/api/ai/insight" \
    -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
    -d "{\"section\":\"$s\"}" -w '\nHTTP=%{http_code}')
  ST=$(echo "$r" | tail -1 | sed 's/^HTTP=//'); BODY=$(echo "$r" | sed '$d')
  RETRY_NOTE=""
  case "$ST" in
    5*|502|503)
      sleep 6
      r=$(curl -s -b "$JAR" --max-time 150 -X POST "$BASE/api/ai/insight" \
        -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
        -d "{\"section\":\"$s\"}" -w '\nHTTP=%{http_code}')
      ST2=$(echo "$r" | tail -1 | sed 's/^HTTP=//'); BODY=$(echo "$r" | sed '$d')
      RETRY_NOTE=" (first attempt $ST, retry $ST2)"; ST="$ST2"
      ;;
  esac
  SUMMARY_LEN=$(echo "$BODY" | jpy "len((d['data']['insight']['summary'] or '').strip()) if d.get('ok') else 0")
  POINTS=$(echo "$BODY" | jpy "len(d['data']['insight'].get('points') or []) if d.get('ok') else 0")
  ACTIONS=$(echo "$BODY" | jpy "len(d['data']['insight'].get('actions') or []) if d.get('ok') else 0")
  if [ "$ST" = "200" ] && [ "$SUMMARY_LEN" -ge 30 ] 2>/dev/null && [ "$POINTS" -ge 2 ] 2>/dev/null && [ "$ACTIONS" -ge 1 ] 2>/dev/null; then
    ok "#26 $s -> 200, summary ${SUMMARY_LEN}B, $POINTS points, $ACTIONS actions$RETRY_NOTE"
  else
    fail "#26 $s -> HTTP $ST summary=$SUMMARY_LEN points=$POINTS actions=$ACTIONS$RETRY_NOTE"
  fi
  sleep 1
done

echo "== 5) #27 tasks page served chunk contains flex-wrap fix =="
curl -s -b "$JAR" -o /tmp/fos-tasks.html "$BASE/tasks"
TASKS_CHUNKS=$(grep -oE '/_next/static/[A-Za-z0-9/._%-]+\.js' /tmp/fos-tasks.html | sort -u)
FOUND_CHUNK=""; FOUND_FLEX="no"
for c in $TASKS_CHUNKS; do
  curl -s -o /tmp/fos-chunk.js "$BASE$c"
  if grep -q "وظیفه جدید" /tmp/fos-chunk.js; then
    FOUND_CHUNK="$c"
    grep -q "flex-wrap" /tmp/fos-chunk.js && FOUND_FLEX="yes"
    break
  fi
done
echo "  tasks page chunk: $FOUND_CHUNK (flex-wrap: $FOUND_FLEX)"
[ -n "$FOUND_CHUNK" ] && [ "$FOUND_FLEX" = "yes" ] && ok "#27 flex-wrap served in tasks chunk" || fail "#27 flex-wrap marker absent"

echo "== 6) #28 planner hero markers served on /planner =="
curl -s -b "$JAR" -o /tmp/fos-planner.html "$BASE/planner"
P_MARK1="no"; P_MARK2="no"
grep -q "امروز در یک نگاه" /tmp/fos-planner.html && P_MARK1="yes(html)"
grep -q "در انتظار انجام" /tmp/fos-planner.html && P_MARK2="yes(html)"
if [ "$P_MARK1" = "no" ] || [ "$P_MARK2" = "no" ]; then
  PLANNER_CHUNKS=$(grep -oE '/_next/static/[A-Za-z0-9/._%-]+\.js' /tmp/fos-planner.html | sort -u)
  for c in $PLANNER_CHUNKS; do
    curl -s -o /tmp/fos-chunk.js "$BASE$c"
    grep -q "امروز در یک نگاه" /tmp/fos-chunk.js && P_MARK1="yes($c)"
    grep -q "در انتظار انجام" /tmp/fos-chunk.js && P_MARK2="yes($c)"
  done
fi
echo "  hero marker: $P_MARK1 ; pending-list marker: $P_MARK2"
[ "$P_MARK1" != "no" ] && ok "#28 planner hero served" || fail "#28 hero marker absent"
[ "$P_MARK2" != "no" ] && ok "#28 planner pending group served" || fail "#28 pending marker absent"

echo "== 7) honest 401 guards (no session) =="
g1=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/ai/insight" \
  -H "Content-Type: application/json" -H "Origin: $ORIGIN" -d '{"section":"reports"}')
g2=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$BASE/api/projects/whatever" \
  -H "Origin: $ORIGIN")
echo "POST insight (no auth) -> $g1 ; DELETE project (no auth) -> $g2"
[ "$g1" = "401" ] && ok "insight 401 guard" || fail "insight guard $g1"
[ "$g2" = "401" ] && ok "project delete 401 guard" || fail "project guard $g2"

echo
echo "==== SMOKE RESULT: $FAILS failure(s) ===="
[ "$FAILS" -eq 0 ] && echo "ALL PRODUCTION CHECKS PASSED for decisions #24-#28"
exit $([ "$FAILS" -eq 0 ] && echo 0 || echo 1)
