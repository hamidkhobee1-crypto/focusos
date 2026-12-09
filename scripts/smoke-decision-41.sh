#!/usr/bin/env bash
# FocusOS — decision #41 smoke: dialog-overflow root fix, collapsible menu,
# command palette, PWA manifest — verified against the LIVE deployment.
#   M1 manifest served with RTL fa + icons       M4 menu groups collapsible
#   M2 bundle markers (authenticated chunk scan) M5 palette Ctrl+K + live idea search + /ideas?q=
#   M3 dialog horizontal overflow == 0           M6 manifest link in HTML head
set -uo pipefail
BASE="https://focusos.hamid-khobee1.workers.dev"
PASS=0; FAIL=0
check() { if [ "$3" = "1" ]; then echo "  ✓ $1 — $2"; PASS=$((PASS+1)); else echo "  ✗ $1 — $2"; FAIL=$((FAIL+1)); fi }

# Retry-wrapped semantic click (page hydration races).
find_click() {
  local name="$1"; local tries=0
  while [ $tries -lt 6 ]; do
    if agent-browser find role button click --name "$name" > /dev/null 2>&1; then return 0; fi
    tries=$((tries+1)); sleep 1
  done
  return 1
}

# Locate a ref from the a11y snapshot (immune to ZWNJ normalization flakiness
# of semantic find) and click it.
snapshot_click() {
  local pat="$1"; local tries=0; local R=""
  while [ $tries -lt 8 ]; do
    R=$(agent-browser snapshot -i -c 2>/dev/null | grep -F "$pat" | grep -oE 'ref=e[0-9]+' | head -1 | sed 's/ref=//')
    if [ -n "$R" ]; then agent-browser click "@$R" > /dev/null 2>&1 && return 0; fi
    tries=$((tries+1)); sleep 1
  done
  return 1
}

echo "== M1: /manifest.webmanifest served =="
CODE_CT=$(curl -s -o /tmp/fos-manifest.json -w '%{http_code} %{content_type}' "$BASE/manifest.webmanifest")
python3 -c "
import json
d = json.load(open('/tmp/fos-manifest.json'))
assert d['dir'] == 'rtl' and d['lang'] == 'fa', d.get('dir')
assert d['display'] == 'standalone', d.get('display')
assert len(d['icons']) >= 2, d.get('icons')
print('  dir=rtl lang=fa icons=%d theme=%s' % (len(d['icons']), d['theme_color']))
" && check M1 "manifest OK ($CODE_CT)" 1 || { echo "  detail: $CODE_CT"; head -c 200 /tmp/fos-manifest.json; echo; check M1 "manifest OK" 0; }

echo "== M3 prelude: fresh account via API, login via UI =="
EMAIL="smoke41-$(date +%s)-$RANDOM@focusos.test"
curl -s -c /tmp/c41.txt -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 41\",\"password\":\"Smoke41Pass!\"}" -o /dev/null
for T in "فروشگاه آنلاین کیف دست‌دوز" "فروشگاه اینترنتی کیف دست‌دوز اختصاصی"; do
  curl -s -b /tmp/c41.txt -X POST "$BASE/api/ideas" -H 'Content-Type: application/json' \
    -d "{\"title\":\"$T\",\"description\":\"کیف دست‌دوز اختصاصی با فروش آنلاین به مشتریان علاقه‌مند\",\"category\":\"فروشگاه آنلاین\"}" -o /dev/null
done
agent-browser set viewport 390 844 > /dev/null 2>&1 || true
agent-browser cookies clear > /dev/null 2>&1 || true
agent-browser storage local clear > /dev/null 2>&1 || true
agent-browser open "$BASE/login" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
agent-browser find label "ایمیل" fill "$EMAIL" > /dev/null 2>&1
agent-browser find label "گذرواژه" fill "Smoke41Pass!" > /dev/null 2>&1
agent-browser find role button click --name "ورود" > /dev/null 2>&1
agent-browser wait --url "/dashboard" --timeout 30000 > /dev/null 2>&1
LOGIN_OK=$([ "$(agent-browser get url 2>/dev/null)" = "$BASE/dashboard" ] && echo 1 || echo 0)
check M3a "browser login landed on /dashboard" "$LOGIN_OK"

echo "== M2: bundle markers (authenticated chunk scan of /ideas) =="
M2=$(agent-browser eval "(async () => {
  const srcs = [...document.querySelectorAll('script[src]')].map((s) => s.src);
  const markers = ['minmax(0,1fr)', 'focusos.nav-groups', 'focusos:command-palette'];
  const seen = Object.fromEntries(markers.map((m) => [m, false]));
  await Promise.all(srcs.map(async (u) => {
    const t = await (await fetch(u)).text();
    for (const m of markers) if (t.includes(m)) seen[m] = true;
  }));
  return JSON.stringify(seen);
})()" 2>/dev/null | python3 -c "
import json, sys
raw = sys.stdin.read()
try:
    obj = json.loads(raw)
    if isinstance(obj, str):
        obj = json.loads(obj)
    ok = all(obj[m] for m in ['minmax(0,1fr)', 'focusos.nav-groups', 'focusos:command-palette'])
    print(1 if ok else 0)
except Exception:
    print(0)
")
check M2 "3/3 markers in authenticated chunks" "$M2"

echo "== M3: dialog horizontal overflow eliminated (real browser, 390px) =="
agent-browser open "$BASE/ideas" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
snapshot_click 'button "دوگانهیاب"' || true
sleep 2.5
M3=$(agent-browser eval "(() => { const el = document.querySelector('[data-slot=dialog-content]'); return el && el.textContent.includes('دوگانه') ? (el.scrollWidth <= el.clientWidth + 1 ? 1 : 0) : 0; })()" 2>/dev/null | tail -1)
check M3 "dialog scrollWidth == clientWidth" "$M3" || { agent-browser eval "const d=document.querySelector('[data-slot=dialog-content]'); JSON.stringify({sw:d?.scrollWidth,cw:d?.clientWidth,open:!!d})"; check M3 "dialog overflow" 0; }

echo "== M4: menu groups collapsible (default: only active open, toggle reveals) =="
agent-browser press Escape > /dev/null 2>&1; sleep 0.8
agent-browser press Escape > /dev/null 2>&1; sleep 0.8
find_click "باز کردن ناوبری" || true
sleep 1
M4=$(agent-browser eval "(() => {
  const sheet = document.querySelector('[data-slot=sheet-content]');
  if (!sheet) return 0;
  const toggles = [...sheet.querySelectorAll('button[aria-expanded]')];
  if (toggles.length !== 6) return 0;
  const open = toggles.filter((b) => b.getAttribute('aria-expanded') === 'true');
  if (open.length !== 1) return 0;
  const target = toggles.find((b) => b.getAttribute('aria-expanded') === 'false');
  if (!target) return 0;
  const cid = target.getAttribute('aria-controls');
  target.click();
  return new Promise((res) => setTimeout(() => {
    const panel = document.getElementById(cid);
    res(panel && !panel.classList.contains('hidden') ? 1 : 0);
  }, 400));
})()" 2>/dev/null | tail -1)
check M4 "6 toggles, 1 open by default, toggle reveals items" "$M4"

echo "== M5: command palette (Ctrl+K) + live idea search + /ideas?q= deep link =="
agent-browser press Escape > /dev/null 2>&1; sleep 0.5
agent-browser press Escape > /dev/null 2>&1; sleep 0.5
agent-browser press Control+k > /dev/null 2>&1
sleep 1
P_OPEN=$(agent-browser eval "document.querySelector('[cmdk-input]') ? 1 : 0" 2>/dev/null | tail -1)
agent-browser type "کیف" > /dev/null 2>&1
sleep 2
P_HIT=$(agent-browser eval "[...document.querySelectorAll('[cmdk-item]')].some((el) => el.textContent.includes('کیف')) ? 1 : 0" 2>/dev/null | tail -1)
agent-browser press Escape > /dev/null 2>&1; sleep 0.5
agent-browser open "$BASE/ideas?q=%D9%81%D8%B1%D9%88%D8%B4%DA%AF%D8%A7%D9%87" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1
sleep 1
P_Q=$(agent-browser eval "const i = document.querySelector('input[aria-label=\"جستجوی ایده\"]'); i && i.value.includes('فروشگاه') ? 1 : 0" 2>/dev/null | tail -1)
P5=$(( P_OPEN == 1 && P_HIT == 1 && P_Q == 1 ? 1 : 0 ))
check M5 "palette open=$P_OPEN search-hit=$P_HIT deeplink-q=$P_Q" "$P5"

echo "== M6: manifest link in served HTML head =="
curl -s "$BASE/login" | grep -o 'manifest.webmanifest' | head -1 > /tmp/fos-m6.txt
M6=$([ -s /tmp/fos-m6.txt ] && echo 1 || echo 0)
check M6 "manifest linked in HTML head" "$M6"

echo
echo "smoke-41 result: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" = "0" ]
