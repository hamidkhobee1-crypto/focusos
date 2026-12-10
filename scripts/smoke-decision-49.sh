#!/usr/bin/env bash
# FocusOS — decision #49 smoke on the LIVE deployment:
#   M1a fresh user register (retry pattern)
#   M1b browser login lands on /dashboard
#   M2 settings picker: 21 merged cards, preview affordance announced in the
#      accessible name, no preview marker active at rest
#   M3a REAL pointer hover on OCEAN card paints the palette across <html>
#      (theme-ocean, dark base REPLACED, body bg actually changes) while
#      localStorage keeps the committed value — a preview is never a choice
#   M3b leaving the card restores the committed palette EXACTLY (classes,
#      body bg, marker gone)
#   M4 hover on an OfficeFlow DARK card (OF_NEON) paints dark+family+palette;
#      leaving restores; localStorage never moves
#   M5 keyboard focus preview (SEPIA): real focus paints, blur restores
#   M6 click commits: localStorage=OCEAN, aria-checked, server GET theme=OCEAN
#   M7 reload keeps the committed theme
#   M8 after committing OCEAN, hover FOREST then leave: cancel restores the
#      COMMITTED palette (theme-ocean), not a hardcoded default
set -uo pipefail
BASE="https://focusos.hamid-khobee1.workers.dev"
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
# mouseover so React's synthetic onMouseEnter still fires (same eval-click
# precedent as smoke-48).
hover_card() {
  if ! agent-browser hover "$CARD_SEL($1)" > /dev/null 2>&1; then
    agent-browser eval "(() => { const el = document.querySelectorAll('[role=radio]')[$(( $1 - 1 ))]; if (el) el.dispatchEvent(new MouseEvent('mouseover',{bubbles:true})); return 'ok'; })()" > /dev/null 2>&1
  fi
}
unhover() {
  if ! agent-browser hover "header" > /dev/null 2>&1; then
    agent-browser eval "(() => { document.body.dispatchEvent(new MouseEvent('mouseover',{bubbles:true})); return 'ok'; })()" > /dev/null 2>&1
  fi
}
cls()     { agent-browser eval "document.documentElement.className" 2>/dev/null | tail -1 | tr -d '"'; }
ls_theme(){ agent-browser eval "localStorage.getItem('focusos.theme')" 2>/dev/null | tail -1 | tr -d '"'; }
group_marker() { agent-browser eval "(() => { const g = document.querySelector('[role=radiogroup]'); return g && g.hasAttribute('data-previewing') ? g.getAttribute('data-previewing') : 'none'; })()" 2>/dev/null | tail -1 | tr -d '"'; }
card_marker()  { agent-browser eval "(() => { const c = document.querySelectorAll('[role=radio]')[$(( $1 - 1 ))]; return c && c.hasAttribute('data-previewing') ? 'true' : 'false'; })()" 2>/dev/null | tail -1 | tr -d '"'; }
body_bg() { agent-browser eval "getComputedStyle(document.body).backgroundColor" 2>/dev/null | tail -1 | tr -d '"'; }
# Lesson (documented smoke-48 + re-learned here): eval returns JSON-quoted
# STRINGS ("theme-ocean") — every string helper MUST strip the quotes or the
# string comparisons go red for honest behavior. Numbers/booleans come bare.

echo "== M1a: fresh user register =="
EMAIL="smoke49-$(date +%s)-$RANDOM@focusos.test"
REG_OK=0
for T in 1 2 3 4 5; do
  CODE=$(curl -s -c /tmp/c49.txt -o /tmp/fos49-reg.json -w '%{http_code}' \
    -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 49\",\"password\":\"Smoke49Pass!\"}")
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
  agent-browser find label "گذرواژه" fill "Smoke49Pass!" > /dev/null 2>&1
  agent-browser find role button click --name "ورود" > /dev/null 2>&1
  agent-browser wait --url "/dashboard" --timeout 30000 > /dev/null 2>&1
  [ "$(agent-browser get url 2>/dev/null)" = "$BASE/dashboard" ] && { LOGIN_OK=1; break; }
  echo "  login attempt $T failed (url=$(agent-browser get url 2>/dev/null)), retrying…"
  agent-browser open "$BASE/login" > /dev/null 2>&1
  agent-browser wait --load networkidle > /dev/null 2>&1
  sleep 3
done
check M1b "browser login landed on /dashboard" "$LOGIN_OK"

echo "== M2: settings picker at rest =="
agent-browser open "$BASE/settings" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
sleep 2.5
M2=$(agent-browser eval "(() => {
  const radios = [...document.querySelectorAll('[role=radio]')];
  const first = radios.length ? (radios[0].getAttribute('aria-label') || '') : '';
  const g = document.querySelector('[role=radiogroup]');
  const countOk = radios.length === 21;
  const ariaOk = first.includes('هاور برای پیش‌نمایش');
  const restOk = g && !g.hasAttribute('data-previewing');
  return (countOk && ariaOk && restOk) ? 1 : 0;
})()" 2>/dev/null | tail -1)
echo "  · radios=21? aria affords preview? marker at rest absent? -> M2=$M2 (ls=$(ls_theme) cls=$(cls))"
check M2 "merged 21-card picker announces live-preview affordance; no marker at rest" "$M2"
BG_DARK=$(body_bg)
echo "  · committed DARK body bg: $BG_DARK"

echo "== M3a: hover OCEAN card — live preview paints, nothing persists =="
hover_card 16
sleep 1.2
CLS3A=$(cls); LS3A=$(ls_theme); GM3A=$(group_marker); CM3A=$(card_marker 16); BG3A=$(body_bg)
echo "  · while hovering: cls=$CLS3A ls=$LS3A group=$GM3A card=$CM3A bg=$BG3A"
M3A=1
case "$CLS3A" in *theme-ocean*) : ;; *) M3A=0 ;; esac
case "$CLS3A" in *"dark"*) M3A=0 ;; esac
[ "$LS3A" = "OCEAN" ] && M3A=0
[ "$GM3A" = "OCEAN" ] || M3A=0
[ "$CM3A" = "true" ] || M3A=0
[ "$BG3A" != "$BG_DARK" ] || M3A=0
check M3a "hover paints theme-ocean (dark replaced, body bg moves), localStorage stays committed" "$M3A"

echo "== M3b: leave the card — committed palette restored exactly =="
unhover
sleep 1.2
CLS3B=$(cls); GM3B=$(group_marker); BG3B=$(body_bg)
echo "  · after leave: cls=$CLS3B group=$GM3B bg=$BG3B"
M3B=1
[ "$CLS3B" = "dark theme-dark" ] || M3B=0
[ "$GM3B" = "none" ] || M3B=0
[ "$BG3B" = "$BG_DARK" ] || M3B=0
check M3b "leave restores dark theme-dark exactly (bg back to $BG_DARK), marker cleared" "$M3B"

echo "== M4: hover OfficeFlow dark card (OF_NEON) — preview + restore =="
hover_card 12
sleep 1.2
CLS4=$(cls); LS4=$(ls_theme)
echo "  · while hovering OF_NEON: cls=$CLS4 ls=$LS4"
M4A=1
case "$CLS4" in *theme-of-neon*) : ;; *) M4A=0 ;; esac
case "$CLS4" in *theme-dark*) : ;; *) M4A=0 ;; esac
[ "$LS4" = "OCEAN" ] && M4A=0
[ "$LS4" = "OF_NEON" ] && M4A=0
unhover
sleep 1.2
CLS4B=$(cls); BG4B=$(body_bg)
echo "  · after leave: cls=$CLS4B bg=$BG4B"
[ "$CLS4B" = "dark theme-dark" ] || M4A=0
[ "$BG4B" = "$BG_DARK" ] || M4A=0
check M4 "OF dark palette previews (dark+family+palette) and restores; localStorage untouched" "$M4A"

echo "== M5: keyboard focus preview (SEPIA) =="
if ! agent-browser focus "$CARD_SEL(19)" > /dev/null 2>&1; then
  agent-browser eval "(() => { const el = document.querySelectorAll('[role=radio]')[18]; if (el) el.focus(); return 'ok'; })()" > /dev/null 2>&1
fi
sleep 1.2
CLS5=$(cls); LS5=$(ls_theme)
echo "  · while focused: cls=$CLS5 ls=$LS5"
M5=1
case "$CLS5" in *theme-sepia*) : ;; *) M5=0 ;; esac
[ "$LS5" = "SEPIA" ] && M5=0
agent-browser eval "(() => { if (document.activeElement) document.activeElement.blur(); document.body.focus(); return 'ok'; })()" > /dev/null 2>&1
sleep 1.2
CLS5B=$(cls)
echo "  · after blur: cls=$CLS5B"
[ "$CLS5B" = "dark theme-dark" ] || M5=0
check M5 "focus paints theme-sepia, blur restores; localStorage untouched" "$M5"

echo "== M6: click commits (OCEAN) — the ONLY persistence path =="
agent-browser eval "(() => { const el = document.querySelectorAll('[role=radio]')[15]; if (el) el.click(); return 'clicked'; })()" > /dev/null 2>&1
sleep 2
CLS6=$(cls); LS6=$(ls_theme)
AC6=$(agent-browser eval "(() => { const c = document.querySelectorAll('[role=radio]')[15]; return c ? c.getAttribute('aria-checked') : '?'; })()" 2>/dev/null | tail -1 | tr -d '"')
echo "  · after click: cls=$CLS6 ls=$LS6 aria-checked=$AC6"
GET_THEME=ERR
for T in 1 2 3 4 5 6; do
  GET_THEME=$(curl -s -b /tmp/c49.txt "$BASE/api/settings" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['data']['settings']['theme'] if d.get('data') else 'ERR')" 2>/dev/null || echo ERR)
  [ "$GET_THEME" = "OCEAN" ] && break
  echo "  settings GET attempt $T -> $GET_THEME, retrying…"; sleep 3
done
M6=1
[ "$LS6" = "OCEAN" ] || M6=0
[ "$GET_THEME" = "OCEAN" ] || M6=0
case "$CLS6" in *theme-ocean*) : ;; *) M6=0 ;; esac
[ "$AC6" = "true" ] || M6=0
check M6 "click persists localStorage=OCEAN + server theme=OCEAN ($GET_THEME) + card checked" "$M6"

echo "== M7: reload keeps the committed theme =="
agent-browser open "$BASE/settings" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
sleep 2
CLS7=$(cls); LS7=$(ls_theme)
echo "  · after reload: cls=$CLS7 ls=$LS7"
M7=1
case "$CLS7" in *theme-ocean*) : ;; *) M7=0 ;; esac
[ "$LS7" = "OCEAN" ] || M7=0
check M7 "reload keeps theme-ocean + localStorage OCEAN" "$M7"
BG_OCEAN=$(body_bg)
echo "  · committed OCEAN body bg: $BG_OCEAN"

echo "== M8: cancel restores the COMMITTED palette (not a default) =="
hover_card 17
sleep 1.2
CLS8A=$(cls); LS8A=$(ls_theme)
echo "  · while hovering FOREST: cls=$CLS8A ls=$LS8A"
unhover
sleep 1.2
CLS8B=$(cls); BG8B=$(body_bg)
echo "  · after leave: cls=$CLS8B bg=$BG8B"
M8=1
case "$CLS8A" in *theme-forest*) : ;; *) M8=0 ;; esac
[ "$LS8A" = "OCEAN" ] || M8=0
case "$CLS8B" in *theme-ocean*) : ;; *) M8=0 ;; esac
[ "$BG8B" = "$BG_OCEAN" ] || M8=0
check M8 "leave restores committed theme-ocean (bg back to $BG_OCEAN); localStorage never left OCEAN" "$M8"

echo
echo "== smoke-49 summary: PASS=$PASS FAIL=$FAIL =="
[ "$FAIL" = "0" ] && echo "ALL GREEN" || echo "FAILURES PRESENT"
exit "$FAIL"
