#!/usr/bin/env bash
# FocusOS — decision #42 smoke: OfficeFlow theme pack (12 palettes) verified
# against the LIVE deployment.
#   M1 CSS bundle carries all 12 .theme-of-* palettes (full token sets)
#   M2 boot script in HTML maps every OF_* value pre-paint
#   M3 settings API accepts an OF_* theme and returns it (server persistence)
#   M4 merged theme section (decision #48): ONE trigger, OfficeFlow-first
#      badge + ۲۱ count (adapted 2026-12-10 — the two family groups merged)
#   M4b one radiogroup of 21 cards, OfficeFlow pack first (روشن سرد)
#   M5 clicking «نئون سایبری» applies dark + theme-dark + theme-of-neon
#   M6 body paint actually follows the palette (neon vs cream swap)
#   M7 persistence: reload keeps the chosen palette (class + localStorage)
set -uo pipefail
BASE="https://focusos.hamid-khobee1.workers.dev"
PASS=0; FAIL=0
check() { if [ "$3" = "1" ]; then echo "  ✓ $1 — $2"; PASS=$((PASS+1)); else echo "  ✗ $1 — $2"; FAIL=$((FAIL+1)); fi }

# Locate a ref from the a11y snapshot and click it (ZWNJ-safe).
snapshot_click() {
  local pat="$1"; local tries=0; local R=""
  while [ $tries -lt 8 ]; do
    R=$(agent-browser snapshot -i -c 2>/dev/null | grep -F "$pat" | grep -oE 'ref=e[0-9]+' | head -1 | sed 's/ref=//')
    if [ -n "$R" ]; then agent-browser click "@$R" > /dev/null 2>&1 && return 0; fi
    tries=$((tries+1)); sleep 1
  done
  return 1
}

# Click a theme radio card deterministically via DOM (a11y-ref matching is
# flaky across the 21-card re-render after each palette swap). The settings
# context briefly re-mounts the card to skeletons after a PATCH — retry until
# the radio is actually found.
click_radio_dom() {
  local label="$1"; local tries=0; local R=""
  while [ $tries -lt 20 ]; do
    R=$(agent-browser eval "(() => {
      const trigger = [...document.querySelectorAll('[data-slot=collapsible-trigger]')].find(x => (x.textContent || '').includes('OfficeFlow'));
      if (trigger && trigger.getAttribute('aria-expanded') !== 'true') trigger.click();
      const radios = [...document.querySelectorAll('[role=radio]')];
      const btn = radios.find(b => (b.textContent || '').includes('$label'));
      if (!btn) return 'not-found:' + radios.length + ':' + location.pathname;
      btn.click();
      return 'clicked';
    })()" 2>/dev/null | tail -1)
    if [ "$R" != "" ] && [ "$R" != '"not-found"' ] && [[ "$R" != *"not-found:"* ]]; then echo "$R"; return 0; fi
    echo "  radio-click attempt $tries -> $R"
    tries=$((tries+1)); sleep 1.5
  done
  echo "not-found"
  return 1
}

echo "== M1: CSS bundle carries the 12 OfficeFlow palettes =="
M1=0
# Next may split CSS across several chunks — scan EVERY stylesheet link.
CSS_LINKS=$(curl -s "$BASE/login" | grep -oE 'href="[^"]*\.css[^"]*"' | sed 's/href="//; s/"$//')
if [ -n "$CSS_LINKS" ]; then
  rm -f /tmp/fos42-all.css
  for U in $CSS_LINKS; do curl -s "$BASE$U" >> /tmp/fos42-all.css 2>/dev/null; done
  M1=$(python3 - <<'EOF'
css = open('/tmp/fos42-all.css', encoding='utf-8', errors='replace').read()
ids = ["light","cream","rose","mint","sand","warm","dark","night","forest","ocean","mocha","neon"]
missing = [i for i in ids if f".theme-of-{i}" not in css]
for cls in (".theme-of-cream", ".theme-of-neon"):
    start = css.find(cls)
    end = css.find("}", start)
    block = css[start:end] if start >= 0 else ""
    for tok in ("--background", "--primary", "--chart-1", "--sidebar", "--notice-success-text"):
        if tok not in block:
            missing.append(f"{cls}:{tok}")
print(1 if not missing else 0)
EOF
)
else
  echo "  detail: no stylesheet links found in HTML"
fi
check M1 "12 palettes + token sets in served CSS" "$M1"

echo "== M2: boot script maps every OF_* value pre-paint =="
curl -s "$BASE/login" > /tmp/fos42.html
M2=$(python3 - <<'EOF'
html = open('/tmp/fos42.html', encoding='utf-8', errors='replace').read()
ids = ["OF_LIGHT","OF_CREAM","OF_ROSE","OF_MINT","OF_SAND","OF_WARM","OF_DARK","OF_NIGHT","OF_FOREST","OF_OCEAN","OF_MOCHA","OF_NEON"]
ok = 'localStorage.getItem("focusos.theme")' in html
for v in ids:
    if f'{v}:[' not in html:
        ok = False
        break
print(1 if ok else 0)
EOF
)
check M2 "boot script maps 12 OF_* values" "$M2"

echo "== M3: settings API persists an OF_* theme =="
EMAIL="smoke42-$(date +%s)-$RANDOM@focusos.test"
# Post-deploy isolates occasionally 5xx/429 the first writes (established
# pattern) — retry the register until a session cookie actually lands.
REG_OK=0
for T in 1 2 3 4 5; do
  CODE=$(curl -s -c /tmp/c42.txt -o /tmp/fos42-reg.json -w '%{http_code}' \
    -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 42\",\"password\":\"Smoke42Pass!\"}")
  if [ "$CODE" = "200" ]; then REG_OK=1; break; fi
  echo "  register attempt $T -> $CODE, retrying…"; sleep 4
done
check M3a "register succeeded" "$REG_OK"
PATCH_CODE=$(curl -s -b /tmp/c42.txt -o /tmp/fos42-patch.json -w '%{http_code}' -X PATCH "$BASE/api/settings" \
  -H 'Content-Type: application/json' -d '{"theme":"OF_NEON"}')
# Reads can shake with the documented low-amplitude DB jitter — retry the GET.
GET_THEME=ERR
for T in 1 2 3 4 5; do
  GET_THEME=$(curl -s -b /tmp/c42.txt "$BASE/api/settings" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['data']['settings']['theme'] if d.get('data') else 'ERR')" 2>/dev/null || echo ERR)
  [ "$GET_THEME" = "OF_NEON" ] && break
  echo "  settings GET attempt $T -> $GET_THEME, retrying…"; sleep 3
done
M3=$([ "$PATCH_CODE" = "200" ] && [ "$GET_THEME" = "OF_NEON" ] && echo 1 || echo 0)
check M3 "PATCH theme=OF_NEON -> 200, GET returns OF_NEON ($PATCH_CODE/$GET_THEME)" "$M3"

echo "== M4/M5: picker UI + live application (browser) =="
agent-browser set viewport 1280 800 > /dev/null 2>&1 || true
agent-browser cookies clear > /dev/null 2>&1 || true
agent-browser storage local clear > /dev/null 2>&1 || true
agent-browser open "$BASE/login" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
sleep 1.5
LOGIN_OK=0
for T in 1 2 3 4 5; do
  agent-browser find label "ایمیل" fill "$EMAIL" > /dev/null 2>&1
  agent-browser find label "گذرواژه" fill "Smoke42Pass!" > /dev/null 2>&1
  agent-browser find role button click --name "ورود" > /dev/null 2>&1
  agent-browser wait --url "/dashboard" --timeout 30000 > /dev/null 2>&1
  [ "$(agent-browser get url 2>/dev/null)" = "$BASE/dashboard" ] && { LOGIN_OK=1; break; }
  echo "  login attempt $T failed (url=$(agent-browser get url 2>/dev/null)), retrying…"
  agent-browser open "$BASE/login" > /dev/null 2>&1
  agent-browser wait --load networkidle > /dev/null 2>&1
  sleep 3
done
check M4a "browser login landed on /dashboard" "$LOGIN_OK"

agent-browser open "$BASE/settings" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
sleep 2
M4=$(agent-browser eval "(() => {
  const btns = [...document.querySelectorAll('[data-slot=collapsible-trigger]')].map(b => b.textContent || '');
  const ofTriggers = btns.filter(t => t.includes('OfficeFlow'));
  // Decision #48 merged the two family groups: exactly ONE trigger, with the
  // OfficeFlow-first badge and the total count of the merged list.
  return (ofTriggers.length === 1 && ofTriggers[0].includes('در صدر') && ofTriggers[0].includes('۲۱')) ? 1 : 0;
})()" 2>/dev/null | tail -1)
check M4 "merged single theme section (one trigger, OfficeFlow-first badge, ۲۱ count)" "$M4"

M4b=$(agent-browser eval "(() => {
  const radios = [...document.querySelectorAll('[role=radio]')];
  const first = radios.length ? (radios[0].textContent || '') : '';
  return (radios.length === 21 && first.includes('روشن سرد') && first.includes('OfficeFlow')) ? 1 : 0;
})()" 2>/dev/null | tail -1)
check M4b "one radiogroup of 21 cards, OfficeFlow pack first (روشن سرد)" "$M4b"

# Open the merged theme section ONLY if not already expanded — a blind click
# would collapse it (leaving the radios unmounted for every later step). The
# section defaults open (decision #48), so this is a guard, not the main path;
# click_radio_dom re-opens it too if needed.
OF_EXPANDED=$(agent-browser eval "(() => {
  const b = [...document.querySelectorAll('[data-slot=collapsible-trigger]')].find(x => (x.textContent || '').includes('OfficeFlow'));
  return b ? b.getAttribute('aria-expanded') : 'none';
})()" 2>/dev/null | tail -1)
echo "  detail: merged theme section aria-expanded=$OF_EXPANDED"
if [ "$OF_EXPANDED" != "true" ]; then
  snapshot_click 'OfficeFlow در صدر' || true
  sleep 1.2
fi
click_radio_dom 'نئون سایبری' > /dev/null || true
sleep 2.5
M5=$(agent-browser eval "(() => {
  const c = document.documentElement.className;
  return (c.includes('dark') && c.includes('theme-dark') && c.includes('theme-of-neon')) ? 1 : 0;
})()" 2>/dev/null | tail -1)
check M5 "neon click -> dark + theme-dark + theme-of-neon" "$M5"

BG_NEON=$(agent-browser eval "getComputedStyle(document.body).backgroundColor" 2>/dev/null | tail -1)
CLICK_CREAM=$(click_radio_dom 'کرم کاراملی')
sleep 2.5
BG_CREAM=$(agent-browser eval "getComputedStyle(document.body).backgroundColor" 2>/dev/null | tail -1)
CLS_CREAM=$(agent-browser eval "document.documentElement.className" 2>/dev/null | tail -1)
echo "  detail: cream click=$CLICK_CREAM bg=$BG_CREAM class=$CLS_CREAM"
M6=$(python3 -c "
import sys
neon, cream, cls = '''$BG_NEON''', '''$BG_CREAM''', '''$CLS_CREAM'''
ok = ('8, 9, 15' in neon) and ('246, 239, 227' in cream) and ('theme-of-cream' in cls and 'theme-of-neon' not in cls)
print(1 if ok else 0)
")
check M6 "paint follows palette (neon rgb(8,9,15) -> cream rgb(246,239,227))" "$M6"

echo "== M7: persistence after reload =="
agent-browser open "$BASE/settings" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
sleep 2
M7=$(agent-browser eval "(() => {
  const c = document.documentElement.className;
  const ls = localStorage.getItem('focusos.theme');
  return (c.includes('theme-of-cream') && ls === 'OF_CREAM') ? 1 : 0;
})()" 2>/dev/null | tail -1)
check M7 "reload keeps theme-of-cream + localStorage OF_CREAM" "$M7"

echo
echo "== smoke-42 summary: PASS=$PASS FAIL=$FAIL =="
[ "$FAIL" = "0" ] && echo "ALL GREEN" || echo "FAILURES PRESENT"
exit "$FAIL"
