#!/usr/bin/env bash
# Smoke — wave #58 (the research-run history ledger, 2026-12-13).
# Verifies the DEPLOYED artifact honestly:
#   1. live health on BOTH domains (workers.dev + custom qzz.io)
#   2. fresh session -> a real idea exists for research
#   3. NEW GET /api/opportunities/radar/research answers 200 with an honest
#      EMPTY history for a fresh user (proves the live table + endpoint;
#      nothing is ever fabricated)
#   4. the optional ?ideaId= filter answers 200 empty for a foreign idea id
#   5. ownership: another user's idea never researches (404)
#   6. POST research honestly answers "unconfigured" on production (the
#      deployment has no search provider — documented #55) with Persian copy
#      that leaks NO developer-facing secret names
#   7. radar history endpoint regression (200 ok)
#   8. /opportunities page loads 200 for the session; no secret names on any
#      touched live surface
# All failures print and exit 1 — nothing is masked.

set -uo pipefail
cd "$(dirname "$0")/.."

BASE="${BASE_URL:-https://focusos.hamid-khobee1.workers.dev}"
QZZ="https://foco.xxx2.qzz.io"
PASS=0; FAIL=0
ok()  { echo "  ✓ $1"; PASS=$((PASS+1)); }
bad() { echo "  ✗ $1"; FAIL=$((FAIL+1)); }

echo "== 1. live health on $BASE (and qzz.io) =="
code=$(curl -s -o /tmp/s58-h.json -w '%{http_code}' "$BASE/api/health")
db=$(python3 -c "import json;print(json.load(open('/tmp/s58-h.json')).get('db',''))" 2>/dev/null)
if [ "$code" = "200" ] && [ "$db" = "ok" ]; then ok "workers.dev health 200 db:ok"; else bad "health code=$code db=$db"; fi
qcode=$(curl -s -o /tmp/s58-q.json -w '%{http_code}' "$QZZ/api/health")
qdb=$(python3 -c "import json;print(json.load(open('/tmp/s58-q.json')).get('db',''))" 2>/dev/null)
if [ "$qcode" = "200" ] && [ "$qdb" = "ok" ]; then ok "custom domain qzz.io 200 db:ok"; else bad "qzz.io code=$qcode db=$qdb"; fi

echo "== 2. fresh session + a real idea =="
EMAIL="smoke58-$(date +%s)@focusos.local"
PASS_W="Smoke58Pass!2026"
rcode=$(curl -s -o /tmp/s58-reg.json -w '%{http_code}' -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 58\",\"password\":\"$PASS_W\"}")
if [ "$rcode" = "200" ] || [ "$rcode" = "201" ]; then ok "register ($rcode)"; else bad "register -> $rcode $(head -c 200 /tmp/s58-reg.json)"; fi
lcode=$(curl -s -c /tmp/s58-cookies.txt -o /tmp/s58-login.json -w '%{http_code}' -X POST "$BASE/api/auth/login" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS_W\"}")
if [ "$lcode" = "200" ]; then ok "login (cookie jar)"; else bad "login -> $lcode $(head -c 200 /tmp/s58-login.json)"; fi
icodes=$(curl -s -b /tmp/s58-cookies.txt -o /tmp/s58-idea.json -w '%{http_code}' -X POST "$BASE/api/ideas" -H 'content-type: application/json' \
  -d '{"title":"کافه تخصصی قهوهٔ اسپرسو در محلهٔ کار","description":"قهوهٔ تخصصی با فضای مطالعه","problem":"","category":"کافه","tags":["قهوه"],"intakeSource":"MANUAL"}')
IDEA_ID=$(python3 -c "import json;print(json.load(open('/tmp/s58-idea.json'))['data']['idea']['id'])" 2>/dev/null)
if { [ "$icodes" = "200" ] || [ "$icodes" = "201" ]; } && [ -n "$IDEA_ID" ]; then ok "idea created (${IDEA_ID:0:12}…)"; else bad "idea -> $icodes $(head -c 300 /tmp/s58-idea.json)"; echo "SMOKE-58 RESULT: PASS=$PASS FAIL=$FAIL"; exit 1; fi

echo "== 3. NEW GET research history: honest empty ledger for a fresh user =="
hcode=$(curl -s -b /tmp/s58-cookies.txt -o /tmp/s58-hist.json -w '%{http_code}' "$BASE/api/opportunities/radar/research")
hcheck=$(python3 -c "
import json
try:
    d = json.load(open('/tmp/s58-hist.json'))
    print('OK' if (d.get('ok') is True and d.get('data', {}).get('history') == []) else 'MISMATCH '+json.dumps(d)[:200])
except Exception as e:
    print('ERR', e)
")
if [ "$hcode" = "200" ] && [ "$hcheck" = "OK" ]; then ok "GET history 200, ok:true, history:[] — live table exists, zero fabricated rows"; else bad "GET history -> $hcode $hcheck"; fi

echo "== 4. optional ?ideaId= filter answers honestly (empty for this idea) =="
fcode=$(curl -s -b /tmp/s58-cookies.txt -o /tmp/s58-filter.json -w '%{http_code}' "$BASE/api/opportunities/radar/research?ideaId=$IDEA_ID")
fcheck=$(python3 -c "
import json
try:
    d = json.load(open('/tmp/s58-filter.json'))
    print('OK' if (d.get('ok') is True and d.get('data', {}).get('history') == []) else 'MISMATCH '+json.dumps(d)[:200])
except Exception as e:
    print('ERR', e)
")
if [ "$fcode" = "200" ] && [ "$fcheck" = "OK" ]; then ok "?ideaId= filter 200 with empty history"; else bad "filter -> $fcode $fcheck"; fi

echo "== 5. ownership: another user's idea never researches (404) =="
EMAIL2="smoke58b-$(date +%s)@focusos.local"
curl -s -o /dev/null -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL2\",\"name\":\"Smoke 58 B\",\"password\":\"$PASS_W\"}"
curl -s -c /tmp/s58-cookies2.txt -o /dev/null -X POST "$BASE/api/auth/login" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL2\",\"password\":\"$PASS_W\"}"
ocode=$(curl -s -b /tmp/s58-cookies2.txt -o /tmp/s58-own.json -w '%{http_code}' -X POST "$BASE/api/opportunities/radar/research" -H 'content-type: application/json' \
  -d "{\"ideaId\":\"$IDEA_ID\"}")
if [ "$ocode" = "404" ]; then ok "foreign idea -> 404 (ownership holds on production)"; else bad "foreign idea -> $ocode $(head -c 200 /tmp/s58-own.json)"; fi

echo "== 6. POST research: honest unconfigured on production (no provider, #55) =="
rcode2=$(curl -s -b /tmp/s58-cookies.txt -o /tmp/s58-res.json -w '%{http_code}' -X POST "$BASE/api/opportunities/radar/research" -H 'content-type: application/json' \
  -d "{\"ideaId\":\"$IDEA_ID\"}")
rcheck=$(python3 -c "
import json
try:
    d = json.load(open('/tmp/s58-res.json'))['data']
    m = d.get('message', '')
    bad_names = ('SEARCH_API' in m) or ('DATABASE' in m) or ('AUTH_SECRET' in m)
    print('OK' if (d.get('status') == 'unconfigured' and 'فعال نشده' in m and not bad_names) else 'MISMATCH '+json.dumps(d)[:200])
except Exception as e:
    print('ERR', e)
")
if [ "$rcode2" = "200" ] && [ "$rcheck" = "OK" ]; then ok "research unconfigured + Persian copy, no secret names"; else bad "research -> $rcode2 $rcheck"; fi

echo "== 7. radar history endpoint regression (200 ok) =="
rhcode=$(curl -s -b /tmp/s58-cookies.txt -o /tmp/s58-rhist.json -w '%{http_code}' "$BASE/api/opportunities/radar")
rhcheck=$(python3 -c "
import json
try:
    d = json.load(open('/tmp/s58-rhist.json'))
    print('OK' if (d.get('ok') is True and isinstance(d.get('data', {}).get('history'), list)) else 'MISMATCH')
except Exception as e:
    print('ERR', e)
")
if [ "$rhcode" = "200" ] && [ "$rhcheck" = "OK" ]; then ok "GET radar history 200 ok"; else bad "radar history -> $rhcode $rhcheck"; fi

echo "== 8. page + payload hygiene =="
pgcode=$(curl -s -b /tmp/s58-cookies.txt -o /tmp/s58-page.html -w '%{http_code}' "$BASE/opportunities")
if [ "$pgcode" = "200" ]; then ok "/opportunities loads 200 for the session"; else bad "/opportunities -> $pgcode"; fi
secret_hits=$(rg -il "DATABASE_AUTH_TOKEN|AUTH_SECRET|CLOUDFLARE_API_TOKEN|SEARCH_API_KEY" /tmp/s58-idea.json /tmp/s58-hist.json /tmp/s58-filter.json /tmp/s58-res.json /tmp/s58-page.html 2>/dev/null | wc -l)
if [ "$secret_hits" = "0" ]; then ok "no secret names on touched live surfaces"; else bad "secret-name leak on: $(rg -il 'DATABASE_AUTH_TOKEN|AUTH_SECRET|CLOUDFLARE_API_TOKEN|SEARCH_API_KEY' /tmp/s58-idea.json /tmp/s58-hist.json /tmp/s58-filter.json /tmp/s58-res.json /tmp/s58-page.html)"; fi

echo "== 9. custom domain: health + honest empty history with its own session =="
EMAIL3="smoke58q-$(date +%s)@focusos.local"
curl -s -o /dev/null -X POST "$QZZ/api/auth/register" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL3\",\"name\":\"Smoke 58 Q\",\"password\":\"$PASS_W\"}"
curl -s -c /tmp/s58-cookies3.txt -o /dev/null -X POST "$QZZ/api/auth/login" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL3\",\"password\":\"$PASS_W\"}"
qhcode=$(curl -s -b /tmp/s58-cookies3.txt -o /tmp/s58-qhist.json -w '%{http_code}' "$QZZ/api/opportunities/radar/research")
qhcheck=$(python3 -c "
import json
try:
    d = json.load(open('/tmp/s58-qhist.json'))
    print('OK' if (d.get('ok') is True and d.get('data', {}).get('history') == []) else 'MISMATCH '+json.dumps(d)[:200])
except Exception as e:
    print('ERR', e)
")
if [ "$qhcode" = "200" ] && [ "$qhcheck" = "OK" ]; then ok "qzz.io: GET research history 200 with honest empty ledger"; else bad "qzz.io history -> $qhcode $qhcheck"; fi

echo
echo "SMOKE-58 RESULT: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" = "0" ] || exit 1
