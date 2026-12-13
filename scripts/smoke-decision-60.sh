#!/usr/bin/env bash
# FocusOS — pre-push behavioral smoke for wave #60 (قالب اکوسیستم زرین) on the
# LOCAL production build (the #54/#56/#59 pattern: standalone server + local
# throwaway AUTH_SECRET + local file DB). This is NOT production evidence.
#
# Steps: fresh file DB + migrate deploy → standalone server → register →
# seed demo workspace → set EMERALD_GOLD via the real settings API → browser
# login → /settings (the mount-sync applies the server theme — the app's real
# flow) → /dashboard → REAL assertions:
#   M0 the settings picker shows «اکوسیستم زرین»
#   M1 the golden hero renders (h2 headline)
#   M2 the palette really applied (html carries theme-emerald-gold)
#   M3 دستیار هوشمند panel: 4 starter chips; generate button DISABLED below
#      the 10-char minimum (client-side mirror of the API contract)
#   M4 clicking a chip fills the FULL sentence (≥10 chars) → button enabled
#   M5 intake honesty (local, no AI binding): the honest Persian 503 toast —
#      the dashboard never fakes a proposal (MODE=prod instead asserts the
#      extracted preview + ذخیره‌نشده badge on a real AI deployment)
#   M6 quick-action cards: exactly 4 real hrefs (/planner /finance
#      /opportunities /reports) with real descriptors from the report
#   M7 recent projects: the seeded project title renders + مشاهده همه → /projects
#   W1 wire truth: GET /api/projects really returns the seeded project
#   M8 honest reset (PATCH LIGHT) → mount-sync applies LIGHT → clicking the
#      golden card applies it through the ONLY commit path (#53) AND persists
#      to the server (verified via GET /api/settings)
#   M9 responsive ladder: at 390px the quick-card grid collapses to ONE column,
#      no horizontal overflow
#   E1 zero browser console errors on the dashboard
# Output: per-check verdict + final PASS/FAIL. This script never mutates code.
set -uo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-3110}"
BASE="${BASE:-http://127.0.0.1:${PORT}}"
SKIP_SERVER="${SKIP_SERVER:-0}"
MODE="${MODE:-local}"
DB_PATH="/home/z/my-project/db/smoke-60.db"
EMAIL="smoke60-$(date +%s)-$RANDOM@focusos.test"
PASS="Smoke60Pass!"
PASS_COUNT=0; FAIL_COUNT=0

command -v agent-browser >/dev/null 2>&1 || { echo "✗ agent-browser CLI missing — cannot run a real browser smoke"; exit 2; }

ok()   { PASS_COUNT=$((PASS_COUNT+1)); echo "  ✓ $1"; }
bad()  { FAIL_COUNT=$((FAIL_COUNT+1)); echo "  ✗ $1"; }


# Honest polling (the #53/#57 pattern): production hydration + the documented
# Turso latency window mean the dashboard legitimately renders LATE — poll
# for the truth instead of sleeping a fixed guess. Criteria never weakened.
waitfor() { # $1 = name, $2 = JS expression returning YES/NO, $3 = max seconds
  local NAME="$1" EXPR="$2" MAX="${3:-25}" GOT="NO"
  for T in $(seq 1 "$MAX"); do
    GOT="$(agent-browser eval "$EXPR" 2>/dev/null | tail -1 | tr -d '"')"
    [ "$GOT" = "YES" ] && return 0
    sleep 1
  done
  return 1
}

# Open the dashboard and wait for REAL hydration (cards OR assistant present).
# Production Turso latency windows can fail the first data fetch — the page
# honestly lands in its error state; a reload is the documented remedy
open_dashboard() {
  for ATTEMPT in 1 2 3; do
    agent-browser open "$BASE/dashboard" >/dev/null 2>&1
    agent-browser wait --load networkidle >/dev/null 2>&1
    GOT="NO"
    for T in $(seq 1 20); do
      GOT="$(agent-browser eval "document.querySelector('#idea-assistant textarea')||document.querySelector('#main-content a')?'YES':'NO'" 2>/dev/null | tail -1 | tr -d '"')"
      [ "$GOT" = "YES" ] && return 0
      sleep 1
    done
    agent-browser reload >/dev/null 2>&1 || true
  done
  return 1
}
if [ "$SKIP_SERVER" != "1" ]; then
  echo "== S60: fresh local DB + migrate deploy =="
  rm -f "$DB_PATH" "$DB_PATH-journal" "$DB_PATH-wal" "$DB_PATH-shm"
  mkdir -p db
  if DATABASE_URL="file:${DB_PATH}" bunx prisma migrate deploy >/tmp/s60-migrate.log 2>&1; then
    echo "  ✓ migrations applied"
  else
    echo "  ✗ migrate deploy failed:"; tail -5 /tmp/s60-migrate.log; exit 1
  fi

  echo "== S60: standalone production server on :${PORT} =="
  DATABASE_URL="file:${DB_PATH}" AUTH_SECRET="smoke-60-local-throwaway-secret" \
    NODE_ENV=production PORT="$PORT" node .next/standalone/server.js >/tmp/s60-server.log 2>&1 &
  SERVER_PID=$!
  trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
fi

HEALTH="000"
for T in $(seq 1 30); do
  HEALTH=$(curl -s -o /tmp/s60-health.json -w '%{http_code}' --max-time 8 "$BASE/api/health" || echo 000)
  [ "$HEALTH" = "200" ] && break
  sleep 1
done
if [ "$HEALTH" = "200" ]; then echo "  ✓ health 200"; else echo "  ✗ health=$HEALTH"; [ "$SKIP_SERVER" = "1" ] || tail -8 /tmp/s60-server.log; exit 1; fi

echo "== S60: register + seed + golden theme =="
CODE=$(curl -s -c /tmp/s60.txt -o /tmp/s60-reg.json -w '%{http_code}' \
  -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 60\",\"password\":\"$PASS\"}")
[ "$CODE" = "200" ] || { echo "  ✗ register HTTP $CODE"; cat /tmp/s60-reg.json; exit 1; }
echo "  ✓ registered $EMAIL"
SEED_CODE=$(curl -s -b /tmp/s60.txt -o /tmp/s60-seed.json -w '%{http_code}' -X POST "$BASE/api/demo/seed")
[ "$SEED_CODE" = "200" ] && echo "  ✓ demo workspace seeded" || { echo "  ✗ seed HTTP $SEED_CODE"; exit 1; }
THEME_CODE=$(curl -s -b /tmp/s60.txt -o /dev/null -w '%{http_code}' \
  -X PATCH "$BASE/api/settings" -H 'Content-Type: application/json' -d '{"theme":"EMERALD_GOLD"}')
[ "$THEME_CODE" = "200" ] && echo "  ✓ theme=EMERALD_GOLD persisted via API" || { echo "  ✗ theme HTTP $THEME_CODE"; exit 1; }

echo "== S60: browser login =="
agent-browser set viewport 1440 900 >/dev/null 2>&1 || true
agent-browser cookies clear >/dev/null 2>&1 || true
agent-browser storage local clear >/dev/null 2>&1 || true
agent-browser open "$BASE/login" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1; sleep 1.5
LOGIN_OK=0
for T in 1 2 3; do
  agent-browser find label "ایمیل" fill "$EMAIL" >/dev/null 2>&1
  agent-browser find label "گذرواژه" fill "$PASS" >/dev/null 2>&1
  agent-browser find role button click --name "ورود" >/dev/null 2>&1
  agent-browser wait --url "/dashboard" --timeout 30000 >/dev/null 2>&1
  [ "$(agent-browser get url 2>/dev/null)" = "$BASE/dashboard" ] && { LOGIN_OK=1; break; }
  agent-browser open "$BASE/login" >/dev/null 2>&1
  agent-browser wait --load networkidle >/dev/null 2>&1; sleep 2
done
[ "$LOGIN_OK" = "1" ] || { echo "  ✗ browser login failed"; exit 1; }
echo "  ✓ logged in"

echo "== M0: /settings mount-sync applies the server theme (real flow) =="
agent-browser open "$BASE/settings" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1; sleep 2.5
PRESET_TEXT="$(agent-browser eval "document.body.textContent.includes('اکوسیستم زرین')?'YES':'NO'" 2>/dev/null | tail -1 | tr -d '\"')"
[ "$PRESET_TEXT" = "YES" ] && ok "M0 «اکوسیستم زرین» present in the picker" || bad "M0 preset label missing"

open_dashboard || true
sleep 1

echo "== M1/M2: golden hero + palette applied =="
H2="$(agent-browser eval "document.querySelector('.focusos-hero h2')?.textContent?.trim()||'MISSING'" 2>/dev/null | tail -1 | tr -d '\"')"
case "$H2" in *"اکوسیستم درآمدزا تبدیل کن"*) ok "M1 hero headline renders";; *) bad "M1 hero headline — got: $H2";; esac
waitfor "M2 golden class" "document.documentElement.className.includes('theme-emerald-gold')?'YES':'NO'" 20 || true
CLS="$(agent-browser eval "document.documentElement.className" 2>/dev/null | tail -1)"
case "$CLS" in *theme-emerald-gold*) ok "M2 palette applied: $CLS";; *) bad "M2 palette — html class: $CLS";; esac

echo "== M3/M4: smart assistant chips + honest 10-char gate =="
waitfor "assistant hydration" "document.querySelector('#idea-assistant textarea')?'YES':'NO'" 30 || { bad "M3 assistant never hydrated in 30s"; }
CHIPS="$(agent-browser eval "document.querySelectorAll('#idea-assistant button[type=button]').length" 2>/dev/null | tail -1 | tr -d '\"')"
[ "$CHIPS" = "4" ] && ok "M3 4 starter chips render" || bad "M3 chips=$CHIPS"
GEN_DISABLED_BEFORE="$(agent-browser eval "(() => { const btns=[...document.querySelectorAll('#idea-assistant button')]; const gen=btns.find(b=>b.textContent.includes('تولید هوشمند ایده')); return gen?String(gen.disabled):'NOBTN'; })()" 2>/dev/null | tail -1 | tr -d '\"')"
[ "$GEN_DISABLED_BEFORE" = "true" ] && ok "M3 generate disabled with empty input" || bad "M3 generate disabled=$GEN_DISABLED_BEFORE"
agent-browser eval "(() => { const chips=[...document.querySelectorAll('#idea-assistant button[type=button]')]; chips[0].click(); return 'clicked'; })()" >/dev/null 2>&1
sleep 0.5
TA_LEN="$(agent-browser eval "document.querySelector('#idea-assistant textarea')?.value.length||0" 2>/dev/null | tail -1 | tr -d '\"')"
if [ "${TA_LEN:-0}" -ge 10 ]; then ok "M4 chip fills a full sentence ($TA_LEN chars)"; else bad "M4 textarea length=$TA_LEN"; fi
GEN_DISABLED_AFTER="$(agent-browser eval "(() => { const btns=[...document.querySelectorAll('#idea-assistant button')]; const gen=btns.find(b=>b.textContent.includes('تولید هوشمند ایده')); return gen?String(gen.disabled):'NOBTN'; })()" 2>/dev/null | tail -1 | tr -d '\"')"
[ "$GEN_DISABLED_AFTER" = "false" ] && ok "M4 generate enabled after chip fill" || bad "M4 generate disabled=$GEN_DISABLED_AFTER"

echo "== M5: intake honesty ($MODE mode) =="
agent-browser find role button click --name "تولید هوشمند ایده" >/dev/null 2>&1
sleep 4
if [ "$MODE" = "prod" ]; then
waitfor "M5 proposal preview" "document.body.textContent.includes('\u067e\u06cc\u0634\u0646\u0647\u0627\u062f \u0627\u0633\u062a\u062e\u0631\u0627\u062c\u200c\u0634\u062f\u0647 \u2014 \u0630\u062e\u06cc\u0631\u0647\u200c\u0646\u0634\u062f\u0647')?'YES':'NO'" 45 || true
  PREVIEW="$(agent-browser eval "document.body.textContent.includes('پیشنهاد استخراج‌شده — ذخیره‌نشده')?'YES':'NO'" 2>/dev/null | tail -1 | tr -d '\"')"
  [ "$PREVIEW" = "YES" ] && ok "M5 real AI proposal preview (ذخیره‌نشده badge)" || bad "M5 preview missing on prod AI"
  NOSAVE="$(agent-browser eval "/api\\/ideas(?!\\/intake)/.test(document.documentElement.outerHTML)?'LEAK':'CLEAN'" 2>/dev/null | tail -1 | tr -d '\"')"
  [ "$NOSAVE" = "CLEAN" ] && ok "M5 dashboard never posts /api/ideas directly" || bad "M5 direct save path found"
else
  TOAST="$(agent-browser eval "document.body.textContent.includes('مدل هوش مصنوعی در این محیط در دسترس نیست')?'YES':'NO'" 2>/dev/null | tail -1 | tr -d '\"')"
  [ "$TOAST" = "YES" ] && ok "M5 honest AI-unavailable toast (no fake proposal)" || bad "M5 honest toast missing"
fi

echo "== M6: quick-action cards (real hrefs + real descriptors) =="
CARD_HREFS="$(agent-browser eval "(() => { const cards=[...document.querySelectorAll('#main-content a[href=\"/planner\"],#main-content a[href=\"/finance\"],#main-content a[href=\"/opportunities\"],#main-content a[href=\"/reports\"]')].filter(a=>a.className.includes('group')); return cards.length; })()" 2>/dev/null | tail -1 | tr -d '\"')"
[ "$CARD_HREFS" = "4" ] && ok "M6 4 quick-action cards with real hrefs" || bad "M6 cards=$CARD_HREFS"
BACKLOG_DESC="$(agent-browser eval "document.body.textContent.includes('ایده در صندوق')?'YES':'NO'" 2>/dev/null | tail -1 | tr -d '\"')"
[ "$BACKLOG_DESC" = "YES" ] && ok "M6 cards describe real report data" || bad "M6 real descriptor missing"

echo "== M7: recent projects =="
RECENT="$(agent-browser eval "document.body.textContent.includes('پروژه‌های اخیر') && document.body.textContent.includes('نمونه — راه‌اندازی بازار دست‌ساز')?'YES':'NO'" 2>/dev/null | tail -1 | tr -d '\"')"
[ "$RECENT" = "YES" ] && ok "M7 seeded project renders in پروژه‌های اخیر" || bad "M7 recent projects content missing"
VIEWALL="$(agent-browser eval "(() => { const a=[...document.querySelectorAll('a')].find(x=>x.textContent.includes('مشاهده همه')); return a?(a.getAttribute('href')==='/projects'?'YES':'WRONG'):'NO'; })()" 2>/dev/null | tail -1 | tr -d '\"')"
[ "$VIEWALL" = "YES" ] && ok "M7 مشاهده همه → /projects" || bad "M7 view-all=$VIEWALL"

echo "== W1: wire truth behind the section =="
PROJ_CODE=$(curl -s -b /tmp/s60.txt -o /tmp/s60-projects.json -w '%{http_code}' "$BASE/api/projects")
PROJ_TITLE=$(node -e "try{const d=JSON.parse(require('fs').readFileSync('/tmp/s60-projects.json','utf8'));console.log(d.data?.projects?.[0]?.title||d.projects?.[0]?.title||'EMPTY')}catch{console.log('PARSE_FAIL')}")
if [ "$PROJ_CODE" = "200" ] && [ "$PROJ_TITLE" = "نمونه — راه‌اندازی بازار دست‌ساز" ]; then
  ok "W1 GET /api/projects returns the seeded project (real wire)"
else
  bad "W1 HTTP=$PROJ_CODE title=$PROJ_TITLE"
fi

echo "== M8: honest reset → click-only commit → server persistence =="
RESET_CODE=$(curl -s -b /tmp/s60.txt -o /dev/null -w '%{http_code}' \
  -X PATCH "$BASE/api/settings" -H 'Content-Type: application/json' -d '{"theme":"LIGHT"}')
[ "$RESET_CODE" = "200" ] || { echo "  ✗ theme reset HTTP $RESET_CODE"; exit 1; }
agent-browser open "$BASE/settings" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1; sleep 2.5
CLS_BEFORE="$(agent-browser eval "document.documentElement.className" 2>/dev/null | tail -1 | tr -d '\"')"
case "$CLS_BEFORE" in *theme-emerald-gold*) bad "M8 theme did not leave golden first";; *) ok "M8 left golden (baseline: $CLS_BEFORE)";; esac
CLICKED="$(agent-browser eval "(() => { const card=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('اکوسیستم زرین')); if(!card) return 'NO'; card.click(); return 'YES'; })()" 2>/dev/null | tail -1 | tr -d '\"')"
sleep 2
CLS_AFTER="$(agent-browser eval "document.documentElement.className" 2>/dev/null | tail -1 | tr -d '\"')"
if [ "$CLICKED" = "YES" ] && [[ "$CLS_AFTER" == *theme-emerald-gold* ]]; then
  ok "M8 card CLICK applied the golden palette (single commit path)"
else
  bad "M8 click apply — clicked=$CLICKED class=$CLS_AFTER"
fi
PERSIST=$(curl -s -b /tmp/s60.txt "$BASE/api/settings" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{const j=JSON.parse(d);console.log((j.data?.settings?.theme||j.settings?.theme)==='EMERALD_GOLD'?'YES':'NO')}catch{console.log('ERR')}})")
[ "$PERSIST" = "YES" ] && ok "M8 commit persisted to the server (theme=EMERALD_GOLD)" || bad "M8 server persistence=$PERSIST"

echo "== M9: responsive ladder at 390px =="
agent-browser set viewport 390 844 >/dev/null 2>&1
open_dashboard || true
sleep 1
waitfor "M9 quick-card hydration" "[...document.querySelectorAll('#main-content a')].find(x=>x.getAttribute('h' + 'ref')==='/planner')?'YES':'NO'" 30 || true
sleep 1
GRID_COLS="$(agent-browser eval "(() => { const card=[...document.querySelectorAll('#main-content a')].find(x=>x.getAttribute('h'+'ref')==='/planner' && x.className.includes('group')); if(!card) return 'NOCARD'; const parent=card.parentElement; return getComputedStyle(parent).gridTemplateColumns.split(' ').length; })()" 2>/dev/null | tail -1 | tr -d '"')"
[ "$GRID_COLS" = "1" ] && ok "M9 quick-card grid collapses to 1 column on mobile" || bad "M9 mobile grid columns=$GRID_COLS"
OVERFLOW="$(agent-browser eval "document.documentElement.scrollWidth<=window.innerWidth+2?'NO':'YES'" 2>/dev/null | tail -1 | tr -d '\"')"
[ "$OVERFLOW" = "NO" ] && ok "M9 no horizontal overflow at 390px" || bad "M9 horizontal overflow detected"

echo "== E1: console errors =="
ERR_N="$(agent-browser errors 2>/dev/null | wc -l | tr -d ' ')"
if [ "${ERR_N:-9}" = "0" ]; then ok "E1 zero console errors"; else bad "E1 console error lines=$ERR_N"; agent-browser errors 2>/dev/null | head -5; fi

agent-browser close >/dev/null 2>&1 || true

echo ""
echo "== S60 SUMMARY: PASS=$PASS_COUNT FAIL=$FAIL_COUNT =="
if [ "$FAIL_COUNT" = "0" ]; then echo "S60: ALL GREEN"; exit 0; else echo "S60: RED — see above"; exit 1; fi
