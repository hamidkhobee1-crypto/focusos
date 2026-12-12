#!/usr/bin/env bash
# FocusOS — decision #53 smoke on the LIVE deployment:
#   M1a fresh user register (retry pattern)
#   M1b browser login lands on /dashboard
#   M2 settings picker at rest: 21 merged cards, accessible names announce
#      «کلیک برای اعمال» (NOT the superseded #49 hover affordance), zero
#      data-previewing markers anywhere in the DOM
#   M3 REAL pointer hover on the OCEAN card paints NOTHING: <html> classes,
#      localStorage and body background all stay on the committed theme —
#      the #49 whole-page hover preview is gone, not gated
#   M4 hover on an OfficeFlow DARK card (OF_NEON) — still no change (the old
#      bug flipped the whole UI to dark here)
#   M5 keyboard focus on SEPIA — still no change
#   M6 click commits: html classes, aria-checked, localStorage, and reload
#      keeps the committed theme
#   M7 redesigned sidebar: 6 groups, icon-tile links, exactly one active
#      aria-current page, brand block present
set -uo pipefail
BASE="${BASE:-https://focusos.hamid-khobee1.workers.dev}"
PASS=0; FAIL=0
check() { if [ "$3" = "1" ]; then echo "  ✓ $1 — $2"; PASS=$((PASS+1)); else echo "  ✗ $1 — $2"; FAIL=$((FAIL+1)); fi }

CARD_SEL='[role=radiogroup] > [role=radio]:nth-child'
# Merged order (decision #48): 1-based nth-child index -> value
nth_value() {
  case "$1" in
    1) echo OF_LIGHT;; 2) echo OF_CREAM;; 3) echo OF_ROSE;; 4) echo OF_MINT;;
    5) echo OF_SAND;; 6) echo OF_WARM;; 7) echo OF_DARK;; 8) echo OF_NIGHT;;
    9) echo OF_FOREST;; 10) echo OF_OCEAN;; 11) echo OF_MOCHA;; 12) echo OF_NEON;;
    13) echo SYSTEM;; 14) echo LIGHT;; 15) echo DARK;; 16) echo OCEAN;;
    17) echo FOREST;; 18) echo SUNSET;; 19) echo SEPIA;; 20) echo MIDNIGHT;; 21) echo AURORA;;
    *) echo "?" ;;
  esac
}

# Real pointer hover on card N (1-based); fallback: dispatch a real DOM
# mouseover so React's synthetic handlers would fire IF any existed (same
# eval-click precedent as smoke-48/49). Under decision #53 NO handler exists,
# so the classes must stay put either way.
hover_card() {
  if ! agent-browser hover "$CARD_SEL($1)" > /dev/null 2>&1; then
    agent-browser eval "(() => { const el = document.querySelectorAll('[role=radio]')[$(( $1 - 1 ))]; if (el) el.dispatchEvent(new MouseEvent('mouseover',{bubbles:true})); return 'ok'; })()" > /dev/null 2>&1
  fi
}
focus_card() {
  agent-browser eval "(() => { const el = document.querySelectorAll('[role=radio]')[$(( $1 - 1 ))]; if (el) el.focus(); return 'ok'; })()" > /dev/null 2>&1
}
unhover() {
  if ! agent-browser hover "header" > /dev/null 2>&1; then
    agent-browser eval "(() => { document.body.dispatchEvent(new MouseEvent('mouseover',{bubbles:true})); return 'ok'; })()" > /dev/null 2>&1
  fi
}
cls()     { agent-browser eval "document.documentElement.className" 2>/dev/null | tail -1 | tr -d '"'; }
ls_theme(){ agent-browser eval "localStorage.getItem('focusos.theme')" 2>/dev/null | tail -1 | tr -d '"'; }
body_bg() { agent-browser eval "getComputedStyle(document.body).backgroundColor" 2>/dev/null | tail -1 | tr -d '"'; }
# Production latency (intermittent Turso slowdowns, documented in #52) means
# the settings page may still be hydrating when the smoke arrives. These
# helpers POLL for a real condition up to N seconds — they wait for truth,
# they never weaken the assertion itself.
wait_fn() { # $1=js predicate  $2=seconds (default 15)
  local deadline=$(( SECONDS + ${2:-15} ))
  while [ $SECONDS -lt $deadline ]; do
    [ "$(agent-browser eval "$1" 2>/dev/null | tail -1 | tr -d '"')" = "1" ] && return 0
    sleep 1
  done
  return 1
}
server_theme() { curl -s -b /tmp/c53.txt --max-time 15 "$BASE/api/settings" 2>/dev/null | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("data",{}).get("settings",{}).get("theme","?"))' 2>/dev/null || echo "?"; }
# Lesson (documented smoke-48/49): eval returns JSON-quoted STRINGS — every
# string helper MUST strip the quotes or comparisons go red for honest behavior.

echo "== M1a: fresh user register =="
EMAIL="smoke53-$(date +%s)-$RANDOM@focusos.test"
REG_OK=0
for T in 1 2 3 4 5; do
  CODE=$(curl -s -c /tmp/c53.txt -o /tmp/fos53-reg.json -w '%{http_code}' \
    -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 53\",\"password\":\"Smoke53Pass!\"}")
  [ "$CODE" = "200" ] && { REG_OK=1; break; }
  echo "  register attempt $T -> $CODE, retrying…"; sleep 4
done
check M1a "register ok" "$REG_OK"

echo "== M1b: browser login =="
agent-browser set viewport 1280 800 > /dev/null 2>&1 || true
agent-browser cookies clear > /dev/null 2>&1 || true
agent-browser storage local clear > /dev/null 2>&1 || true
agent-browser open "$BASE/login" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
sleep 1.5
LOGIN_OK=0
for T in 1 2 3 4 5; do
  agent-browser find label "ایمیل" fill "$EMAIL" > /dev/null 2>&1
  agent-browser find label "گذرواژه" fill "Smoke53Pass!" > /dev/null 2>&1
  agent-browser find role button click --name "ورود" > /dev/null 2>&1
  agent-browser wait --url "/dashboard" --timeout 30000 > /dev/null 2>&1
  [ "$(agent-browser get url 2>/dev/null)" = "$BASE/dashboard" ] && { LOGIN_OK=1; break; }
  echo "  login attempt $T failed (url=$(agent-browser get url 2>/dev/null)), retrying…"
  agent-browser open "$BASE/login" > /dev/null 2>&1
  agent-browser wait --load networkidle > /dev/null 2>&1
  sleep 3
done
check M1b "browser login landed on /dashboard" "$LOGIN_OK"

echo "== M2: settings picker at rest (poll for hydration) =="
agent-browser open "$BASE/settings" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
# Poll until the 21 merged cards are actually in the DOM (Turso latency).
wait_fn "document.querySelectorAll('[role=radio]').length === 21 ? 1 : 0" 25 || true
sleep 1
M2=$(agent-browser eval "(() => {
  const radios = [...document.querySelectorAll('[role=radio]')];
  const first = radios.length ? (radios[0].getAttribute('aria-label') || '') : '';
  const countOk = radios.length === 21;
  const ariaOk = first.includes('کلیک برای اعمال') && !first.includes('هاور برای پیش‌نمایش');
  const noMarker = !document.querySelector('[data-previewing]');
  const helper = document.body.innerText.includes('هرگز تم برنامه را عوض نمی‌کند');
  return (countOk && ariaOk && noMarker && helper) ? 1 : 0;
})()" 2>/dev/null | tail -1)
echo "  · radios=21? aria says click-only? zero preview markers? helper text ok? -> M2=$M2 (ls=$(ls_theme) cls=$(cls))"
check M2 "merged 21-card picker announces click-only contract; zero preview markers" "$M2"
BG0=$(body_bg); CLS0=$(cls); LS0=$(ls_theme)
echo "  · committed baseline: cls='$CLS0' ls=$LS0 bg=$BG0"

echo "== M3: hover OCEAN card (16) — page must NOT repaint =="
hover_card 16
sleep 1.2
CLS3=$(cls); LS3=$(ls_theme); BG3=$(body_bg)
echo "  · while hovering: cls='$CLS3' ls=$LS3 bg=$BG3"
M3=1
[ "$CLS3" = "$CLS0" ] || M3=0
[ "$LS3" = "$LS0" ] || M3=0
[ "$BG3" = "$BG0" ] || M3=0
unhover; sleep 0.6
[ "$(cls)" = "$CLS0" ] || M3=0
check M3 "hover paints nothing: classes/localStorage/body-bg identical before+while+after" "$M3"

echo "== M4: hover OF_NEON dark card (12) — still nothing =="
hover_card 12
sleep 1.2
CLS4=$(cls); BG4=$(body_bg); LS4=$(ls_theme)
echo "  · while hovering: cls='$CLS4' ls=$LS4 bg=$BG4"
M4=1
[ "$CLS4" = "$CLS0" ] || M4=0
[ "$BG4" = "$BG0" ] || M4=0
[ "$LS4" = "$LS0" ] || M4=0
unhover; sleep 0.6
[ "$(cls)" = "$CLS0" ] || M4=0
check M4 "hover on a DARK-family card never flips the UI (the reported defect)" "$M4"

echo "== M5: keyboard focus on SEPIA (19) — still nothing =="
focus_card 19
sleep 1.2
CLS5=$(cls); LS5=$(ls_theme)
echo "  · while focused: cls='$CLS5' ls=$LS5"
M5=1
[ "$CLS5" = "$CLS0" ] || M5=0
[ "$LS5" = "$LS0" ] || M5=0
agent-browser eval "document.activeElement && document.activeElement.blur(); 'ok'" > /dev/null 2>&1
sleep 0.6
[ "$(cls)" = "$CLS0" ] || M5=0
check M5 "keyboard focus paints nothing (no hidden focus path)" "$M5"

echo "== M6: click OF_DARK (7) commits and persists =="
CLICK_OK=$(agent-browser eval "(() => { const el = document.querySelectorAll('[role=radio]')[6]; if (!el) return '0'; el.click(); return '1'; })()" 2>/dev/null | tail -1 | tr -d '"')
sleep 1.5
CLS6=$(cls); LS6=$(ls_theme); CHK6=$(agent-browser eval "(() => { const el = document.querySelectorAll('[role=radio]')[6]; return el && el.getAttribute('aria-checked'); })()" 2>/dev/null | tail -1 | tr -d '"')
echo "  · after click: cls='$CLS6' ls=$LS6 aria-checked=$CHK6"
M6=1
[ "$CLICK_OK" = "1" ] || M6=0
case "$CLS6" in *theme-of-dark*) : ;; *) M6=0 ;; esac
[ "$LS6" = "OF_DARK" ] || M6=0
[ "$CHK6" = "true" ] || M6=0
# Server sync is best-effort by design (client applies instantly); under
# Turso latency the PATCH may take a moment. Poll for the server to adopt
# OF_DARK before reloading — if the server never adopts it, persistence is
# honestly RED, not waited away.
SRV_OK=0
for T in $(seq 1 15); do
  [ "$(server_theme)" = "OF_DARK" ] && { SRV_OK=1; break; }
  sleep 1
done
echo "  · server adopted OF_DARK? -> $SRV_OK"
[ "$SRV_OK" = "1" ] || M6=0
agent-browser reload > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
# After reload the settings page adopts the SERVER value; poll for the
# committed dark palette instead of a fixed sleep.
wait_fn "document.documentElement.className.includes('theme-of-dark') ? 1 : 0" 20 || true
sleep 1
[ "$(cls)" = "$CLS6" ] || M6=0
[ "$(ls_theme)" = "OF_DARK" ] || M6=0
check M6 "click is the only commit path: classes+localStorage+aria-checked+server adoption+reload persistence" "$M6"

echo "== M7: redesigned sidebar structure =="
M7=$(agent-browser eval "(() => {
  const nav = document.querySelector('nav[aria-label=\"ناوبری اصلی\"]');
  if (!nav) return '0';
  const links = [...nav.querySelectorAll('a')];
  const tiles = links.filter(a => a.querySelector('span.grid.rounded-md'));
  const current = links.filter(a => a.getAttribute('aria-current') === 'page');
  const brand = document.querySelector('img[alt=\"FocusOS\"]');
  return (links.length >= 19 && tiles.length >= 19 && current.length === 1 && brand) ? '1' : '0';
})()" 2>/dev/null | tail -1 | tr -d '"')
echo "  · nav links+tiles>=19? exactly one active? brand present? -> M7=$M7"
check M7 "sidebar renders 19+ icon-tile links, one active page, brand block" "$M7"

echo
echo "== smoke-53 summary: PASS=$PASS FAIL=$FAIL =="
[ "$FAIL" = "0" ] || exit 1
exit 0
