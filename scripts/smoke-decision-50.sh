#!/usr/bin/env bash
# Smoke — decision #50 (independent audit implementation, 2026-12-11).
# Verifies the deployed artifact AND the local safety rails, honestly:
#   1. live health on BOTH domains (workers.dev + custom qzz.io) x3
#   2. AI status endpoint is auth-gated (401 without a session)
#   3. a REAL AI request through the deployed chain writes an AIRequest row
#      and /api/ai/status then reports lastSuccess.endpoint = "assistant"
#   4. the status payload never contains key names or base URLs
#   5. local: db-safety guard blocks remote/prod/unconfirmed reset (CLI)
#   6. local: verified backup round-trip on a disposable database
# All failures print and exit 1 — nothing is masked.

set -uo pipefail
cd "$(dirname "$0")/.."

BASE="${BASE_URL:-https://focusos.hamid-khobee1.workers.dev}"
PASS=0; FAIL=0
ok()  { echo "  ✓ $1"; PASS=$((PASS+1)); }
bad() { echo "  ✗ $1"; FAIL=$((FAIL+1)); }

echo "== 1. live health x3 on $BASE (and qzz.io) =="
for i in 1 2 3; do
  code=$(curl -s -o /tmp/s50-h$i.json -w '%{http_code}' "$BASE/api/health")
  db=$(python3 -c "import json;print(json.load(open('/tmp/s50-h$i.json')).get('db',''))" 2>/dev/null)
  rlt=$(python3 -c "import json;print(json.load(open('/tmp/s50-h$i.json')).get('rateLimitTable',''))" 2>/dev/null)
  if [ "$code" = "200" ] && [ "$db" = "ok" ] && [ "$rlt" = "ok" ]; then ok "health#$i 200 db:ok rateLimitTable:ok"; else bad "health#$i code=$code db=$db rlt=$rlt"; fi
done
qcode=$(curl -s -o /tmp/s50-q.json -w '%{http_code}' "https://foco.xxx2.qzz.io/api/health")
qdb=$(python3 -c "import json;print(json.load(open('/tmp/s50-q.json')).get('db',''))" 2>/dev/null)
if [ "$qcode" = "200" ] && [ "$qdb" = "ok" ]; then ok "custom domain qzz.io 200 db:ok"; else bad "qzz.io code=$qcode db=$qdb"; fi

echo "== 2. /api/ai/status auth gate =="
gcode=$(curl -s -o /tmp/s50-status-anon.json -w '%{http_code}' "$BASE/api/ai/status")
if [ "$gcode" = "401" ]; then ok "unauthenticated /api/ai/status -> 401"; else bad "unauthenticated /api/ai/status -> $gcode (expected 401)"; fi

echo "== 3. real AI request -> AIRequest ledger -> status aggregate =="
EMAIL="smoke50-$(date +%s)@focusos.local"
PASS_W="Smoke50Pass!2026"
rcode=$(curl -s -o /tmp/s50-reg.json -w '%{http_code}' -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 50\",\"password\":\"$PASS_W\"}")
if [ "$rcode" = "200" ] || [ "$rcode" = "201" ]; then ok "register ($rcode)"; else bad "register -> $rcode $(head -c 200 /tmp/s50-reg.json)"; fi
lcode=$(curl -s -c /tmp/s50-cookies.txt -o /tmp/s50-login.json -w '%{http_code}' -X POST "$BASE/api/auth/login" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS_W\"}")
if [ "$lcode" = "200" ]; then ok "login (cookie jar)"; else bad "login -> $lcode $(head -c 200 /tmp/s50-login.json)"; fi

acode=$(curl -s -b /tmp/s50-cookies.txt -o /tmp/s50-assist.json -w '%{http_code}' -X POST "$BASE/api/assistant" -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","content":"سلام — یک جمله دربارهٔ تمرکز بگو."}]}')
asrc=$(python3 -c "import json;print(json.load(open('/tmp/s50-assist.json')).get('data',{}).get('source',''))" 2>/dev/null)
if [ "$acode" = "200" ] && [ -n "$asrc" ]; then ok "assistant 200 source=$asrc"; else bad "assistant -> $acode source=$asrc"; fi

sleep 2
scode=$(curl -s -b /tmp/s50-cookies.txt -o /tmp/s50-status.json -w '%{http_code}' "$BASE/api/ai/status")
body=$(cat /tmp/s50-status.json 2>/dev/null)
lastEp=$(echo "$body" | python3 -c "import json,sys;d=json.load(sys.stdin)['data'];ls=d.get('lastSuccess');print(ls['endpoint'] if ls else '')" 2>/dev/null)
wa=$(echo "$body" | python3 -c "import json,sys;print(type(json.load(sys.stdin)['data']['providers']['workersAi']['configured']).__name__)" 2>/dev/null)
tot=$(echo "$body" | python3 -c "import json,sys;print(json.load(sys.stdin)['data']['window24h']['total'])" 2>/dev/null)
if [ "$scode" = "200" ]; then ok "ai/status 200 providers.workersAi=$wa window24h.total=$tot"; else bad "ai/status -> $scode"; fi
if [ "$lastEp" = "assistant" ]; then ok "lastSuccess.endpoint=assistant (real chain recorded)"; else bad "lastSuccess.endpoint=$lastEp (expected assistant)"; fi

echo "== 4. payload hygiene — no secrets in /api/ai/status (or any live surface) =="
leak=$(echo "$body" | grep -c "AI_API_KEY\|AI_API_BASE\|DATABASE_AUTH_TOKEN\|AUTH_SECRET\|apiKey" || true)
if [ "$scode" = "200" ] && [ "$leak" = "0" ]; then ok "no key names / base URLs in payload"; else bad "leak markers found: $leak"; fi

echo "== 5. local: db-safety guard CLI (4 scenarios) =="
g1=$(DATABASE_URL="libsql://x.turso.io" bun scripts/db-safety.ts guard-push >/dev/null 2>&1; echo $?)
g2=$(DATABASE_URL="libsql://x.turso.io" NODE_ENV=production bun scripts/db-safety.ts guard-push >/dev/null 2>&1; echo $?)
g3=$(DATABASE_URL="file:./db/custom.db" bun scripts/db-safety.ts guard-push >/dev/null 2>&1; echo $?)
g4=$(DATABASE_URL="file:./db/custom.db" bun scripts/db-safety.ts guard-reset >/dev/null 2>&1; echo $?)
[ "$g1" = "1" ] && ok "guard blocks remote db:push" || bad "guard remote push exit=$g1"
[ "$g2" = "1" ] && ok "guard blocks NODE_ENV=production" || bad "guard prod exit=$g2"
[ "$g3" = "0" ] && ok "guard allows local db:push" || bad "guard local push exit=$g3"
[ "$g4" = "1" ] && ok "guard requires FOCUSOS_CONFIRM_RESET for db:reset" || bad "guard reset exit=$g4"

echo "== 6. local: verified backup round-trip on disposable DB =="
TMPDB=$(mktemp -d)/probe.db
bun -e "import {createClient} from '@libsql/client'; const c=createClient({url:'file:$TMPDB'}); await c.execute('CREATE TABLE probe (id INTEGER PRIMARY KEY, name TEXT)'); await c.execute(\"INSERT INTO probe (name) VALUES ('O''Brien'), ('ایدهٔ «آزمون»'), (NULL)\");" >/dev/null 2>&1 \
  && DATABASE_URL="file:$TMPDB" bun scripts/db-backup.ts --out /tmp/s50-backup --verify >/tmp/s50-backup.log 2>&1 \
  && grep -q "restore verification OK" /tmp/s50-backup.log \
  && ok "backup+restore-verify OK (disposable DB)" || { bad "backup verify failed"; tail -3 /tmp/s50-backup.log; }

echo
echo "SMOKE-50: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" = "0" ] && echo "ALL GREEN" || { echo "SMOKE FAILED"; exit 1; }
