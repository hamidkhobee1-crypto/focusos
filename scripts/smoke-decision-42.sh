#!/usr/bin/env bash
# FocusOS — decision #42 smoke: OfficeFlow theme pack (12 palettes) verified
# against the LIVE deployment.
#   M1 CSS bundle carries all 12 .theme-of-* palettes (full token sets)
#   M2 boot script in HTML maps every OF_* value pre-paint
#   M3 settings API accepts an OF_* theme and returns it (server persistence)
#   M4 picker exposes the OfficeFlow group + badge (authenticated UI)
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

echo "== M1: CSS bundle carries the 12 OfficeFlow palettes =="
CSS_URL=$(curl -s "$BASE/login" | grep -oE 'href="[^"]*\.css[^"]*"' | head -1 | sed 's/href="//; s/"$//')
M1=0
if [ -n "$CSS_URL" ]; then
  curl -s "$BASE$CSS_URL" > /tmp/fos42.css 2>/dev/null
  M1=$(python3 - <<'EOF'
css = open('/tmp/fos42.css', encoding='utf-8', errors='replace').read()
ids = ["light","cream","rose","mint","sand","warm","dark","night","forest","ocean","mocha","neon"]
missing = [i for i in ids if f".theme-of-{i}" not in css]
# token completeness on two representative palettes (one light, one dark)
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
  echo "  detail: no stylesheet link found in HTML"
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
curl -s -c /tmp/c42.txt -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 42\",\"password\":\"Smoke42Pass!\"}" -o /dev/null
PATCH_CODE=$(curl -s -b /tmp/c42.txt -o /tmp/fos42-patch.json -w '%{http_code}' -X PATCH "$BASE/api/settings" \
  -H 'Content-Type: application/json' -d '{"theme":"OF_NEON"}')
GET_THEME=$(curl -s -b /tmp/c42.txt "$BASE/api/settings" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['data']['settings']['theme'] if d.get('data') else 'ERR')" 2>/dev/null || echo ERR)
M3=$([ "$PATCH_CODE" = "200" ] && [ "$GET_THEME" = "OF_NEON" ] && echo 1 || echo 0)
check M3 "PATCH theme=OF_NEON -> 200, GET returns OF_NEON ($PATCH_CODE/$GET_THEME)" "$M3"

echo "== M4/M5: picker UI + live application (browser) =="
agent-browser set viewport 1280 800 > /dev/null 2>&1 || true
agent-browser cookies clear > /dev/null 2>&1 || true
agent-browser storage local clear > /dev/null 2>&1 || true
agent-browser open "$BASE/login" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
agent-browser find label "ایمیل" fill "$EMAIL" > /dev/null 2>&1
agent-browser find label "گذرواژه" fill "Smoke42Pass!" > /dev/null 2>&1
agent-browser find role button click --name "ورود" > /dev/null 2>&1
agent-browser wait --url "/dashboard" --timeout 30000 > /dev/null 2>&1
LOGIN_OK=$([ "$(agent-browser get url 2>/dev/null)" = "$BASE/dashboard" ] && echo 1 || echo 0)
check M4a "browser login landed on /dashboard" "$LOGIN_OK"

agent-browser open "$BASE/settings" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
sleep 2
M4=$(agent-browser eval "(() => {
  const btns = [...document.querySelectorAll('[data-slot=collapsible-trigger]')].map(b => b.textContent || '');
  const of = btns.find(t => t.includes('OfficeFlow'));
  return of && of.includes('۱۲') ? 1 : 0;
})()" 2>/dev/null | tail -1)
check M4 "OfficeFlow group + «۱۲ تم جدید» badge present" "$M4"

snapshot_click 'بستهٔ تم OfficeFlow' || true
sleep 1.2
R=$(agent-browser snapshot -c 2>/dev/null | grep -B1 'نئون سایبری' | grep -oE 'ref=e[0-9]+' | tail -1 | sed 's/ref=//')
[ -n "$R" ] && agent-browser click "@$R" > /dev/null 2>&1
sleep 2.5
M5=$(agent-browser eval "(() => {
  const c = document.documentElement.className;
  return (c.includes('dark') && c.includes('theme-dark') && c.includes('theme-of-neon')) ? 1 : 0;
})()" 2>/dev/null | tail -1)
check M5 "neon click -> dark + theme-dark + theme-of-neon" "$M5"

BG_NEON=$(agent-browser eval "getComputedStyle(document.body).backgroundColor" 2>/dev/null | tail -1)
R2=$(agent-browser snapshot -c 2>/dev/null | grep -B1 'کرم کاراملی' | grep -oE 'ref=e[0-9]+' | tail -1 | sed 's/ref=//')
[ -n "$R2" ] && agent-browser click "@$R2" > /dev/null 2>&1
sleep 2.5
BG_CREAM=$(agent-browser eval "getComputedStyle(document.body).backgroundColor" 2>/dev/null | tail -1)
CLS_CREAM=$(agent-browser eval "document.documentElement.className" 2>/dev/null | tail -1)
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
