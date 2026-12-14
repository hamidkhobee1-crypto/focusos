#!/usr/bin/env bash
# FocusOS — LIVE production probe for wave #64 on BOTH real domains
# (focusos.hamid-khobee1.workers.dev + foco.xxx2.qzz.io).
# Real register → real demo seed → real deep-profile read → real planner
# generate with resources → real cleanup → health steady. Honest retries up
# to 3 on the documented transient Turso windows (503 DB_TIMEOUT) — the
# criteria are NEVER weakened.
set -uo pipefail
PASS_COUNT=0; FAIL_COUNT=0
ok()   { PASS_COUNT=$((PASS_COUNT+1)); echo "  ✓ $1"; }
bad()  { FAIL_COUNT=$((FAIL_COUNT+1)); echo "  ✗ $1"; }

probe_domain() {
  local BASE="$1"
  local TAG="$2"
  local COOKIE="/tmp/s64-live-$TAG.txt"
  local EMAIL="smoke64live-$(date +%s)-$RANDOM@focusos.test"
  local PASS="Smoke64Live!"
  echo ""
  echo "=== LIVE $BASE ==="

  local HC="000"
  for t in 1 2 3; do
    HC=$(curl -s -o /tmp/s64-live-health.json -w '%{http_code}' --max-time 20 "$BASE/api/health" || echo 000)
    [ "$HC" = "200" ] && break
    echo "  (health attempt $t → $HC, honest retry)"; sleep 4
  done
  if [ "$HC" = "200" ] && python3 -c "import json;d=json.load(open('/tmp/s64-live-health.json'));dd=d.get('data',d);assert dd.get('db')=='ok',dd" 2>/dev/null; then
    ok "health 200 + db:ok"
  else
    bad "health not healthy ($HC)"; return
  fi

  local RC="000"
  for t in 1 2 3; do
    RC=$(curl -s -c "$COOKIE" -o /tmp/s64-live-reg.json -w '%{http_code}' --max-time 25 \
      -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
      -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"name\":\"Smoke64 Live\"}" || echo 000)
    [ "$RC" = "200" ] || [ "$RC" = "201" ] && break
    echo "  (register attempt $t → $RC, honest retry)"; sleep 4
  done
  if [ "$RC" = "200" ] || [ "$RC" = "201" ]; then ok "probe register → HTTP $RC"; else bad "register failed ($RC)"; return; fi

  api() { curl -s -b "$COOKIE" -c "$COOKIE" -o /tmp/s64-live-last.json -w '%{http_code}' --max-time 30 "$@"; }

  local SC="000"
  for t in 1 2 3; do
    SC=$(api -X POST "$BASE/api/demo/seed")
    { [ "$SC" = "200" ] || [ "$SC" = "409" ]; } && break
    echo "  (seed attempt $t → $SC, honest retry)"; sleep 4
  done
  if [ "$SC" = "200" ]; then
    ok "demo seed → HTTP 200"
  elif [ "$SC" = "409" ]; then
    ok "demo seed → honest 409 DEMO_EXISTS (account already seeded — acceptable)"
  else
    bad "seed failed ($SC)"; return
  fi

  if [ "$SC" = "200" ]; then
    python3 - <<'EOF'
import json,sys
d=json.load(open('/tmp/s64-live-last.json'))
c=d.get('data',d).get('counts',{})
ok=c.get('phases')==5 and c.get('ideas')==2 and c.get('tasks')==8
print(('  ✓ zero→hundred ladder seeded (phases=5, ideas=2, tasks=8)' if ok else '  ✗ unexpected seed counts: '+json.dumps(c,ensure_ascii=False)))
sys.exit(0 if ok else 1)
EOF
    [ $? -eq 0 ] && ok "seed counts verified" || bad "seed counts wrong"
  fi

  api "$BASE/api/ideas" >/dev/null
  python3 - <<'EOF'
import json,sys
d=json.load(open('/tmp/s64-live-last.json'))
ideas=d.get('data',d).get('ideas',[])
main=[i for i in ideas if 'پلتفرم اعتبارسنجی' in (i.get('title') or '')]
ok=True
if not main: print('  ✗ FocusOS main idea missing'); sys.exit(1)
i=main[0]
rp=json.loads(i.get('revenuePaths') or '[]')
ft=json.loads(i.get('features') or '[]')
cm=json.loads(i.get('competitors') or '[]')
ok = len(rp)>=2 and len(ft)>=6 and len(cm)>=2 \
     and any((c.get('url') or '').startswith('https://') for c in cm) \
     and any(not (c.get('url') or '') for c in cm)
print(('  ✓ deep profile COMPLETE live (paths=%d, features=%d, competitors=%d)'%(len(rp),len(ft),len(cm))) if ok else '  ✗ deep profile incomplete live')
sys.exit(0 if ok else 1)
EOF
  [ $? -eq 0 ] && ok "deep profile verified live" || bad "deep profile wrong live"

  local GC="000"
  for t in 1 2 3; do
    GC=$(api -X POST "$BASE/api/planner/generate" -H 'Content-Type: application/json' -d '{"replacePending":true}')
    [ "$GC" = "200" ] && break
    echo "  (generate attempt $t → $GC, honest retry)"; sleep 4
  done
  if [ "$GC" = "200" ]; then
    python3 - <<'EOF'
import json,sys
d=json.load(open('/tmp/s64-live-last.json'))
items=[x for x in ((d.get('data',d).get('plan') or {}).get('items') or []) if x.get('source')=='SYSTEM']
ok=len(items)>0
for x in items:
    if len(x.get('approach') or [])<2: ok=False
    if len(x.get('resources') or [])<3: ok=False
    if not all((r.get('url') or '').startswith('https://') for r in (x.get('resources') or [])): ok=False
if not ok: print('  ✗ plan enrichment broken live (%d items)'%len(items))
sys.exit(0 if ok else 1)
EOF
    [ $? -eq 0 ] && ok "اقدام امروز live: items carry approach + https resources" || bad "plan enrichment broken live"
  else
    bad "planner generate failed ($GC)"
  fi

  local CC=$(api -X POST "$BASE/api/demo/clear")
  python3 -c "
import json
d=json.load(open('/tmp/s64-live-last.json'))
c=d.get('data',d).get('counts',{})
assert c.get('ideas')==2, c
" 2>/dev/null && ok "demo clear removed exactly the 2 marker ideas" || bad "demo clear wrong ($CC)"

  HC2=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$BASE/api/health")
  [ "$HC2" = "200" ] && ok "health steady after cleanup" || bad "health degraded ($HC2)"
}

probe_domain "https://focusos.hamid-khobee1.workers.dev" "wd"
probe_domain "https://foco.xxx2.qzz.io" "qzz"

echo ""
echo "=== LIVE S64 RESULT: PASS=$PASS_COUNT FAIL=$FAIL_COUNT ==="
if [ "$FAIL_COUNT" -eq 0 ]; then echo "S64 LIVE: ALL GREEN"; exit 0; else echo "S64 LIVE: FAILURES PRESENT"; exit 1; fi
