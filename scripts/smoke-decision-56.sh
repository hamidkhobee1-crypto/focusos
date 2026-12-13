#!/usr/bin/env bash
# FocusOS — pre-push behavioral smoke for wave #56 (میز مقایسهٔ ایده‌ها) on the
# LOCAL production build (the #54 pattern: standalone server + local throwaway
# AUTH_SECRET + local file DB). The push/CI chain needs the GitHub token and
# runs later — this smoke must NOT be confused with production evidence.
#
# Steps: fresh file DB + migrate deploy → standalone server → register user →
# seed 2 ideas → score both via the real scoring PUT → browser login → open
# the comparison dialog → REAL assertions:
#   M1 dialog opens with its honest description (advisory wording)
#   M2 the table renders 2 idea columns + weighted criteria rows
#   M3 the strict unique max of a row carries the best-mark (bg-primary/10)
#   M4 the final row shows stored final scores and marks the higher one
#   M5 the advisory footer is present («مشورتی»)
#   M6 unchecking down to ONE idea honestly collapses the table to the hint
#   M7 re-checking rebuilds the table (no state residue)
# Output: per-check verdict + final PASS/FAIL. This script never mutates code.
set -uo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-3107}"
BASE="http://127.0.0.1:${PORT}"
DB_PATH="/home/z/my-project/db/smoke-56.db"
EMAIL="smoke56-$(date +%s)-$RANDOM@focusos.test"
PASS=0; FAIL=0; ISSUES=""

command -v agent-browser >/dev/null 2>&1 || { echo "✗ agent-browser CLI missing — cannot run a real browser smoke"; exit 2; }

echo "== S56: fresh local DB + migrate deploy =="
rm -f "$DB_PATH" "$DB_PATH-journal" "$DB_PATH-wal" "$DB_PATH-shm"
mkdir -p db
if DATABASE_URL="file:${DB_PATH}" bunx prisma migrate deploy >/tmp/s56-migrate.log 2>&1; then
  echo "  ✓ migrations applied to $(basename "$DB_PATH")"
else
  echo "  ✗ migrate deploy failed:"; tail -5 /tmp/s56-migrate.log; exit 1
fi

echo "== S56: standalone production server on :${PORT} =="
DATABASE_URL="file:${DB_PATH}" AUTH_SECRET="smoke-56-local-throwaway-secret" \
  NODE_ENV=production PORT="$PORT" node .next/standalone/server.js >/tmp/s56-server.log 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
HEALTH="000"
for T in $(seq 1 30); do
  HEALTH=$(curl -s -o /tmp/s56-health.json -w '%{http_code}' --max-time 3 "$BASE/api/health" || echo 000)
  [ "$HEALTH" = "200" ] && break
  sleep 1
done
if [ "$HEALTH" = "200" ]; then echo "  ✓ health 200 (db:ok expected below)"; cat /tmp/s56-health.json | head -c 200; echo; else echo "  ✗ health=$HEALTH"; tail -8 /tmp/s56-server.log; exit 1; fi

echo "== S56: register + seed two scored ideas =="
CODE=$(curl -s -c /tmp/s56.txt -o /tmp/s56-reg.json -w '%{http_code}' \
  -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 56\",\"password\":\"Smoke56Pass!\"}")
[ "$CODE" = "200" ] || { echo "  ✗ register HTTP $CODE"; cat /tmp/s56-reg.json; exit 1; }
echo "  ✓ registered $EMAIL"

make_idea() { # $1=title
  curl -s -b /tmp/s56.txt -X POST "$BASE/api/ideas" -H 'Content-Type: application/json' \
    -d "{\"title\":\"$1\",\"category\":\"SAAS\",\"description\":\"ایدهٔ واقعی برای دود مقایسه\",\"problem\":\"مسئلهٔ واقعی\",\"targetCustomer\":\"مشتری هدف\",\"revenueModel\":\"اشتراک ماهانه\"}"
}
ID_A=$(make_idea "پنل اشتراک محتوای فارسی" | python3 -c 'import sys,json
try: print(json.load(sys.stdin)["data"]["idea"]["id"])
except Exception: print("")')
ID_B=$(make_idea "بازار آنلاین محصولات دست‌ساز" | python3 -c 'import sys,json
try: print(json.load(sys.stdin)["data"]["idea"]["id"])
except Exception: print("")')
[ -n "$ID_A" ] && [ -n "$ID_B" ] || { echo "  ✗ idea ids missing"; exit 1; }
echo "  ✓ ideas A=$ID_A B=$ID_B"

score_idea() { # $1=id $2=json-scores
  curl -s -b /tmp/s56.txt -o /tmp/s56-score.json -w '%{http_code}' \
    -X PUT "$BASE/api/ideas/$1/score" -H 'Content-Type: application/json' -d "$2"
}
SC_A=$(score_idea "$ID_A" '{"revenue":85,"problemIntensity":70,"technicalFeasibility":75,"lowCapital":60,"automation":80,"customerReach":55,"testSpeed":90,"competitiveEdge":45}')
SC_B=$(score_idea "$ID_B" '{"revenue":65,"problemIntensity":70,"technicalFeasibility":55,"lowCapital":60,"automation":80,"customerReach":75,"testSpeed":50,"competitiveEdge":45}')
if [ "$SC_A" = "200" ] && [ "$SC_B" = "200" ]; then echo "  ✓ both ideas scored (A revenue=85 vs B revenue=65; problemIntensity tied at 70)"; else echo "  ✗ scoring A=$SC_A B=$SC_B"; cat /tmp/s56-score.json; exit 1; fi

echo "== S56: browser login =="
agent-browser set viewport 1280 800 >/dev/null 2>&1 || true
agent-browser cookies clear >/dev/null 2>&1 || true
agent-browser storage local clear >/dev/null 2>&1 || true
agent-browser open "$BASE/login" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1; sleep 1.5
LOGIN_OK=0
for T in 1 2 3; do
  agent-browser find label "ایمیل" fill "$EMAIL" >/dev/null 2>&1
  agent-browser find label "گذرواژه" fill "Smoke56Pass!" >/dev/null 2>&1
  agent-browser find role button click --name "ورود" >/dev/null 2>&1
  agent-browser wait --url "/dashboard" --timeout 30000 >/dev/null 2>&1
  [ "$(agent-browser get url 2>/dev/null)" = "$BASE/dashboard" ] && { LOGIN_OK=1; break; }
  agent-browser open "$BASE/login" >/dev/null 2>&1
  agent-browser wait --load networkidle >/dev/null 2>&1; sleep 2
done
[ "$LOGIN_OK" = "1" ] && echo "  ✓ logged in" || { echo "  ✗ login failed"; exit 1; }

ev() { agent-browser eval "$1" 2>/dev/null | tail -1 | tr -d '"'; }
evraw() { agent-browser eval "$1" 2>/dev/null | tail -1; }

check() { # $1=name $2=actual $3=expected $4=why
  if [ "$2" = "$3" ]; then echo "  ✓ $1"; PASS=$((PASS+1));
  else echo "  ✗ $1 — got [$2] expected [$3] ($4)"; FAIL=$((FAIL+1)); ISSUES="$ISSUES $1"; fi
}

echo "== S56: open /ideas and the comparison dialog =="
agent-browser open "$BASE/ideas" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
DEADLINE=$(( SECONDS + 25 ))
while [ $SECONDS -lt $DEADLINE ]; do
  [ "$(ev "document.querySelector('h1') ? 1 : 0")" = "1" ] && break
  sleep 1
done
agent-browser find role button click --name "مقایسه" >/dev/null 2>&1
DEADLINE=$(( SECONDS + 15 ))
while [ $SECONDS -lt $DEADLINE ]; do
  [ "$(ev "document.querySelector('[role=dialog] table') ? 1 : 0")" = "1" ] && break
  sleep 1
done
sleep 1

M=$(evraw "(() => {
  const dlg = document.querySelector('[role=dialog]');
  if (!dlg) return JSON.stringify({dlg:false});
  const table = dlg.querySelector('table[aria-label=\"جدول مقایسهٔ ایده‌ها\"]');
  const colHeads = table ? [...table.querySelectorAll('thead th')].length : 0;
  const revRow = table ? [...table.querySelectorAll('tbody tr')].find(tr => tr.textContent.includes('پتانسیل درآمد')) : null;
  const revBest = revRow ? [...revRow.querySelectorAll('td')].map(td => td.classList.contains('bg-primary/10') ? 1 : 0) : [];
  const revVals = revRow ? [...revRow.querySelectorAll('td')].map(td => td.textContent.trim()) : [];
  const finalRow = table ? [...table.querySelectorAll('tbody tr')].find(tr => tr.textContent.includes('امتیاز نهایی')) : null;
  const finalBest = finalRow ? [...finalRow.querySelectorAll('td')].map(td => td.classList.contains('text-primary') ? 1 : 0) : [];
  const advisory = dlg.textContent.includes('مشورتی') ? 1 : 0;
  const rows = table ? table.querySelectorAll('tbody tr').length : 0;
  return JSON.stringify({dlg:true, table: !!table, colHeads, rows, revBest, revVals, finalBest, advisory});
})()")
D=$(echo "$M" | python3 -c '
import sys, json
raw = sys.stdin.read().strip()
try:
    d = json.loads(raw)
    if isinstance(d, str): d = json.loads(d)
    out = d if isinstance(d, dict) else {}
except Exception:
    out = {}
for k in ("dlg","table","colHeads","rows","advisory"):
    v = out.get(k); out[k] = 1 if v is True else (0 if v is False or v is None else v)
out["revBest"] = "|".join(str(x) for x in out.get("revBest", []))
out["revVals"] = "|".join(str(x) for x in out.get("revVals", []))
out["finalBest"] = "|".join(str(x) for x in out.get("finalBest", []))
print(out.get("dlg","0"), out.get("table","0"), out.get("colHeads","0"), out.get("rows","0"), out.get("advisory","0"), out.get("revBest",""), out.get("revVals",""), out.get("finalBest",""), sep=";")')
IFS=';' read -r R_DLG R_TABLE R_COLS R_ROWS R_ADV R_REVBEST R_REVVALS R_FINALBEST <<< "$D"
check "M1 dialog open" "$R_DLG" "1" "the مقایسه button should open the dialog"
check "M2 comparison table renders (2 idea cols + label col = 3 th)" "$R_COLS" "3" "two scored ideas preselected by openCompare"
check "M2b criteria+independents rows = 12 (8+3+final)" "$R_ROWS" "12" "builder renders 8 criteria + 3 independents + final"
check "M3 revenue best-mark on the strict max (85)" "$R_REVBEST" "1|0" "only the unique max carries bg-primary/10"
check "M4 final row marks the higher stored score" "$R_FINALBEST" "1|0" "A finalScore > B finalScore"
check "M5 advisory footer present" "$R_ADV" "1" "the board must say it is advisory"
if [ "$R_TABLE" = "1" ]; then echo "  · revenue row values: $R_REVVALS"; fi

echo "== S56: M6/M7 honest collapse + rebuild =="
# Uncheck the first idea down to ONE selection → the table collapses to the hint.
agent-browser eval "(() => { const boxes = [...document.querySelectorAll('[role=dialog] input[type=checkbox]')]; boxes[0].click(); return boxes.length; })()" >/dev/null 2>&1
sleep 1
M6=$(evraw "(() => {
  const dlg = document.querySelector('[role=dialog]');
  const table = dlg ? dlg.querySelector('table') : null;
  const hint = dlg && dlg.textContent.includes('دست‌کم دو ایده') ? 1 : 0;
  return JSON.stringify({table: !!table, hint});
})()")
D6=$(echo "$M6" | python3 -c '
import sys, json
raw = sys.stdin.read().strip()
try:
    d = json.loads(raw)
    if isinstance(d, str): d = json.loads(d)
    out = d if isinstance(d, dict) else {}
except Exception:
    out = {}
print("1" if out.get("table") else "0", "1" if out.get("hint") else "0", sep="|")')
IFS='|' read -r M6_TABLE M6_HINT <<< "$D6"
check "M6 table honestly collapses at one idea" "$M6_TABLE" "0" "builder returns null below 2 — never a one-column table"
check "M6b honest hint appears" "$M6_HINT" "1" "دست‌کم دو ایده انتخاب کنید"
agent-browser eval "(() => { const boxes = [...document.querySelectorAll('[role=dialog] input[type=checkbox]')]; boxes[0].click(); return 1; })()" >/dev/null 2>&1
sleep 1
M7=$(ev "document.querySelector('[role=dialog] table') ? 1 : 0")
check "M7 table rebuilds after re-check (no residue)" "$M7" "1" "re-checking rebuilds the same comparison"

echo "== S56: console/page errors =="
ERRS=$(agent-browser errors 2>/dev/null | tail -1)
ERRCOUNT="0"
if [ -n "$ERRS" ]; then
  ERRCOUNT=$(echo "$ERRS" | python3 -c 'import sys,json
try:
    d=json.load(sys.stdin)
    if isinstance(d,list): print(len(d))
    elif isinstance(d,dict):
        e=d.get("errors", d.get("data"))
        print(len(e) if isinstance(e,list) else d.get("count","?"))
    else: print("?")
except Exception: print("?")')
fi
check "M8 no console/page errors" "$ERRCOUNT" "0" "agent-browser errors output"

echo
echo "== S56 summary: PASS=$PASS FAIL=$FAIL =="
[ -n "$ISSUES" ] && echo "issues:$ISSUES"
[ "$FAIL" = "0" ] || exit 1
exit 0
