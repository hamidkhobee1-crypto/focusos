#!/usr/bin/env bash
# FocusOS — LIVE production probe for wave #65 («بعد از ساخت») on BOTH real
# domains (focusos.hamid-khobee1.workers.dev + foco.xxx2.qzz.io).
# Real register → real demo seed → real post-launch overview (9 marker-scoped
# items + ledger-only defense stats) → real CRITIQUE/WEAKNESS create →
# unanswered=1 → real PATCH answer → unanswered=0 → real «پایان ساخت» (status
# COMPLETED + launchedAt) → real demo clear (launch items gone too) → health
# steady. Honest retries up to 3 on the documented transient Turso windows
# (503 DB_TIMEOUT) — the criteria are NEVER weakened.
set -uo pipefail
PASS_COUNT=0; FAIL_COUNT=0
ok()   { PASS_COUNT=$((PASS_COUNT+1)); echo "  ✓ $1"; }
bad()  { FAIL_COUNT=$((FAIL_COUNT+1)); echo "  ✗ $1"; }

probe_domain() {
  local BASE="$1"
  local TAG="$2"
  local COOKIE="/tmp/s65-live-$TAG.txt"
  local EMAIL="smoke65live-$(date +%s)-$RANDOM@focusos.test"
  local PASS="Smoke65Live!"
  echo ""
  echo "=== LIVE $BASE ==="

  local HC="000"
  for t in 1 2 3; do
    HC=$(curl -s -o /tmp/s65-live-health.json -w '%{http_code}' --max-time 20 "$BASE/api/health" || echo 000)
    [ "$HC" = "200" ] && break
    echo "  (health attempt $t → $HC, honest retry)"; sleep 4
  done
  if [ "$HC" = "200" ] && python3 -c "import json;d=json.load(open('/tmp/s65-live-health.json'));dd=d.get('data',d);assert dd.get('db')=='ok',dd" 2>/dev/null; then
    ok "health 200 + db:ok"
  else
    bad "health not healthy ($HC)"; return
  fi

  local RC="000"
  for t in 1 2 3; do
    RC=$(curl -s -c "$COOKIE" -o /tmp/s65-live-reg.json -w '%{http_code}' --max-time 25 \
      -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
      -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"name\":\"Smoke65 Live\"}" || echo 000)
    [ "$RC" = "200" ] || [ "$RC" = "201" ] && break
    echo "  (register attempt $t → $RC, honest retry)"; sleep 4
  done
  if [ "$RC" = "200" ] || [ "$RC" = "201" ]; then ok "probe register → HTTP $RC"; else bad "register failed ($RC)"; return; fi

  api() { curl -s -b "$COOKIE" -c "$COOKIE" -o /tmp/s65-live-last.json -w '%{http_code}' --max-time 30 "$@"; }

  local SC="000"
  for t in 1 2 3; do
    SC=$(api -X POST "$BASE/api/demo/seed")
    { [ "$SC" = "200" ] || [ "$SC" = "409" ]; } && break
    echo "  (seed attempt $t → $SC, honest retry)"; sleep 4
  done
  if [ "$SC" = "200" ]; then
    ok "demo seed → HTTP 200"
  elif [ "$SC" = "409" ]; then
    ok "demo seed → honest 409 DEMO_EXISTS (already seeded — acceptable)"
  else
    bad "seed failed ($SC)"; return
  fi

  # Locate the demo project id.
  api "$BASE/api/projects" >/dev/null
  local PID=$(python3 -c "
import json
d=json.load(open('/tmp/s65-live-last.json'))
ps=d.get('data',d).get('projects',[])
print(next(p['id'] for p in ps if 'از صفر تا صد' in (p.get('title') or '')))
" 2>/dev/null)
  if [ -n "$PID" ]; then ok "demo project located ($PID)"; else bad "demo project not found"; return; fi

  # L1: post-launch overview — 9 marker items + ledger-only stats.
  local LC="000"
  for t in 1 2 3; do
    LC=$(api "$BASE/api/projects/$PID/launch")
    [ "$LC" = "200" ] && break
    echo "  (launch overview attempt $t → $LC, honest retry)"; sleep 4
  done
  if [ "$LC" = "200" ] && python3 - <<'EOF'
import json,sys
d=json.load(open('/tmp/s65-live-last.json'))
dd=d.get('data',d)
items=dd.get('items',[]); st=dd.get('stats',{})
ok = len(items)==9
ok = ok and st.get('receivedRevenue')==30_000_000 and st.get('netProfit')==30_000_000-8_000_000-15_000_000
ok = ok and st.get('tasksTotal')==8 and st.get('tasksDone')==2
ok = ok and st.get('evidenceCount')==2 and st.get('openRisks')==2
ok = ok and st.get('unanswered')==0
ok = ok and any(i.get('kind')=='DEFENSE' and i.get('stance')=='WHY_STOP' for i in items)
print(('  ✓ overview live: 9 marker items + ledger-only defense stats (received=30M, net=7M, unanswered=0)' if ok else f'  ✗ overview wrong live: items={len(items)} stats={json.dumps(st,ensure_ascii=False)[:220]}'))
sys.exit(0 if ok else 1)
EOF
  then ok "post-launch overview verified live (7 items kinds + real demo finance numbers)"
  else bad "post-launch overview wrong live ($LC)"; fi

  # L2: a real weakness without an answer → unanswered=1, then answered → 0.
  local AC="000"
  for t in 1 2 3; do
    AC=$(api -X POST "$BASE/api/projects/$PID/launch" -H 'Content-Type: application/json' \
      -d '{"kind":"CRITIQUE","stance":"WEAKNESS","title":"پروب ۶۵ — ضعف آزمایشی بی‌پاسخ","detail":"از اسکریپت دود موج ۶۵","action":""}')
    [ "$AC" = "200" ] && break
    echo "  (create attempt $t → $AC, honest retry)"; sleep 4
  done
  local NEWID=$(python3 -c "
import json
d=json.load(open('/tmp/s65-live-last.json'))
print(d.get('data',d).get('item',{}).get('id',''))
" 2>/dev/null)
  if [ "$AC" = "200" ] && [ -n "$NEWID" ]; then ok "CRITIQUE/WEAKNESS created live ($NEWID)"; else bad "launch item create failed ($AC)"; fi

  local UC="000"
  for t in 1 2 3; do
    UC=$(api "$BASE/api/projects/$PID/launch")
    [ "$UC" = "200" ] && break
    sleep 4
  done
  python3 - <<'EOF'
import json,sys
d=json.load(open('/tmp/s65-live-last.json'))
dd=d.get('data',d)
ok = dd.get('stats',{}).get('unanswered')==1 and len(dd.get('items',[]))==10
print(('  ✓ unanswered flag live: 1 open weakness without action' if ok else '  ✗ unanswered flag wrong live'))
sys.exit(0 if ok else 1)
EOF
  [ $? -eq 0 ] && ok "nothing-unanswered flag verified live" || bad "unanswered flag wrong live"

  local PC=$(api -X PATCH "$BASE/api/projects/$PID/launch/$NEWID" -H 'Content-Type: application/json' \
    -d '{"action":"پاسخ ثبت شد — قانون هیچ‌چیز بی‌جواب نمی‌ماند"}')
  api "$BASE/api/projects/$PID/launch" >/dev/null
  python3 - <<'EOF'
import json,sys
d=json.load(open('/tmp/s65-live-last.json'))
dd=d.get('data',d)
ok = dd.get('stats',{}).get('unanswered')==0
print(('  ✓ answered → unanswered back to 0' if ok else '  ✗ answer did not clear the flag'))
sys.exit(0 if ok else 1)
EOF
  [ $? -eq 0 ] && ok "PATCH answer clears the unanswered flag" || bad "PATCH answer failed ($PC)"

  # L3: «پایان ساخت» — the only path to COMPLETED, with launchedAt.
  local KC="000"
  for t in 1 2 3; do
    KC=$(api -X POST "$BASE/api/projects/$PID/complete" -H 'Content-Type: application/json' \
      -d '{"reason":"پروب موج ۶۵ — مستندات و انتشار کامل، پایان ساخت آزمایشی"}')
    [ "$KC" = "200" ] && break
    echo "  (complete attempt $t → $KC, honest retry)"; sleep 4
  done
  if [ "$KC" = "200" ] && python3 - <<'EOF'
import json,sys
d=json.load(open('/tmp/s65-live-last.json'))
p=d.get('data',d).get('project',{})
ok = p.get('launchedAt') is not None
print('  ✓ project payload live: launchedAt='+str(p.get('launchedAt'))[:24] if ok else '  ✗ complete payload missing launchedAt')
sys.exit(0 if ok else 1)
EOF
  then ok "پایان ساخت live: 200 + launchedAt set"
  else bad "complete failed ($KC)"; fi

  api "$BASE/api/projects/$PID" >/dev/null
  python3 - <<'EOF'
import json,sys
d=json.load(open('/tmp/s65-live-last.json'))
p=d.get('data',d).get('project',{})
ok = p.get('status')=='COMPLETED' and p.get('launchedAt')
print(('  ✓ bundle live: status=COMPLETED + launchedAt present' if ok else f'  ✗ bundle wrong live: status={p.get("status")} launchedAt={p.get("launchedAt")}'))
sys.exit(0 if ok else 1)
EOF
  [ $? -eq 0 ] && ok "bundle verified: COMPLETED + launchedAt" || bad "bundle status wrong"

  # Honest second-completion rejection.
  local DC=$(api -X POST "$BASE/api/projects/$PID/complete" -H 'Content-Type: application/json' \
    -d '{"reason":"تلاش دوبارهٔ پروب — باید صادقانه ۴۰۹ بدهد"}')
  python3 -c "
import json
d=json.load(open('/tmp/s65-live-last.json'))
e=d.get('error',{})
assert d.get('ok') is False and e.get('code')=='ALREADY_COMPLETED', e
" 2>/dev/null && ok "second completion honestly rejected (ALREADY_COMPLETED)" || bad "second completion not rejected ($DC)"

  # Cleanup: the marker-scoped clear must take the 10 launch items too.
  local CC=$(api -X POST "$BASE/api/demo/clear")
  python3 -c "
import json
d=json.load(open('/tmp/s65-live-last.json'))
c=d.get('data',d).get('counts',{})
assert c.get('ideas')==2 and c.get('launchItems')==10, c
" 2>/dev/null && ok "demo clear: 2 ideas + 10 launch items removed exactly" || bad "demo clear wrong ($CC)"

  local HC2=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$BASE/api/health")
  [ "$HC2" = "200" ] && ok "health steady after cleanup" || bad "health degraded ($HC2)"
}

probe_domain "https://focusos.hamid-khobee1.workers.dev" "wd"
probe_domain "https://foco.xxx2.qzz.io" "qzz"

echo ""
echo "=== LIVE S65 RESULT: PASS=$PASS_COUNT FAIL=$FAIL_COUNT ==="
if [ "$FAIL_COUNT" -eq 0 ]; then echo "S65 LIVE: ALL GREEN"; exit 0; else echo "S65 LIVE: FAILURES PRESENT"; exit 1; fi
