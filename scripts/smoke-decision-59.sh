#!/usr/bin/env bash
# FocusOS — pre-push behavioral smoke for wave #59 (مقایسهٔ عمیق) on the
# LOCAL production build (the #54/#56 pattern: standalone server + local
# throwaway AUTH_SECRET + local file DB). This is NOT production evidence.
#
# Steps: fresh file DB + migrate deploy → standalone server → register user →
# seed 2 ideas (A with the full deep profile: 2 revenue paths, 2 features,
# 3 competitors — one carrying a real source URL; B with EMPTY deep arrays)
# → score both via the real scoring PUT → browser login → open the comparison
# dialog → REAL assertions:
#   M1 dialog opens with the scoring table (2 idea columns)
#   M2 the deep-profile table exists (aria-label «جدول مقایسهٔ پروفایل عمیق»)
#   M3 A's revenue path renders verbatim («اشتراک ماهانه — ۲۰۰ هزار تومان»)
#   M4 B's three deep cells honestly say «ثبت نشده»
#   M5 A's competitor cell counts «۳ رقیب (۱ تحقیق‌شده)» — url-backed rows only
#   M6 summaries row: A «۲ راه درآمد، ۲ امکان، ۳ رقیب (۱ تحقیق‌شده)» /
#      B «پروفایل عمیق ثبت نشده»
#   M7 the deep advisory is present (…مدرک بازار نیست…)
#   M8 NO best-marking inside the deep table (bg-primary/10 count = 0) —
#      a qualitative list is displayed, never ranked
#   M9 the deep table honestly collapses with the selection (uncheck → gone)
#   E1 zero browser console errors on the page (honest empty = 0)
# Output: per-check verdict + final PASS/FAIL. This script never mutates code.
set -uo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-3109}"
# BASE override runs the SAME checks against a live deployment (the #57/#58
# pattern: BASE=https://... SKIP_SERVER=1). Default is the local standalone
# production build with a throwaway DB — local evidence, never confused with
# production evidence.
BASE="${BASE:-http://127.0.0.1:${PORT}}"
SKIP_SERVER="${SKIP_SERVER:-0}"
DB_PATH="/home/z/my-project/db/smoke-59.db"
EMAIL="smoke59-$(date +%s)-$RANDOM@focusos.test"
PASS=0; FAIL=0; ISSUES=""

command -v agent-browser >/dev/null 2>&1 || { echo "✗ agent-browser CLI missing — cannot run a real browser smoke"; exit 2; }

if [ "$SKIP_SERVER" != "1" ]; then
  echo "== S59: fresh local DB + migrate deploy =="
  rm -f "$DB_PATH" "$DB_PATH-journal" "$DB_PATH-wal" "$DB_PATH-shm"
  mkdir -p db
  if DATABASE_URL="file:${DB_PATH}" bunx prisma migrate deploy >/tmp/s59-migrate.log 2>&1; then
    echo "  ✓ migrations applied to $(basename "$DB_PATH")"
  else
    echo "  ✗ migrate deploy failed:"; tail -5 /tmp/s59-migrate.log; exit 1
  fi

  echo "== S59: standalone production server on :${PORT} =="
  DATABASE_URL="file:${DB_PATH}" AUTH_SECRET="smoke-59-local-throwaway-secret" \
    NODE_ENV=production PORT="$PORT" node .next/standalone/server.js >/tmp/s59-server.log 2>&1 &
  SERVER_PID=$!
  trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
fi

HEALTH="000"
for T in $(seq 1 30); do
  HEALTH=$(curl -s -o /tmp/s59-health.json -w '%{http_code}' --max-time 8 "$BASE/api/health" || echo 000)
  [ "$HEALTH" = "200" ] && break
  sleep 1
done
if [ "$HEALTH" = "200" ]; then echo "  ✓ health 200 ($BASE)"; head -c 160 /tmp/s59-health.json; echo; else echo "  ✗ health=$HEALTH"; [ "$SKIP_SERVER" = "1" ] || tail -8 /tmp/s59-server.log; exit 1; fi

echo "== S59: register + seed two ideas (A deep, B empty) =="
CODE="000"
for T in 1 2 3; do
  CODE=$(curl -s -c /tmp/s59.txt -o /tmp/s59-reg.json -w '%{http_code}' \
    -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 59\",\"password\":\"Smoke59Pass!\"}")
  [ "$CODE" = "200" ] && break
  sleep 3
done
[ "$CODE" = "200" ] || { echo "  ✗ register HTTP $CODE"; cat /tmp/s59-reg.json; exit 1; }
echo "  ✓ registered $EMAIL"

post_idea() { # $1=json-body → prints id (honest retry for the documented Turso degradation window)
  local OUT="" CODE=0
  for T in 1 2 3; do
    CODE=$(curl -s -b /tmp/s59.txt -o /tmp/s59-idea.json -w '%{http_code}' \
      -X POST "$BASE/api/ideas" -H 'Content-Type: application/json' -d "$1")
    if [ "$CODE" = "200" ]; then
      OUT=$(python3 -c 'import sys,json
try: print(json.load(open("/tmp/s59-idea.json"))["data"]["idea"]["id"])
except Exception: print("")')
      [ -n "$OUT" ] && { echo "$OUT"; return 0; }
    fi
    sleep 3
  done
  echo "  ✗ post_idea HTTP $CODE" >&2; cat /tmp/s59-idea.json >&2; echo "" ; return 1
}

ID_A=$(post_idea '{"title":"پنل اشتراک محتوای فارسی","category":"SAAS","description":"ایدهٔ عمیق برای دود مقایسه","problem":"دسترسی به محتوای تخصصی","targetCustomer":"متخصصان فارسی‌زبان","revenueModel":"اشتراک","revenuePaths":[{"model":"اشتراک ماهانه","pricing":"۲۰۰ هزار تومان","notes":"شرط: ۵۰ کاربر فعال"},{"model":"خرید یک‌باره","pricing":"","notes":""}],"features":[{"title":"رادار فرصت","detail":"تحلیل خودکار"},{"title":"پروندهٔ رقیب","detail":"مزایا و معایب"}],"competitors":[{"name":"رقیب تحقیق‌شده","url":"https://example.com","capabilities":"پنل ساده","pros":"سریع","cons":"گران"},{"name":"رقیب بی‌لینک","url":"","capabilities":"","pros":"","cons":""},{"name":"رقیب سوم","url":"","capabilities":"","pros":"","cons":""}]}') || exit 1
ID_B=$(post_idea '{"title":"بازار آنلاین محصولات دست‌ساز","category":"MARKETPLACE","description":"ایدهٔ خالی برای دود مقایسه","problem":"فروش دست‌سازها","targetCustomer":"هنرمندان","revenueModel":"کمیسیون"}') || exit 1
[ -n "$ID_A" ] && [ -n "$ID_B" ] || { echo "  ✗ idea ids missing"; exit 1; }
echo "  ✓ ideas A=$ID_A B=$ID_B"

score_idea() { # $1=id $2=json-scores → http code (honest retry for the degradation window)
  local CODE="000"
  for T in 1 2 3; do
    CODE=$(curl -s -b /tmp/s59.txt -o /tmp/s59-score.json -w '%{http_code}' \
      -X PUT "$BASE/api/ideas/$1/score" -H 'Content-Type: application/json' -d "$2")
    [ "$CODE" = "200" ] && { echo "$CODE"; return 0; }
    sleep 3
  done
  echo "$CODE"
}
SC_A=$(score_idea "$ID_A" '{"revenue":85,"problemIntensity":70,"technicalFeasibility":75,"lowCapital":60,"automation":80,"customerReach":55,"testSpeed":90,"competitiveEdge":45}')
SC_B=$(score_idea "$ID_B" '{"revenue":65,"problemIntensity":70,"technicalFeasibility":55,"lowCapital":60,"automation":80,"customerReach":75,"testSpeed":50,"competitiveEdge":45}')
if [ "$SC_A" = "200" ] && [ "$SC_B" = "200" ]; then echo "  ✓ both ideas scored (A=85 vs B=65 revenue; problemIntensity tied 70)"; else echo "  ✗ scoring A=$SC_A B=$SC_B"; cat /tmp/s59-score.json; exit 1; fi

echo "== S59: wire truth — GET /api/ideas/compare carries deepProfile =="
CMP=""
for T in 1 2 3; do
  CMP=$(curl -s -b /tmp/s59.txt "$BASE/api/ideas/compare")
  printf '%s' "$CMP" | rg -q "deepProfile" && break
  sleep 3
done
WIRE=$(printf '%s' "$CMP" | python3 -c '
import sys, json
try:
    d = json.load(sys.stdin)["data"]["ideas"]
    a = next(i for i in d if i["id"] == "'"$ID_A"'")
    b = next(i for i in d if i["id"] == "'"$ID_B"'")
    ok_a = (len(a["deepProfile"]["revenuePaths"]) == 2
            and len(a["deepProfile"]["features"]) == 2
            and len(a["deepProfile"]["competitors"]) == 3
            and sum(1 for c in a["deepProfile"]["competitors"] if c["url"]) == 1
            and a["deepProfile"]["revenuePaths"][0]["model"] == "اشتراک ماهانه")
    ok_b = (a["deepProfile"] is not None and b["deepProfile"]["revenuePaths"] == []
            and b["deepProfile"]["features"] == [] and b["deepProfile"]["competitors"] == [])
    print("1" if ok_a and ok_b else "0")
except Exception:
    print("")')
check() { # $1=name $2=actual $3=expected $4=why
  if [ "$2" = "$3" ]; then echo "  ✓ $1"; PASS=$((PASS+1));
  else echo "  ✗ $1 — got [$2] expected [$3] ($4)"; FAIL=$((FAIL+1)); ISSUES="$ISSUES $1"; fi
}
check "W1 compare carries parsed deepProfile (A full, B honest empty)" "$WIRE" "1" "wire shape"

echo "== S59: browser login =="
agent-browser set viewport 1280 800 >/dev/null 2>&1 || true
agent-browser cookies clear >/dev/null 2>&1 || true
agent-browser storage local clear >/dev/null 2>&1 || true
agent-browser open "$BASE/login" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1; sleep 1.5
LOGIN_OK=0
for T in 1 2 3; do
  agent-browser find label "ایمیل" fill "$EMAIL" >/dev/null 2>&1
  agent-browser find label "گذرواژه" fill "Smoke59Pass!" >/dev/null 2>&1
  agent-browser find role button click --name "ورود" >/dev/null 2>&1
  agent-browser wait --url "/dashboard" --timeout 30000 >/dev/null 2>&1
  [ "$(agent-browser get url 2>/dev/null)" = "$BASE/dashboard" ] && { LOGIN_OK=1; break; }
  agent-browser open "$BASE/login" >/dev/null 2>&1
  agent-browser wait --load networkidle >/dev/null 2>&1; sleep 2
done
[ "$LOGIN_OK" = "1" ] && echo "  ✓ logged in" || { echo "  ✗ login failed"; exit 1; }

ev() { agent-browser eval "$1" 2>/dev/null | tail -1 | tr -d '"'; }
evraw() { agent-browser eval "$1" 2>/dev/null | tail -1; }

echo "== S59: open /ideas and the comparison dialog =="
agent-browser open "$BASE/ideas" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
DEADLINE=$(( SECONDS + 25 ))
while [ $SECONDS -lt $DEADLINE ]; do
  [ "$(ev "document.querySelector('h1') ? 1 : 0")" = "1" ] && break
  sleep 1
done
# Honest polling to reach the truth (#53/#57 lesson): the compare fetch rides
# the same Turso latency documented since #52 — a failed fetch closes the
# dialog by contract (toast + close). Re-clicking re-fetches; the criterion
# itself is never weakened, the window is 45s with up to 3 open attempts.
DIALOG_TABLE=0
for ATTEMPT in 1 2 3; do
  agent-browser find role button click --name "مقایسه" >/dev/null 2>&1
  DEADLINE=$(( SECONDS + 20 ))
  while [ $SECONDS -lt $DEADLINE ]; do
    if [ "$(ev "document.querySelector('[role=dialog] table') ? 1 : 0")" = "1" ]; then DIALOG_TABLE=1; break; fi
    sleep 1
  done
  [ "$DIALOG_TABLE" = "1" ] && break
done
[ "$DIALOG_TABLE" = "1" ] && echo "  ✓ comparison dialog opened with a real table (attempt ${ATTEMPT})" || echo "  ✗ comparison table never appeared within 45s"
sleep 1

# The deep table is identified by its honest aria-label.
DEEP="document.querySelector('[role=dialog] table[aria-label=\"جدول مقایسهٔ پروفایل عمیق\"]')"
SCORE="document.querySelector('[role=dialog] table[aria-label=\"جدول مقایسهٔ ایده‌ها\"]')"

M1=$(ev "$SCORE ? 1 : 0")
check "M1 dialog open with the scoring table" "$M1" "1" "preselect builds the board"

M2=$(ev "$DEEP ? 1 : 0")
check "M2 deep-profile table present" "$M2" "1" "aria-label selector"

M3=$(ev "[...$DEEP.querySelectorAll('td')].some(td => td.textContent.includes('اشتراک ماهانه — ۲۰۰ هزار تومان')) ? 1 : 0")
check "M3 A revenue path rendered verbatim (model — pricing)" "$M3" "1" "stored content verbatim"

M4=$(ev "[...$DEEP.querySelectorAll('td')].filter(td => td.textContent.trim() === 'ثبت نشده').length")
check "M4 B's three deep cells say «ثبت نشده»" "$M4" "3" "honest empty cell"

M5=$(ev "[...$DEEP.querySelectorAll('td')].some(td => td.textContent.includes('۳ رقیب (۱ تحقیق‌شده)')) ? 1 : 0")
check "M5 competitor cell counts «۳ رقیب (۱ تحقیق‌شده)»" "$M5" "1" "url-backed rows only"

M6=$(ev "[...$DEEP.querySelectorAll('td')].some(td => td.textContent.includes('۲ راه درآمد، ۲ امکان، ۳ رقیب (۱ تحقیق‌شده)')) && [...$DEEP.querySelectorAll('td')].some(td => td.textContent.includes('پروفایل عمیق ثبت نشده')) ? 1 : 0")
check "M6 summaries row (A full / B not recorded)" "$M6" "1" "Persian-digit completeness"

M7=$(ev "[...document.querySelectorAll('[role=dialog] p')].some(p => p.textContent.includes('مدرک بازار نیست')) ? 1 : 0")
check "M7 deep advisory present" "$M7" "1" "honest framing"

M8=$(ev "[...$DEEP.querySelectorAll('td')].filter(td => td.className.includes('bg-primary/10')).length")
check "M8 zero best-marking inside the deep table" "$M8" "0" "displayed, never ranked"

# M9 — collapse: uncheck one idea (the #56 pattern: direct checkbox click —
# the pool order is finalScore desc, so boxes[1] is idea B) → BOTH tables
# honestly collapse.
agent-browser eval "(() => { const boxes = [...document.querySelectorAll('[role=dialog] input[type=checkbox]')]; boxes[1].click(); return boxes.length; })()" >/dev/null 2>&1
sleep 1
M9=$(ev "$DEEP ? 1 : 0")
check "M9 deep table collapses with the selection" "$M9" "0" "no residue"
agent-browser eval "(() => { const boxes = [...document.querySelectorAll('[role=dialog] input[type=checkbox]')]; boxes[1].click(); return 1; })()" >/dev/null 2>&1
sleep 1
M9R=$(ev "$DEEP ? 1 : 0")
check "M9b re-check rebuilds the deep table" "$M9R" "1" "no state residue"

E1=$(agent-browser errors 2>/dev/null | tail -1)
if [ -z "$E1" ]; then E1_COUNT=0; else E1_COUNT=$(printf '%s' "$E1" | python3 -c '
import sys, json
raw = sys.stdin.read().strip()
try:
    print(len(json.loads(raw)) if raw.startswith("[") else "؟")
except Exception:
    print("؟")'); fi
check "E1 zero console errors on /ideas" "$E1_COUNT" "0" "honest empty output = 0"

echo "== S59: verdict =="
echo "  PASS=$PASS FAIL=$FAIL"
[ $FAIL -eq 0 ] || { echo "  ISSUES:$ISSUES"; exit 1; }
echo "  ALL GREEN"
