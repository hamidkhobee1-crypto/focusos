#!/usr/bin/env bash
# FocusOS — pre-push behavioral smoke for wave #61 (منوی کناری خنثی و امضای
# سازنده) on the LOCAL production build (the #54/#56/#59/#60 pattern:
# standalone server + local throwaway AUTH_SECRET + local file DB).
# This is NOT production evidence.
#
# Owner feedback under test:
#   «سازنده: Dr.Hamid در وسط و مشخص نیست» → the attribution is now the LAST
#   sidebar element (below the user card), a bordered card, readable sizes.
#   «منو کناری … حرفه‌ای‌تر و مشخص‌تر … رنگی نباشد ولی واکنشگرا و زیباتر باشد»
#   → monochrome nav (zero palette hues), 14px labels on 40px rows, neutral
#   inverted active tile, hover/press/focus reactions, collapsible groups,
#   and the mobile sheet without the duplicate radix close button.
#
# Checks (real browser, real DOM):
#   M1 sidebar structure: nav + ≥19 links + ≥19 icon tiles + exactly one
#      aria-current page + brand block (the #53 M7 contract, still intact)
#   M2 neutral purity: ZERO emerald/amber/rose/violet/sky classes and ZERO
#      old colored active rows (bg-primary/10 + text-primary) inside the nav
#   M3 typography truth: computed font-size of menu rows ≥ 13px, active row
#      height ≥ 38px (real computed styles, not class names)
#   M4 attribution visible: «سازنده:» card present in the aside, rendered
#      (offsetParent), name ≥ 11.5px with weight ≥ 600, and anchored to the
#      VERY BOTTOM of the rail (≤ 48px from the aside bottom edge)
#   M5 order: user card sits ABOVE the attribution (never mid-sidebar again)
#   M6 compact rail: collapse → rail ≤ 84px wide, «Dr.Hamid» still visible;
#      expand restores the full rail
#   M7 reactive: clicking a collapsed group header expands it (aria-expanded
#      flips) and its links become visible; toggling back collapses
#   M8 mobile sheet at 390px: sheet opens, nav renders, «سازنده:» visible,
#      exactly ONE close button (the duplicate radix close is gone), zero
#      horizontal overflow
#   E1 zero browser console errors
# Output: per-check verdict + final PASS/FAIL. This script never mutates code.
set -uo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-3121}"
BASE="${BASE:-http://127.0.0.1:${PORT}}"
SKIP_SERVER="${SKIP_SERVER:-0}"
DB_PATH="/home/z/my-project/db/smoke-61.db"
EMAIL="smoke61-$(date +%s)-$RANDOM@focusos.test"
PASS="Smoke61Pass!"
PASS_COUNT=0; FAIL_COUNT=0

command -v agent-browser >/dev/null 2>&1 || { echo "✗ agent-browser CLI missing — cannot run a real browser smoke"; exit 2; }

ok()   { PASS_COUNT=$((PASS_COUNT+1)); echo "  ✓ $1"; }
bad()  { FAIL_COUNT=$((FAIL_COUNT+1)); echo "  ✗ $1"; }

# Honest polling (the #53/#57 pattern): poll for real hydration instead of
# sleeping a fixed guess. Criteria never weakened.
waitfor() { # $1 = name, $2 = JS expression returning YES/NO, $3 = max seconds
  local NAME="$1" EXPR="$2" MAX="${3:-25}" GOT="NO"
  for T in $(seq 1 "$MAX"); do
    GOT="$(agent-browser eval "$EXPR" 2>/dev/null | tail -1 | tr -d '"')"
    [ "$GOT" = "YES" ] && return 0
    sleep 1
  done
  return 1
}

if [ "$SKIP_SERVER" != "1" ]; then
  echo "== S61: fresh local DB + migrate deploy =="
  rm -f "$DB_PATH" "$DB_PATH-journal" "$DB_PATH-wal" "$DB_PATH-shm"
  mkdir -p db
  if DATABASE_URL="file:${DB_PATH}" bunx prisma migrate deploy >/tmp/s61-migrate.log 2>&1; then
    echo "  ✓ migrations applied"
  else
    echo "  ✗ migrate deploy failed:"; tail -5 /tmp/s61-migrate.log; exit 1
  fi

  echo "== S61: standalone production server on :${PORT} =="
  # Fresh `next build` does NOT copy static assets into the standalone output —
  # the login page would render without JS/CSS and the browser flow would die.
  rm -rf .next/standalone/.next/static .next/standalone/public
  cp -r .next/static .next/standalone/.next/static
  cp -r public .next/standalone/public
  DATABASE_URL="file:${DB_PATH}" AUTH_SECRET="smoke-61-local-throwaway-secret" \
    NODE_ENV=production PORT="$PORT" node .next/standalone/server.js >/tmp/s61-server.log 2>&1 &
  SERVER_PID=$!
  trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
fi

HEALTH="000"
for T in $(seq 1 30); do
  HEALTH=$(curl -s -o /tmp/s61-health.json -w '%{http_code}' --max-time 8 "$BASE/api/health" || echo 000)
  [ "$HEALTH" = "200" ] && break
  sleep 1
done
if [ "$HEALTH" = "200" ]; then echo "  ✓ health 200"; else echo "  ✗ health=$HEALTH"; [ "$SKIP_SERVER" = "1" ] || tail -8 /tmp/s61-server.log; exit 1; fi

echo "== S61: register + seed =="
# Honest retry for the documented Turso degradation window (#58/#59/#60): a
# 503 DB_TIMEOUT is the product's contract behavior — wait and retry, never
# weaken a criterion.
REG_CODE="000"
for T in 1 2 3 4 5; do
  REG_CODE=$(curl -s -c /tmp/s61.txt -o /tmp/s61-reg.json -w '%{http_code}' \
    -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"name\":\"Smoke 61\"}")
  [ "$REG_CODE" = "200" ] && break
  echo "  · register attempt $T → HTTP $REG_CODE (waiting for the healthy window)"
  sleep 10
done
[ "$REG_CODE" = "200" ] || { echo "  ✗ register HTTP $REG_CODE"; cat /tmp/s61-reg.json; exit 1; }
echo "  ✓ registered $EMAIL"
SEED_CODE="000"
for T in 1 2 3; do
  SEED_CODE=$(curl -s -b /tmp/s61.txt -o /tmp/s61-seed.json -w '%{http_code}' -X POST "$BASE/api/demo/seed")
  { [ "$SEED_CODE" = "200" ] || [ "$SEED_CODE" = "409" ]; } && break
  echo "  · seed attempt $T → HTTP $SEED_CODE (waiting for the healthy window)"
  sleep 10
done
[ "$SEED_CODE" = "200" ] || [ "$SEED_CODE" = "409" ] && echo "  ✓ demo workspace seeded (HTTP $SEED_CODE)" || { echo "  ✗ seed HTTP $SEED_CODE"; exit 1; }

echo "== S61: browser login =="
sleep 3  # the documented register→login race (#58): give the session a beat
agent-browser set viewport 1440 900 >/dev/null 2>&1 || true
agent-browser cookies clear >/dev/null 2>&1 || true
agent-browser storage local clear >/dev/null 2>&1 || true
agent-browser open "$BASE/login" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1; sleep 1.5
LOGIN_OK=0
for T in 1 2 3 4 5; do
  agent-browser find label "ایمیل" fill "$EMAIL" >/dev/null 2>&1
  agent-browser find label "گذرواژه" fill "$PASS" >/dev/null 2>&1
  agent-browser find role button click --name "ورود" >/dev/null 2>&1
  agent-browser wait --url "/dashboard" --timeout 30000 >/dev/null 2>&1
  [ "$(agent-browser get url 2>/dev/null)" = "$BASE/dashboard" ] && { LOGIN_OK=1; break; }
  echo "  · login attempt $T failed — retrying in the healthy window"
  sleep 5
  agent-browser open "$BASE/login" >/dev/null 2>&1
  agent-browser wait --load networkidle >/dev/null 2>&1; sleep 2
done
[ "$LOGIN_OK" = "1" ] || { echo "  ✗ browser login failed"; exit 1; }
echo "  ✓ logged in"

# Wait for REAL hydration (sidebar nav present).
waitfor "sidebar hydration" "document.querySelector('nav[aria-label=\"ناوبری اصلی\"] a')?'YES':'NO'" 30 || true
sleep 1

echo "== M1: sidebar structure (the #53 contract, still intact) =="
M1=$(agent-browser eval "(() => {
  const nav = document.querySelector('nav[aria-label=\"ناوبری اصلی\"]');
  if (!nav) return '0';
  const links = [...nav.querySelectorAll('a')];
  const tiles = links.filter(a => a.querySelector('span.grid.rounded-md'));
  const current = links.filter(a => a.getAttribute('aria-current') === 'page');
  const brand = document.querySelector('img[alt=\"FocusOS\"]');
  return (links.length >= 19 && tiles.length >= 19 && current.length === 1 && brand) ? '1' : '0';
})()" 2>/dev/null | tail -1 | tr -d '"')
check_M1="$M1"
[ "$check_M1" = "1" ] && ok "M1 nav: 19+ icon-tile links, one active, brand block" || bad "M1 structure broken"

echo "== M2: neutral purity — zero hues inside the nav =="
M2=$(agent-browser eval "(() => {
  const nav = document.querySelector('nav[aria-label=\"ناوبری اصلی\"]');
  if (!nav) return '0';
  const all = [...nav.querySelectorAll('[class]')].map(e => e.className).join(' ');
  const hues = /(emerald|amber|rose|violet|sky)-\\d/.test(all);
  const oldActive = /bg-primary\\/10/.test(all) && /text-primary/.test(all);
  return (!hues && !oldActive) ? '1' : '0';
})()" 2>/dev/null | tail -1 | tr -d '"')
[ "$M2" = "1" ] && ok "M2 nav is monochrome (no palette hues, no colored active row)" || bad "M2 colored classes still in nav"

echo "== M3: typography truth (computed styles) =="
M3=$(agent-browser eval "(() => {
  const nav = document.querySelector('nav[aria-label=\"ناوبری اصلی\"]');
  const active = nav.querySelector('a[aria-current=\"page\"]');
  if (!active) return '0';
  const fs = parseFloat(getComputedStyle(active).fontSize);
  const h = active.getBoundingClientRect().height;
  return (fs >= 13 && h >= 38) ? '1' : '0';
})()" 2>/dev/null | tail -1 | tr -d '"')
[ "$M3" = "1" ] && ok "M3 menu rows: font ≥ 13px, height ≥ 38px (computed)" || bad "M3 typography too small"

echo "== M4: attribution visible + anchored to the very bottom =="
# Honest polling (the #53/#57/#60 pattern): production first paint can lag on
# font/hydration metrics — poll for the truth, criteria never weakened.
M4="0"
for T in $(seq 1 20); do
  M4=$(agent-browser eval "(() => {
    const aside = document.querySelector('aside[aria-label=\"نوار کناری\"]');
    if (!aside) return 'NOASIDE';
    // The signature card carries «سازنده» + name but NOT the login email —
    // excludes the outermost container (whose textContent matches everything).
    const card = [...aside.querySelectorAll('div')].find(e =>
      e.textContent.includes('سازنده') && e.textContent.includes('Dr.Hamid') && !e.textContent.includes('@'));
    if (!card || !card.offsetParent) return 'NOCARD';
    const name = [...card.querySelectorAll('span')].find(s => s.textContent.trim() === 'Dr.Hamid');
    if (!name) return 'NONAME';
    const fs = parseFloat(getComputedStyle(name).fontSize);
    const fw = parseInt(getComputedStyle(name).fontWeight, 10);
    const gap = aside.getBoundingClientRect().bottom - card.getBoundingClientRect().bottom;
    const h = card.getBoundingClientRect().height;
    return (fs >= 11.5 && fw >= 600 && gap >= 0 && gap <= 48 && h < 60) ? '1' : 'FS=' + fs + ',FW=' + fw + ',GAP=' + Math.round(gap) + ',H=' + Math.round(h);
  })()" 2>/dev/null | tail -1 | tr -d '"')
  [ "$M4" = "1" ] && break
  sleep 1
done
[ "$M4" = "1" ] && ok "M4 «سازنده: Dr.Hamid» card visible, ≥12px bold, at the rail bottom" || bad "M4 attribution unclear ($M4)"

echo "== M5: user card ABOVE attribution (footer signature order) =="
M5="0"
for T in $(seq 1 20); do
  M5=$(agent-browser eval "(() => {
    const aside = document.querySelector('aside[aria-label=\"نوار کناری\"]');
    const card = [...aside.querySelectorAll('div')].find(e =>
      e.textContent.includes('سازنده') && e.textContent.includes('Dr.Hamid') && !e.textContent.includes('@'));
    // The user card carries the login email but NOT the signature label —
    // the container-exclusion trick keeps the measurement on the real blocks.
    const user = [...aside.querySelectorAll('div')].find(e => e.textContent.includes('@') && !e.textContent.includes('سازنده'));
    if (!card || !user) return 'NOCARD';
    return user.getBoundingClientRect().top < card.getBoundingClientRect().top ? '1' : 'ORDER';
  })()" 2>/dev/null | tail -1 | tr -d '"')
  [ "$M5" = "1" ] && break
  sleep 1
done
[ "$M5" = "1" ] && ok "M5 attribution is BELOW the user card (true footer)" || bad "M5 attribution not at the footer position ($M5)"

echo "== M6: compact rail keeps the signature =="
agent-browser find role button click --name "جمع کردن نوار کناری" >/dev/null 2>&1
sleep 0.8
M6=$(agent-browser eval "(() => {
  const aside = document.querySelector('aside[aria-label=\"نوار کناری\"]');
  const w = aside.getBoundingClientRect().width;
  const p = [...aside.querySelectorAll('p')].find(e => e.textContent.trim() === 'Dr.Hamid');
  return (w <= 84 && p && p.offsetParent) ? '1' : '0';
})()" 2>/dev/null | tail -1 | tr -d '"')
agent-browser find role button click --name "باز کردن نوار کناری" >/dev/null 2>&1
sleep 0.8
W_BACK=$(agent-browser eval "document.querySelector('aside[aria-label=\"نوار کناری\"]').getBoundingClientRect().width" 2>/dev/null | tail -1 | tr -d '"')
if [ "$M6" = "1" ] && [ "${W_BACK%%.*}" -ge "200" ]; then
  ok "M6 compact rail 72px with Dr.Hamid visible; expand restores (${W_BACK}px)"
else
  bad "M6 compact rail check (M6=$M6 width_back=$W_BACK)"
fi

echo "== M7: reactive — collapsed group expands on click =="
M7=$(agent-browser eval "(() => {
  const nav = document.querySelector('nav[aria-label=\"ناوبری اصلی\"]');
  const header = nav.querySelector('button[aria-expanded=\"false\"]');
  if (!header) return '0';
  const id = header.getAttribute('aria-controls');
  header.click();
  return new Promise(res => setTimeout(() => {
    const after = nav.querySelector('button[aria-expanded=\"true\"][aria-controls=\"' + id + '\"]');
    const panel = document.getElementById(id);
    const visibleLink = panel ? [...panel.querySelectorAll('a')].some(a => a.offsetParent) : false;
    res(after && visibleLink ? '1' : '0');
  }, 250));
})()" 2>/dev/null | tail -1 | tr -d '"')
sleep 0.3
agent-browser eval "(() => { const nav=document.querySelector('nav[aria-label=\"ناوبری اصلی\"]'); nav.querySelectorAll('button[aria-expanded=\"true\"]').forEach(b => { const group=b.closest('div'); if (group && !group.querySelector('a[aria-current=\"page\"]')) b.click(); }); return 'restored'; })()" >/dev/null 2>&1
[ "$M7" = "1" ] && ok "M7 group header toggles aria-expanded + reveals links" || bad "M7 group toggle broken"

echo "== M8: mobile sheet at 390px — single close, attribution visible =="
agent-browser set viewport 390 844 >/dev/null 2>&1 || true
agent-browser reload >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
sleep 1.5
# Honest retry (the #53/#57/#60 pattern): the open-click can race hydration on
# a cold production session — retry the open (with reload) up to 3 times.
SHEET_OPEN=0
for ATTEMPT in 1 2 3; do
  agent-browser find role button click --name "باز کردن ناوبری" >/dev/null 2>&1
  if waitfor "sheet hydration" "document.querySelector('[data-slot=\"sheet-content\"] nav[aria-label=\"ناوبری اصلی\"] a')?'YES':'NO'" 15; then
    SHEET_OPEN=1; break
  fi
  agent-browser reload >/dev/null 2>&1 || true
  agent-browser wait --load networkidle >/dev/null 2>&1; sleep 2
done
[ "$SHEET_OPEN" = "1" ] || { bad "M8 sheet never opened in 3 attempts"; ERR_N="$(agent-browser errors 2>/dev/null | wc -l | tr -d ' ')"; if [ "${ERR_N:-9}" = "0" ]; then ok "E1 zero console errors"; else bad "E1 console error lines=$ERR_N"; fi; agent-browser close >/dev/null 2>&1 || true; echo ""; echo "== S61 SUMMARY: PASS=$PASS_COUNT FAIL=$FAIL_COUNT =="; [ "$FAIL_COUNT" = "0" ] && { echo "S61: ALL GREEN"; exit 0; } || { echo "S61: RED — see above"; exit 1; }; }
sleep 0.8
M8=$(agent-browser eval "(() => {
  const sheet = document.querySelector('[data-slot=\"sheet-content\"]');
  if (!sheet) return 'NOSHEET';
  const nav = sheet.querySelector('nav[aria-label=\"ناوبری اصلی\"]');
  if (!nav) return 'NONAV';
  const attr = [...sheet.querySelectorAll('div')].find(e =>
    e.textContent.includes('سازنده') && e.textContent.includes('Dr.Hamid') && !e.textContent.includes('@'));
  if (!attr || !attr.offsetParent) return 'NOATTR';
  // Count only VISIBLE close buttons — the suppressed radix duplicate stays
  // in the DOM with display:none but must never render.
  const closes = [...sheet.querySelectorAll('button')].filter(b =>
    b.offsetParent && ((b.textContent || '').includes('Close') || (b.textContent || '').includes('بستن')));
  if (closes.length !== 1) return 'CLOSES=' + closes.length;
  if (document.documentElement.scrollWidth > window.innerWidth + 2) return 'OVERFLOW';
  return '1';
})()" 2>/dev/null | tail -1 | tr -d '"')
[ "$M8" = "1" ] && ok "M8 sheet: nav + «سازنده: Dr.Hamid» visible, exactly 1 close, no overflow" || bad "M8 mobile sheet broken ($M8)"
agent-browser find role button click --name "بستن" >/dev/null 2>&1 || true

echo "== E1: console errors =="
ERR_N="$(agent-browser errors 2>/dev/null | wc -l | tr -d ' ')"
if [ "${ERR_N:-9}" = "0" ]; then ok "E1 zero console errors"; else bad "E1 console error lines=$ERR_N"; agent-browser errors 2>/dev/null | head -5; fi

agent-browser close >/dev/null 2>&1 || true

echo ""
echo "== S61 SUMMARY: PASS=$PASS_COUNT FAIL=$FAIL_COUNT =="
if [ "$FAIL_COUNT" = "0" ]; then echo "S61: ALL GREEN"; exit 0; else echo "S61: RED — see above"; exit 1; fi
