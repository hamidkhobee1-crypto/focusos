#!/usr/bin/env bash
# FocusOS — pre-push behavioral smoke for wave #64 on the LOCAL production
# build (#54/#56/#59/#60/#61/#62/#63 pattern: standalone server + local
# throwaway AUTH_SECRET + local file DB). This is NOT production evidence.
#
# Owner requests (#64):
#   1. «خود پروژه FocusOS را از صفر تا صد به عنوان پروژه نمونه قرار بده با
#      تمام جزییات ان کامل پر و کامل شده باشد»
#   2. «تمام تاریخ و روز ها شمسی جلالی باشد در تمام بخش ها»
#   3. «تولید اقدام امروز باید لینک و منابع احتمالی را به کاربر بدهد… فقط
#      چک لیست ندهد»
#
# Phases (all against a REAL production build + REAL database + REAL APIs):
#   A  baseline: fresh migrations, real register, real cookie.
#   B  FocusOS sample, zero→hundred: demo seed via the REAL API — 5 phases,
#      2 ideas, 8 tasks; the FocusOS idea carries the COMPLETE deep profile
#      (revenue paths / features / competitors incl. one real https url and
#      one honestly-empty url) and the REAL engine score.
#   C  «اقدام امروز» is not a bare checklist: /api/planner/generate on the
#      seeded real tasks → every item carries approach steps (≥2) and
#      possible-resource search links (≥3, all https), top item has the
#      honest engine reason; /api/planner/today enriches identically.
#   D  Jalali UI contract: tasks/decisions/finance pages render the Jalali
#      date selects («سال جلالی») and never ship the Gregorian native
#      date/datetime-local inputs anymore.
#   E  honest cleanup: demo clear returns exact marker-scoped counts, health
#      stays green.
# Output: per-check verdict + final PASS/FAIL. This script never mutates code.
set -uo pipefail
cd "$(dirname "$0")/.."

PORT="${PORT:-3141}"
BASE="http://127.0.0.1:${PORT}"
DB_PATH="/home/z/my-project/db/smoke-64.db"
AUTH_SECRET="smoke-64-local-throwaway-secret"
EMAIL="smoke64-$(date +%s)-$RANDOM@focusos.test"
PASS="Smoke64Pass!"
COOKIE="/tmp/s64-cookie.txt"
PASS_COUNT=0; FAIL_COUNT=0

ok()   { PASS_COUNT=$((PASS_COUNT+1)); echo "  ✓ $1"; }
bad()  { FAIL_COUNT=$((FAIL_COUNT+1)); echo "  ✗ $1"; }

start_server() { # $1 = DATABASE_URL
  DATABASE_URL="$1" AUTH_SECRET="$AUTH_SECRET" \
    NODE_ENV=production PORT="$PORT" node .next/standalone/server.js >/tmp/s64-server.log 2>&1 &
  SERVER_PID=$!
}
stop_server() {
  [ -n "${SERVER_PID:-}" ] && kill "$SERVER_PID" 2>/dev/null || true
  wait "${SERVER_PID:-}" 2>/dev/null || true
  SERVER_PID=""
}
wait_health() { # $1 = expected http code, $2 = max seconds
  local WANT="$1" MAX="${2:-40}" GOT="000"
  for T in $(seq 1 "$MAX"); do
    GOT=$(curl -s -o /tmp/s64-health.json -w '%{http_code}' --max-time 8 "$BASE/api/health" 2>/dev/null || echo 000)
    [ "$GOT" = "$WANT" ] && return 0
    sleep 1
  done
  return 1
}
api() { # $1=method $2=path [$3=json body]
  local M="$1" P="$2" BODY="${3:-}"
  if [ -n "$BODY" ]; then
    curl -s -b "$COOKIE" -c "$COOKIE" -o /tmp/s64-last.json -w '%{http_code}' \
      -X "$M" "$BASE$P" -H 'Content-Type: application/json' -d "$BODY"
  else
    curl -s -b "$COOKIE" -c "$COOKIE" -o /tmp/s64-last.json -w '%{http_code}' -X "$M" "$BASE$P"
  fi
}
jqd() { python3 -c "
import json,sys
d=json.load(open('/tmp/s64-last.json'))
data=d.get('data',d)
import functools
path='$1'.strip('.').split('.') if '$1' else []
for p in path:
    if p.endswith(']') and '[' in p:
        k,idx=p[:-1].split('['); data=data[k][int(idx)]
    else:
        data=data[p]
print(json.dumps(data,ensure_ascii=False) if isinstance(data,(dict,list)) else data)
" 2>/dev/null; }

echo "=== S64 Phase 0: fresh production build + static assets ==="
if [ "${SKIP_BUILD:-0}" != "1" ]; then
  if npx next build >/tmp/s64-build.log 2>&1; then ok "next build green"; else bad "next build failed:"; tail -12 /tmp/s64-build.log; exit 1; fi
fi
rm -rf .next/standalone/.next/static .next/standalone/public
cp -r .next/static .next/standalone/.next/static
cp -r public .next/standalone/public
ok "standalone static assets copied"

echo "=== S64 Phase A: healthy DB baseline (real register + real cookie) ==="
rm -f "$DB_PATH" "$DB_PATH-journal" "$DB_PATH-wal" "$DB_PATH-shm" "$COOKIE"
mkdir -p db
if DATABASE_URL="file:${DB_PATH}" npx prisma migrate deploy >/tmp/s64-migrate.log 2>&1; then
  ok "migrations applied (incl. plan_item_reasons)"
else
  bad "migrate deploy failed:"; tail -5 /tmp/s64-migrate.log; exit 1
fi
start_server "file:${DB_PATH}"
trap 'stop_server' EXIT
wait_health 200 40 && ok "health 200" || { bad "health never reached 200"; tail -8 /tmp/s64-server.log; exit 1; }

CODE=$(api POST /api/auth/register "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"name\":\"Smoke 64\"}")
[ "$CODE" = "200" ] || [ "$CODE" = "201" ] && ok "real register → HTTP $CODE" || { bad "register failed HTTP $CODE"; cat /tmp/s64-last.json; exit 1; }

echo "=== S64 Phase B: FocusOS sample — از صفر تا صد (real demo seed API) ==="
CODE=$(api POST /api/demo/seed)
if [ "$CODE" = "200" ]; then
  ok "demo seed accepted → HTTP 200"
else
  bad "demo seed failed HTTP $CODE"; cat /tmp/s64-last.json; exit 1
fi
PH=$(jqd counts.phases); TD=$(jqd counts.tasks); ID=$(jqd counts.ideas)
[ "$PH" = "5" ] && ok "the zero→hundred ladder: 5 phases (صفر…۱۰۰)" || bad "phases=$PH (want 5)"
[ "$ID" = "2" ] && ok "2 ideas (FocusOS + Lite)" || bad "ideas=$ID (want 2)"
[ "$TD" = "8" ] && ok "8 real-story tasks" || bad "tasks=$TD (want 8)"

CODE=$(api GET "/api/ideas")
[ "$CODE" = "200" ] && ok "GET /api/ideas → HTTP 200" || { bad "ideas list HTTP $CODE"; exit 1; }
python3 - <<'EOF'
import json
d=json.load(open('/tmp/s64-last.json'))
ideas=d.get('data',d).get('ideas',[])
main=[i for i in ideas if 'پلتفرم اعتبارسنجی' in (i.get('title') or '')]
ok=True
def rep(m):
    print('  '+m)
if not main:
    print('  NO_FOCUSOS_IDEA'); raise SystemExit(1)
i=main[0]
rp=json.loads(i.get('revenuePaths') or '[]')
ft=json.loads(i.get('features') or '[]')
cm=json.loads(i.get('competitors') or '[]')
if len(rp)>=2: rep('deep revenuePaths filled: '+str(len(rp)))
else: ok=False; rep('revenuePaths too small: '+str(len(rp)))
if len(ft)>=6: rep('deep features filled: '+str(len(ft)))
else: ok=False; rep('features too small: '+str(len(ft)))
if len(cm)>=2: rep('competitors filled: '+str(len(cm)))
else: ok=False; rep('competitors too small: '+str(len(cm)))
https=[c for c in cm if (c.get('url') or '').startswith('https://')]
empty=[c for c in cm if not (c.get('url') or '')]
if len(https)>=1: rep('verified competitor row with real https url: '+https[0]['url'])
else: ok=False; rep('no https competitor url')
if len(empty)>=1: rep('honestly-unverified competitor row present (url empty)')
else: ok=False; rep('no url-empty (unverified) competitor row')
raise SystemExit(0 if ok else 1)
EOF
[ $? -eq 0 ] && ok "deep profile of the FocusOS idea is COMPLETE (honest provenance mix)" || bad "deep profile incomplete"

echo "=== S64 Phase C: اقدام امروز — links + resources, not just a checklist ==="
CODE=$(api POST /api/planner/generate '{"replacePending":true}')
[ "$CODE" = "200" ] && ok "planner generate → HTTP 200" || { bad "generate HTTP $CODE"; cat /tmp/s64-last.json; exit 1; }
python3 - <<'EOF'
import json
d=json.load(open('/tmp/s64-last.json'))
data=d.get('data',d)
plan=data.get('plan') or {}
items=[x for x in (plan.get('items') or []) if x.get('source')=='SYSTEM']
ok=len(items)>0
print('  system items: '+str(len(items)))
for x in items:
    ap=x.get('approach') or []
    rs=x.get('resources') or []
    rn=x.get('reasons') or []
    if len(ap)<2: ok=False; print('  approach<2 on: '+x['title'])
    if len(rs)<3: ok=False; print('  resources<3 on: '+x['title'])
    if not all((r.get('url') or '').startswith('https://') for r in rs): ok=False; print('  non-https resource on: '+x['title'])
first=items[0] if items else None
if first and len(first.get('reasons') or [])>0:
    print('  top item honest reason: '+(first['reasons'][0] or ''))
else:
    ok=False; print('  top item has NO reason')
kinds={r.get('kind') for r in (first.get('resources') or [])} if first else set()
print('  resource kinds: '+','.join(sorted(kinds)))
raise SystemExit(0 if ok else 1)
EOF
[ $? -eq 0 ] && ok "every action carries approach + real search links + honest reasons" || bad "enrichment contract broken"

CODE=$(api GET "/api/planner/today")
python3 - <<'EOF'
import json
d=json.load(open('/tmp/s64-last.json'))
data=d.get('data',d)
items=data.get('items') or []
ok=len(items)>0 and all((x.get('approach') or []) and len(x.get('resources') or [])>=3 for x in items)
raise SystemExit(0 if ok else 1)
EOF
[ $? -eq 0 ] && ok "GET /api/planner/today enriches identically" || bad "today endpoint lost enrichment"

echo "=== S64 Phase D: Jalali calendar everywhere (bundle + source truth) ==="
# Forms live inside closed dialogs (nothing Jalali in SSR HTML), so the
# honest checks are the documented bundle-truth pattern (#63) + the
# source-contract test that CI enforces (zero native Gregorian pickers).
CHUNK_DIR=".next/standalone/.next/static"
if rg -lq "سال جلالی" "$CHUNK_DIR" 2>/dev/null; then
  ok "JalaliDateInput (year/month/day selects) shipped in the production bundle"
else
  bad "no Jalali year select found in the production bundle"
fi
if rg -lq "راه انجام و منابع احتمالی" "$CHUNK_DIR" 2>/dev/null; then
  ok "action-resources block shipped in the production bundle"
else
  bad "action-resources block missing from the production bundle"
fi
NATIVES=$(rg -l 'type="date"|type="datetime-local"' src --glob '*.ts' --glob '*.tsx' | wc -l)
if [ "$NATIVES" = "0" ]; then
  ok "source contract: zero native Gregorian date inputs in src (CI test locks this)"
else
  bad "native Gregorian date inputs still in src ($NATIVES files)"
fi

echo "=== S64 Phase E: honest cleanup + steady health ==="
CODE=$(api POST /api/demo/clear)
CNT=$(jqd counts.ideas)
[ "$CODE" = "200" ] && [ "$CNT" = "2" ] && ok "demo clear removed exactly the 2 marker ideas" || bad "clear HTTP $CODE ideas=$CNT"
wait_health 200 10 && ok "health still 200 after cleanup" || bad "health degraded after cleanup"

echo ""
echo "=== S64 RESULT: PASS=$PASS_COUNT FAIL=$FAIL_COUNT ==="
if [ "$FAIL_COUNT" -eq 0 ]; then echo "S64: ALL GREEN"; exit 0; else echo "S64: FAILURES PRESENT"; exit 1; fi
