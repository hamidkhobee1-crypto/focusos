#!/usr/bin/env bash
# Smoke — wave #57 (the deep idea registration profile, 2026-12-13).
# Verifies the DEPLOYED artifact honestly:
#   1. live health on BOTH domains (workers.dev + custom qzz.io)
#   2. fresh session -> idea WITH the three deep arrays (revenuePaths /
#      features / competitors) persists through the real POST route
#   3. GET detail returns the stored arrays + provenance ledger: AI_INTAKE
#      deep fields stay EXTRACTED until user action
#   4. PATCH with an explicit RESEARCHED flag + sourceUrl upgrades the
#      competitors ledger entry (honest research provenance)
#   5. a PATCH WITHOUT provenance intent never rewrites the ledger
#   6. schema honesty: an over-cap array (9 features) is rejected 400 —
#      the boundary holds on production, not just in tests
#   7. payload hygiene: no developer-facing secret names on touched surfaces
# All failures print and exit 1 — nothing is masked.

set -uo pipefail
cd "$(dirname "$0")/.."

BASE="${BASE_URL:-https://focusos.hamid-khobee1.workers.dev}"
QZZ="https://foco.xxx2.qzz.io"
PASS=0; FAIL=0
ok()  { echo "  ✓ $1"; PASS=$((PASS+1)); }
bad() { echo "  ✗ $1"; FAIL=$((FAIL+1)); }

echo "== 1. live health on $BASE (and qzz.io) =="
code=$(curl -s -o /tmp/s57-h.json -w '%{http_code}' "$BASE/api/health")
db=$(python3 -c "import json;print(json.load(open('/tmp/s57-h.json')).get('db',''))" 2>/dev/null)
if [ "$code" = "200" ] && [ "$db" = "ok" ]; then ok "workers.dev health 200 db:ok"; else bad "health code=$code db=$db"; fi
qcode=$(curl -s -o /tmp/s57-q.json -w '%{http_code}' "$QZZ/api/health")
qdb=$(python3 -c "import json;print(json.load(open('/tmp/s57-q.json')).get('db',''))" 2>/dev/null)
if [ "$qcode" = "200" ] && [ "$qdb" = "ok" ]; then ok "custom domain qzz.io 200 db:ok"; else bad "qzz.io code=$qcode db=$qdb"; fi

echo "== 2. fresh session =="
EMAIL="smoke57-$(date +%s)@focusos.local"
PASS_W="Smoke57Pass!2026"
rcode=$(curl -s -o /tmp/s57-reg.json -w '%{http_code}' -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 57\",\"password\":\"$PASS_W\"}")
if [ "$rcode" = "200" ] || [ "$rcode" = "201" ]; then ok "register ($rcode)"; else bad "register -> $rcode $(head -c 200 /tmp/s57-reg.json)"; fi
lcode=$(curl -s -c /tmp/s57-cookies.txt -o /tmp/s57-login.json -w '%{http_code}' -X POST "$BASE/api/auth/login" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS_W\"}")
if [ "$lcode" = "200" ]; then ok "login (cookie jar)"; else bad "login -> $lcode $(head -c 200 /tmp/s57-login.json)"; fi

echo "== 3. POST idea WITH the deep arrays (intakeSource AI_INTAKE) =="
icodes=$(curl -s -b /tmp/s57-cookies.txt -o /tmp/s57-idea.json -w '%{http_code}' -X POST "$BASE/api/ideas" -H 'content-type: application/json' \
  -d '{"title":"فروشگاه آنلاین کیف دست‌دوز ایرانی","description":"فروش آنلاین کیف دست‌دوز با سفارش‌سازی","problem":"کیف متمایز دست‌دوز در بازار آنلاین کم پیدا می‌شود","targetCustomer":"خانم‌های ۲۵ تا ۴۵ سال شهرهای بزرگ","revenueModel":"فروش مستقیم آنلاین","category":"فروشگاه آنلاین","tags":["کیف","دست‌دوز"],"revenuePaths":[{"model":"اشتراک ماهانه","pricing":"۲۰۰ هزار تومان در ماه","notes":"پس از ۱۰۰ مشتری اول"},{"model":"کمیسیون از سفارش‌سازها","pricing":"۱۰٪ هر سفارش","notes":""}],"features":[{"title":"سفارش‌سازی رنگ و سایز","detail":"انتخاب در صفحهٔ محصول"},{"title":"ارسال در ۷۲ ساعت","detail":"ضمانت تحویل"}],"competitors":[{"name":"فروشگاه‌های حضوری کیف","url":"","capabilities":"لمس فیزیکی محصول","pros":"اعتماد بیشتر مشتری","cons":"قیمت بالاتر و تنوع کمتر"},{"name":"مارکت‌پلیس‌های عمومی","url":"","capabilities":"تنوع بالا","pros":"قیمت رقابتی","cons":"کیفیت غیرقابل‌تضمین"}],"intakeSource":"AI_INTAKE"}')
IDEA_ID=$(python3 -c "import json;print(json.load(open('/tmp/s57-idea.json'))['data']['idea']['id'])" 2>/dev/null)
if { [ "$icodes" = "200" ] || [ "$icodes" = "201" ]; } && [ -n "$IDEA_ID" ]; then ok "idea created (${IDEA_ID:0:12}…)"; else bad "idea -> $icodes $(head -c 300 /tmp/s57-idea.json)"; echo "SMOKE-57 RESULT: PASS=$PASS FAIL=$FAIL"; exit 1; fi

echo "== 4. GET detail: arrays persisted + EXTRACTED ledger =="
gcode=$(curl -s -b /tmp/s57-cookies.txt -o /tmp/s57-get.json -w '%{http_code}' "$BASE/api/ideas/$IDEA_ID")
check=$(python3 - <<'PY'
import json
try:
    d = json.load(open('/tmp/s57-get.json'))['data']['idea']
    rp = json.loads(d['revenuePaths']); f = json.loads(d['features']); c = json.loads(d['competitors'])
    fs = json.loads(d['fieldSources'])
    print("OK" if (len(rp) == 2 and len(f) == 2 and len(c) == 2
      and rp[0]['model'] == "اشتراک ماهانه"
      and fs['competitors']['tag'] == "EXTRACTED"
      and fs['features']['tag'] == "EXTRACTED"
      and fs['revenuePaths']['tag'] == "EXTRACTED") else "MISMATCH")
except Exception as e:
    print("ERR", e)
PY
)
if [ "$gcode" = "200" ] && [ "$check" = "OK" ]; then ok "GET: 2+2+2 rows stored, deep fields EXTRACTED"; else bad "GET -> $gcode check=$check"; fi

echo "== 5. PATCH with RESEARCHED flag + sourceUrl on competitors =="
pcode=$(curl -s -b /tmp/s57-cookies.txt -o /tmp/s57-patch.json -w '%{http_code}' -X PATCH "$BASE/api/ideas/$IDEA_ID" -H 'content-type: application/json' \
  -d '{"competitors":[{"name":"مارکت‌پلیس‌های عمومی","url":"https://example.com/marketplace-report","capabilities":"تنوع بالا","pros":"قیمت رقابتی","cons":"کیفیت غیرقابل‌تضمین"}],"fieldFlags":{"competitors":{"tag":"RESEARCHED","sourceUrl":"https://example.com/marketplace-report"}}}')
ledger=$(python3 - <<'PY'
import json
try:
    d = json.load(open('/tmp/s57-patch.json'))['data']['idea']
    fs = json.loads(d['fieldSources'])
    c = fs['competitors']
    rows = json.loads(d['competitors'])
    print("OK" if (c['tag'] == "RESEARCHED" and c.get('sourceUrl') == "https://example.com/marketplace-report" and len(rows) == 1) else "MISMATCH")
except Exception as e:
    print("ERR", e)
PY
)
if [ "$pcode" = "200" ] && [ "$ledger" = "OK" ]; then ok "PATCH: competitors RESEARCHED + sourceUrl stored"; else bad "PATCH -> $pcode ledger=$ledger"; fi

echo "== 6. PATCH without provenance intent leaves the ledger untouched =="
before=$(curl -s -b /tmp/s57-cookies.txt "$BASE/api/ideas/$IDEA_ID" | python3 -c "import json,sys;print(json.load(sys.stdin)['data']['idea']['fieldSources'])")
p2=$(curl -s -b /tmp/s57-cookies.txt -o /tmp/s57-patch2.json -w '%{http_code}' -X PATCH "$BASE/api/ideas/$IDEA_ID" -H 'content-type: application/json' \
  -d '{"revenuePaths":[{"model":"فروش عمده به بوتیک‌ها","pricing":"توصیه‌ای","notes":"حداقل ۲۰ عدد"}]}')
after=$(curl -s -b /tmp/s57-cookies.txt "$BASE/api/ideas/$IDEA_ID" | python3 -c "import json,sys;print(json.load(sys.stdin)['data']['idea']['fieldSources'])")
rp2=$(curl -s -b /tmp/s57-cookies.txt "$BASE/api/ideas/$IDEA_ID" | python3 -c "import json,sys;print(len(json.loads(json.load(sys.stdin)['data']['idea']['revenuePaths'])))")
if [ "$p2" = "200" ] && [ "$before" = "$after" ] && [ "$rp2" = "1" ]; then ok "ledger byte-identical after a no-intent PATCH, arrays replaced"; else bad "no-intent PATCH -> $p2 ledgerSame=$([ "$before" = "$after" ] && echo yes || echo no) rp2=$rp2"; fi

echo "== 7. schema honesty: over-cap array is rejected on production =="
ocode=$(curl -s -b /tmp/s57-cookies.txt -o /tmp/s57-cap.json -w '%{http_code}' -X POST "$BASE/api/ideas" -H 'content-type: application/json' \
  -d '{"title":"آزمایش سقف آرایه","features":[{"title":"۱"},{"title":"۲"},{"title":"۳"},{"title":"۴"},{"title":"۵"},{"title":"۶"},{"title":"۷"},{"title":"۸"},{"title":"۹"}]}')
if [ "$ocode" = "400" ] || [ "$ocode" = "422" ]; then ok "9 features -> $ocode rejected (cap holds)"; else bad "over-cap features -> $ocode $(head -c 200 /tmp/s57-cap.json)"; fi

echo "== 8. page + payload hygiene =="
pgcode=$(curl -s -b /tmp/s57-cookies.txt -o /tmp/s57-page.html -w '%{http_code}' "$BASE/ideas")
if [ "$pgcode" = "200" ]; then ok "/ideas loads 200 for the session"; else bad "/ideas -> $pgcode"; fi
secret_hits=$(rg -il "DATABASE_AUTH_TOKEN|AUTH_SECRET|CLOUDFLARE_API_TOKEN" /tmp/s57-idea.json /tmp/s57-get.json /tmp/s57-patch.json /tmp/s57-page.html 2>/dev/null | wc -l)
if [ "$secret_hits" = "0" ]; then ok "no secret names on touched live surfaces"; else bad "secret-name leak on: $(rg -il 'DATABASE_AUTH_TOKEN|AUTH_SECRET|CLOUDFLARE_API_TOKEN' /tmp/s57-idea.json /tmp/s57-get.json /tmp/s57-patch.json /tmp/s57-page.html)"; fi

echo
echo "SMOKE-57 RESULT: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" = "0" ] || exit 1
