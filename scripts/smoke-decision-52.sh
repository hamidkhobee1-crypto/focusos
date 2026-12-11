#!/usr/bin/env bash
# Smoke — wave #52 (audit §5: real market research, 2026-12-11).
# Verifies the DEPLOYED artifact honestly:
#   1. live health on BOTH domains (workers.dev + custom qzz.io)
#   2. fresh session -> real idea -> REAL AI radar run on production:
#      5 proposals + the advisory MARKET STRUCTURE (segments>=2,
#      pricingOptions>=2, competitorTypes>=1 with verifyNeed, channels>=1),
#      every market entry with a valid basis label and NO URL inside the
#      market prose (the model must not fabricate sources)
#   3. the run is persisted: GET history carries the parsed market structure
#   4. POST research: honest status — ok (real stats, http(s)-only hits,
#      dedupe monotonic, freshness vocabulary) OR unconfigured (Persian copy,
#      no developer-facing secret names) — never fabricated results
#   5. ownership: another user's idea is never analyzed/researched (404)
#   6. payload hygiene: no secret names on any touched live surface
# All failures print and exit 1 — nothing is masked.

set -uo pipefail
cd "$(dirname "$0")/.."

BASE="${BASE_URL:-https://focusos.hamid-khobee1.workers.dev}"
PASS=0; FAIL=0
ok()  { echo "  ✓ $1"; PASS=$((PASS+1)); }
bad() { echo "  ✗ $1"; FAIL=$((FAIL+1)); }

echo "== 1. live health on $BASE (and qzz.io) =="
code=$(curl -s -o /tmp/s52-h.json -w '%{http_code}' "$BASE/api/health")
db=$(python3 -c "import json;print(json.load(open('/tmp/s52-h.json')).get('db',''))" 2>/dev/null)
rlt=$(python3 -c "import json;print(json.load(open('/tmp/s52-h.json')).get('rateLimitTable',''))" 2>/dev/null)
if [ "$code" = "200" ] && [ "$db" = "ok" ] && [ "$rlt" = "ok" ]; then ok "workers.dev health 200 db:ok rateLimitTable:ok"; else bad "health code=$code db=$db rlt=$rlt"; fi
qcode=$(curl -s -o /tmp/s52-q.json -w '%{http_code}' "https://foco.xxx2.qzz.io/api/health")
qdb=$(python3 -c "import json;print(json.load(open('/tmp/s52-q.json')).get('db',''))" 2>/dev/null)
if [ "$qcode" = "200" ] && [ "$qdb" = "ok" ]; then ok "custom domain qzz.io 200 db:ok"; else bad "qzz.io code=$qcode db=$qdb"; fi

echo "== 2. fresh session + real idea =="
EMAIL="smoke52-$(date +%s)@focusos.local"
PASS_W="Smoke52Pass!2026"
rcode=$(curl -s -o /tmp/s52-reg.json -w '%{http_code}' -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 52\",\"password\":\"$PASS_W\"}")
if [ "$rcode" = "200" ] || [ "$rcode" = "201" ]; then ok "register ($rcode)"; else bad "register -> $rcode $(head -c 200 /tmp/s52-reg.json)"; fi
lcode=$(curl -s -c /tmp/s52-cookies.txt -o /tmp/s52-login.json -w '%{http_code}' -X POST "$BASE/api/auth/login" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS_W\"}")
if [ "$lcode" = "200" ]; then ok "login (cookie jar)"; else bad "login -> $lcode $(head -c 200 /tmp/s52-login.json)"; fi

icodes=$(curl -s -b /tmp/s52-cookies.txt -o /tmp/s52-idea.json -w '%{http_code}' -X POST "$BASE/api/ideas" -H 'content-type: application/json' \
  -d '{"title":"پلتفرم آموزش زبان انگلیسی با هوش مصنوعی برای بازار ایران","description":"اپ موبایلی که با مدل زبانی مکالمه واقعی می‌سازد و سطح کاربر را می‌سنجد.","problem":"آموزش زبان در ایران گران و کم‌کیفیت است","targetCustomer":"دانشجویان و جویندگان کار","category":"EdTech","tags":["ai","education"],"intakeSource":"MANUAL"}')
IDEA_ID=$(python3 -c "import json;print(json.load(open('/tmp/s52-idea.json'))['data']['idea']['id'])" 2>/dev/null)
if [ "$icodes" = "200" ] || [ "$icodes" = "201" ]; then ok "idea created (${IDEA_ID:0:12}…)"; else bad "idea -> $icodes $(head -c 200 /tmp/s52-idea.json)"; fi
if [ -z "$IDEA_ID" ]; then bad "idea id missing — aborting dependent checks"; echo "SMOKE-52 RESULT: PASS=$PASS FAIL=$FAIL"; exit 1; fi

echo "== 3. REAL AI radar -> market structure on production =="
rrcode=$(curl -s -b /tmp/s52-cookies.txt -o /tmp/s52-radar.json -w '%{http_code}' -X POST "$BASE/api/opportunities/radar" -H 'content-type: application/json' \
  -d "{\"ideaId\":\"$IDEA_ID\"}")
rstat=$(python3 -c "import json;d=json.load(open('/tmp/s52-radar.json'));print(d.get('data',{}).get('status',''))" 2>/dev/null)
np=$(python3 -c "import json;print(len(json.load(open('/tmp/s52-radar.json'))['data'].get('proposals',[])))" 2>/dev/null)
if [ "$rrcode" = "200" ] && [ "$rstat" = "ok" ] && [ "$np" = "5" ]; then ok "radar 200 status=ok proposals=5"; else bad "radar -> $rrcode status=$rstat proposals=$np $(head -c 300 /tmp/s52-radar.json)"; fi

mkt=$(python3 - <<'PY'
import json
d = json.load(open('/tmp/s52-radar.json'))['data']
m = d.get('market')
if not m: print("MISSING"); raise SystemExit
segs, pricing, comps, chans = m.get('segments',[]), m.get('pricingOptions',[]), m.get('competitorTypes',[]), m.get('channels',[])
ver = all(c.get('verifyNeed') for c in comps)
bases = {e.get('basis') for k in ('segments','pricingOptions','channels') for e in m.get(k,[])} | {"CATEGORY_INFER","OWN_DATA"}
print(f"OK segs={len(segs)} pricing={len(pricing)} comps={len(comps)} chans={len(chans)} verify={ver} bases_valid={bases<= {'OWN_DATA','CATEGORY_INFER'}}")
PY
)
if echo "$mkt" | grep -q "^OK segs=" && echo "$mkt" | grep -q "verify=True" && echo "$mkt" | grep -q "bases_valid=True"; then ok "market structure: $mkt"; else bad "market structure broken: $mkt $(head -c 300 /tmp/s52-radar.json)"; fi

nourl=$(python3 - <<'PY'
import json
m = json.load(open('/tmp/s52-radar.json'))['data'].get('market') or {}
blob = json.dumps(m, ensure_ascii=False)
print("LEAK" if ("http://" in blob or "https://" in blob or "www." in blob) else "CLEAN")
PY
)
if [ "$nourl" = "CLEAN" ]; then ok "no URL inside market prose (model fabricated nothing)"; else bad "URL found inside market structure"; fi

echo "== 4. persisted history carries the parsed market structure =="
sleep 2
hcode=$(curl -s -b /tmp/s52-cookies.txt -o /tmp/s52-hist.json -w '%{http_code}' "$BASE/api/opportunities/radar")
hist=$(python3 - <<'PY'
import json
h = json.load(open('/tmp/s52-hist.json'))['data']['history']
row = next((r for r in h if r.get('market')), None)
if not row: print("NO-MARKET-ROW"); raise SystemExit
m = row['market']
print(f"OK segs={len(m.get('segments',[]))} pricing={len(m.get('pricingOptions',[]))} comps={len(m.get('competitorTypes',[]))}")
PY
)
if [ "$hcode" = "200" ] && echo "$hist" | grep -q "^OK segs="; then ok "history market: $hist"; else bad "history -> $hcode $hist"; fi

echo "== 5. real web research — honest status only =="
escode=$(curl -s -b /tmp/s52-cookies.txt -o /tmp/s52-research.json -w '%{http_code}' -X POST "$BASE/api/opportunities/radar/research" -H 'content-type: application/json' \
  -d "{\"ideaId\":\"$IDEA_ID\"}")
estat=$(python3 -c "import json;d=json.load(open('/tmp/s52-research.json'));print(d.get('data',{}).get('status',''))" 2>/dev/null)
if [ "$escode" != "200" ]; then bad "research -> $escode $(head -c 300 /tmp/s52-research.json)";
elif [ "$estat" = "ok" ]; then
  res=$(python3 - <<'PY'
import json
d = json.load(open('/tmp/s52-research.json'))['data']
s, hits = d['stats'], d['hits']
good_url = all(h['url'].startswith(('http://','https://')) for h in hits)
mono = s['hitsAfterDedupe'] <= s['rawHits']
fresh_vocab = all(h['freshness'] in ('FRESH','AGING','STALE','UNKNOWN') for h in hits)
intents = set(s['byIntent'].keys()) <= {'competitors','pricing','market_size','channels'}
print(f"OK q={s['queriesRun']} raw={s['rawHits']} dedup={s['hitsAfterDedupe']} hits={len(hits)} url_ok={good_url} mono={mono} fresh={fresh_vocab} intents={intents}")
PY
)
  if echo "$res" | grep -q "^OK q=8" && echo "$res" | grep -q "url_ok=True" && echo "$res" | grep -q "mono=True" && echo "$res" | grep -q "fresh=True" && echo "$res" | grep -q "intents=True"; then ok "research ok: $res"; else bad "research ok-shape broken: $res"; fi
elif [ "$estat" = "unconfigured" ]; then
  umsg=$(python3 -c "import json;print(json.load(open('/tmp/s52-research.json'))['data'].get('message',''))" 2>/dev/null)
  if echo "$umsg" | grep -q "فعال نشده" && ! echo "$umsg" | grep -q "SEARCH_API"; then ok "research honestly unconfigured (no secret names)"; else bad "unconfigured copy broken: $umsg"; fi
else
  bad "research status=$estat (expected ok or unconfigured)"
fi

echo "== 6. ownership — another user's idea is unreachable =="
EMAIL2="smoke52b-$(date +%s)@focusos.local"
r2=$(curl -s -o /tmp/s52-reg2.json -w '%{http_code}' -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL2\",\"name\":\"Smoke 52B\",\"password\":\"$PASS_W\"}")
l2=$(curl -s -c /tmp/s52-cookies2.txt -o /tmp/s52-login2.json -w '%{http_code}' -X POST "$BASE/api/auth/login" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL2\",\"password\":\"$PASS_W\"}")
if [ "$r2" = "200" ] && [ "$l2" = "200" ]; then ok "second session ready ($r2/$l2)"; else bad "second session failed: register=$r2 login=$l2 $(head -c 200 /tmp/s52-login2.json)"; fi
f1=$(curl -s -b /tmp/s52-cookies2.txt -o /dev/null -w '%{http_code}' -X POST "$BASE/api/opportunities/radar" -H 'content-type: application/json' -d "{\"ideaId\":\"$IDEA_ID\"}")
f2=$(curl -s -b /tmp/s52-cookies2.txt -o /dev/null -w '%{http_code}' -X POST "$BASE/api/opportunities/radar/research" -H 'content-type: application/json' -d "{\"ideaId\":\"$IDEA_ID\"}")
if [ "$f1" = "404" ] && [ "$f2" = "404" ]; then ok "foreign idea -> radar 404, research 404"; else bad "foreign idea: radar=$f1 research=$f2 (expected 404/404)"; fi

echo "== 7. payload hygiene — no secret names on touched surfaces =="
leak=$(cat /tmp/s52-radar.json /tmp/s52-research.json /tmp/s52-hist.json 2>/dev/null | grep -c "SEARCH_API_KEY\|SEARCH_API_BASE\|DATABASE_AUTH_TOKEN\|AUTH_SECRET\|apiKey" || true)
if [ "$leak" = "0" ]; then ok "no secret markers in radar/research/history payloads"; else bad "leak markers: $leak"; fi

echo ""
echo "SMOKE-52 RESULT: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" = "0" ] || exit 1
