#!/usr/bin/env bash
# FocusOS — decision #48 smoke on the LIVE deployment:
#   M1a fresh user register (retry pattern)
#   M1b browser login lands on /dashboard
#   M2 merged theme section: ONE trigger (OfficeFlow-first badge + ۲۱ count),
#      one radiogroup of 21 cards, OfficeFlow pack first (روشن سرد)
#   M3 header carousel follows the merged order: from DARK, 4 clicks land on
#      OCEAN -> FOREST -> SUNSET -> SEPIA with real classes, and the button
#      label announced the NEXT theme each time (not a light/dark toggle)
#   M4 server sync: GET /api/settings returns the last cycled theme (SEPIA)
#   M5 wrap + OfficeFlow priority: at AURORA (last) the next theme is
#      OF_LIGHT (first) — label check + one click applies theme-of-light
#   M6 persistence after reload (class + localStorage)
set -uo pipefail
BASE="https://focusos.hamid-khobee1.workers.dev"
PASS=0; FAIL=0
check() { if [ "$3" = "1" ]; then echo "  ✓ $1 — $2"; PASS=$((PASS+1)); else echo "  ✗ $1 — $2"; FAIL=$((FAIL+1)); fi }

MERGED_ORDER="OF_LIGHT OF_CREAM OF_ROSE OF_MINT OF_SAND OF_WARM OF_DARK OF_NIGHT OF_FOREST OF_OCEAN OF_MOCHA OF_NEON SYSTEM LIGHT DARK OCEAN FOREST SUNSET SEPIA MIDNIGHT AURORA"

# Successor in the merged carousel + its Persian label (locked by unit tests).
next_of() {
  python3 - "$1" <<'EOF'
import sys
order = "OF_LIGHT OF_CREAM OF_ROSE OF_MINT OF_SAND OF_WARM OF_DARK OF_NIGHT OF_FOREST OF_OCEAN OF_MOCHA OF_NEON SYSTEM LIGHT DARK OCEAN FOREST SUNSET SEPIA MIDNIGHT AURORA".split()
labels = {"OF_LIGHT":"روشن سرد","OF_CREAM":"کرم کاراملی","OF_ROSE":"رزگلد","OF_MINT":"نعنایی","OF_SAND":"شنی صحرا","OF_WARM":"تیره گرم","OF_DARK":"تیره آبی","OF_NIGHT":"شب بنفش","OF_FOREST":"جنگل سبز","OF_OCEAN":"اقیانوس","OF_MOCHA":"شکلاتی","OF_NEON":"نئون سایبری","SYSTEM":"سیستم","LIGHT":"روشن","DARK":"تاریک","OCEAN":"اقیانوس","FOREST":"جنگل","SUNSET":"غروب","SEPIA":"کاغذی","MIDNIGHT":"نیمه‌شب","AURORA":"شفق"}
cur = sys.argv[1]
i = order.index(cur) if cur in order else -1
nxt = order[(i + 1) % len(order)]
print(nxt + "|" + labels[nxt])
EOF
}

echo "== M1a: fresh user register =="
EMAIL="smoke48-$(date +%s)-$RANDOM@focusos.test"
REG_OK=0
for T in 1 2 3 4 5; do
  CODE=$(curl -s -c /tmp/c48.txt -o /tmp/fos48-reg.json -w '%{http_code}' \
    -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 48\",\"password\":\"Smoke48Pass!\"}")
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
  agent-browser find label "گذرواژه" fill "Smoke48Pass!" > /dev/null 2>&1
  agent-browser find role button click --name "ورود" > /dev/null 2>&1
  agent-browser wait --url "/dashboard" --timeout 30000 > /dev/null 2>&1
  [ "$(agent-browser get url 2>/dev/null)" = "$BASE/dashboard" ] && { LOGIN_OK=1; break; }
  echo "  login attempt $T failed (url=$(agent-browser get url 2>/dev/null)), retrying…"
  agent-browser open "$BASE/login" > /dev/null 2>&1
  agent-browser wait --load networkidle > /dev/null 2>&1
  sleep 3
done
check M1b "browser login landed on /dashboard" "$LOGIN_OK"

echo "== M2: merged theme section (settings) =="
agent-browser open "$BASE/settings" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
sleep 2
M2=$(agent-browser eval "(() => {
  const btns = [...document.querySelectorAll('[data-slot=collapsible-trigger]')].map(b => b.textContent || '');
  const ofTriggers = btns.filter(t => t.includes('OfficeFlow'));
  const triggerOk = ofTriggers.length === 1 && ofTriggers[0].includes('در صدر') && ofTriggers[0].includes('۲۱');
  const radios = [...document.querySelectorAll('[role=radio]')];
  const first = radios.length ? (radios[0].textContent || '') : '';
  const groupOk = radios.length === 21 && first.includes('روشن سرد') && first.includes('OfficeFlow');
  return (triggerOk && groupOk) ? 1 : 0;
})()" 2>/dev/null | tail -1)
check M2 "one merged section (OfficeFlow-first badge, ۲۱ count, first card روشن سرد)" "$M2"

echo "== M3: header carousel follows the merged order (DARK -> OCEAN -> FOREST -> SUNSET -> SEPIA) =="
# Run the carousel on /dashboard (NOT /settings): the settings context re-adopts
# the server theme on refetch and races the carousel's best-effort PATCHes
# (documented #42 remount pattern). Spaced clicks keep the PATCH chain ordered.
agent-browser open "$BASE/dashboard" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
sleep 2
CUR="DARK"
M3=1
for STEP in 1 2 3 4; do
  EXP=$(next_of "$CUR")
  EXPVAL="${EXP%%|*}"; EXPLABEL="${EXP##*|}"
  LABEL=$(agent-browser eval "(() => {
    const b = document.querySelector('header button[aria-label^=\"تغییر تم\"]');
    return b ? b.getAttribute('aria-label') : 'none';
  })()" 2>/dev/null | tail -1)
  echo "  · label before click $STEP: $LABEL (expected next: $EXPLABEL)"
  agent-browser eval "(() => { const b = document.querySelector('header button[aria-label^=\"تغییر تم\"]'); if (b) b.click(); return 'clicked'; })()" > /dev/null 2>&1
  sleep 3
  GOT=$(agent-browser eval "localStorage.getItem('focusos.theme')" 2>/dev/null | tail -1 | tr -d '"')
  CLS=$(agent-browser eval "document.documentElement.className" 2>/dev/null | tail -1)
  echo "  · after click $STEP: theme=$GOT class=$CLS"
  # The step is green only if the announced label, the stored value AND the
  # applied class all follow the merged order.
  case "$LABEL" in *"$EXPLABEL"*) LABEL_OK=1 ;; *) LABEL_OK=0 ;; esac
  CLS_EXPECT="theme-$(echo "$EXPVAL" | tr 'A-Z_' 'a-z-')"
  case "$CLS" in *"$CLS_EXPECT"*) CLS_OK=1 ;; *) CLS_OK=0 ;; esac
  if [ "$GOT" = "$EXPVAL" ] && [ "$LABEL_OK" = "1" ] && [ "$CLS_OK" = "1" ]; then
    echo "    step $STEP OK ($CUR -> $EXPVAL)"
  else
    echo "    step $STEP FAILED (want $EXPVAL/$CLS_EXPECT, label-hit=$LABEL_OK)"
    M3=0
  fi
  CUR="$EXPVAL"
done
check M3 "carousel walks 4 distinct palettes in merged order with announced labels" "$M3"

echo "== M4: server sync of the cycled theme =="
# Give the best-effort PATCH of the final click time to land before reading.
sleep 6
GET_THEME=ERR
for T in 1 2 3 4 5; do
  GET_THEME=$(curl -s -b /tmp/c48.txt "$BASE/api/settings" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['data']['settings']['theme'] if d.get('data') else 'ERR')" 2>/dev/null || echo ERR)
  [ "$GET_THEME" = "SEPIA" ] && break
  echo "  settings GET attempt $T -> $GET_THEME, retrying…"; sleep 3
done
check M4 "GET /api/settings theme=SEPIA (last carousel step persisted server-side)" "$([ "$GET_THEME" = "SEPIA" ] && echo 1 || echo 0)"

echo "== M5: wrap + OfficeFlow priority (AURORA -> OF_LIGHT) =="
PATCH_CODE=$(curl -s -b /tmp/c48.txt -o /tmp/fos48-patch.json -w '%{http_code}' -X PATCH "$BASE/api/settings" \
  -H 'Content-Type: application/json' -d '{"theme":"AURORA"}')
agent-browser open "$BASE/settings" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
sleep 2.5
LABEL5=$(agent-browser eval "(() => {
  const b = document.querySelector('header button[aria-label^=\"تغییر تم\"]');
  return b ? b.getAttribute('aria-label') : 'none';
})()" 2>/dev/null | tail -1)
echo "  · label at AURORA: $LABEL5"
case "$LABEL5" in *"روشن سرد"*) LABEL5_OK=1 ;; *) LABEL5_OK=0 ;; esac
agent-browser eval "(() => { const b = document.querySelector('header button[aria-label^=\"تغییر تم\"]'); if (b) b.click(); return 'clicked'; })()" > /dev/null 2>&1
sleep 1.5
GOT5=$(agent-browser eval "localStorage.getItem('focusos.theme')" 2>/dev/null | tail -1 | tr -d '"')
CLS5=$(agent-browser eval "document.documentElement.className" 2>/dev/null | tail -1)
echo "  · after wrap click: theme=$GOT5 class=$CLS5"
case "$CLS5" in *"theme-of-light"*) CLS5_OK=1 ;; *) CLS5_OK=0 ;; esac
M5=$([ "$PATCH_CODE" = "200" ] && [ "$LABEL5_OK" = "1" ] && [ "$GOT5" = "OF_LIGHT" ] && [ "$CLS5_OK" = "1" ] && echo 1 || echo 0)
check M5 "wrap announced روشن سرد and applied OF_LIGHT ($PATCH_CODE/$GOT5)" "$M5"

echo "== M6: persistence after reload =="
agent-browser open "$BASE/settings" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
sleep 2
M6=$(agent-browser eval "(() => {
  const c = document.documentElement.className;
  const ls = localStorage.getItem('focusos.theme');
  return (c.includes('theme-of-light') && ls === 'OF_LIGHT') ? 1 : 0;
})()" 2>/dev/null | tail -1)
check M6 "reload keeps theme-of-light + localStorage OF_LIGHT" "$M6"

echo
echo "== smoke-48 summary: PASS=$PASS FAIL=$FAIL =="
[ "$FAIL" = "0" ] && echo "ALL GREEN" || echo "FAILURES PRESENT"
exit "$FAIL"
