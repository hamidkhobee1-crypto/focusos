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
  for t in 1 2 3 4 5; do
    HC=$(curl -s -o /tmp/s65-live-health.json -w '%{http_code}' --max-time 20 "$BASE/api/health" || echo 000)
    [ "$HC" = "200" ] && break
    echo "  (health attempt $t → $HC, honest retry)"; sleep 6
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

  # Seed with honest recovery: a 503 window can PARTIALLY land a seed (ideas
  # committed, later rows lost to the DB timeout), so a retry may honestly
  # answer 409 DEMO_EXISTS on a fresh account. The product's own remedy is the
  # marker-scoped clear → re-seed; the probe uses exactly that and the
  # criteria stay untouched (we verify the final state, never the attempt count).
  SC="000"
  for t in 1 2 3 4 5 6 7; do
    SC=$(api -X POST "$BASE/api/demo/seed")
    if [ "$SC" = "200" ]; then ok "demo seed → HTTP 200"; break; fi
    if [ "$SC" = "409" ]; then
      echo "  (seed → honest 409 on a fresh probe account — partial window seed; clear + re-seed)"
      for c in 1 2 3; do
        CCLR=$(api -X POST "$BASE/api/demo/clear")
        [ "$CCLR" = "200" ] && break
        echo "  (recovery clear attempt $c → $CCLR, honest retry)"; sleep 8
      done
      continue
    fi
    if [ "$SC" = "429" ]; then echo "  (seed attempt $t → 429 rate-limited, honest backoff)"; sleep 15; continue; fi
    echo "  (seed attempt $t → $SC, honest retry)"; sleep 6
  done
  if [ "$SC" != "200" ]; then bad "seed failed ($SC)"; return; fi

  # Locate the demo project id (poll through the latency window, up to 3 reads).
  PID=""
  for t in 1 2 3; do
    api "$BASE/api/projects" >/dev/null
    PID=$(python3 -c "
import json
d=json.load(open('/tmp/s65-live-last.json'))
ps=d.get('data',d).get('projects',[])
print(next((p['id'] for p in ps if 'از صفر تا صد' in (p.get('title') or '')), ''))
" 2>/dev/null)
    [ -n "$PID" ] && break
    echo "  (project lookup attempt $t → empty, honest retry)"; sleep 6
  done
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
# Real demo ledger: 3 risks (OPEN×2 + MONITORING×1 — all counted as open by
# the overview), received = the ACTUAL sales row, expenses = domain+marketing.
ok = ok and st.get('receivedRevenue')==30_000_000 and st.get('netProfit')==30_000_000-8_000_000-15_000_000
ok = ok and st.get('tasksTotal')==8 and st.get('tasksDone')==2
ok = ok and st.get('evidenceCount')==2 and st.get('openRisks')==3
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
      -d '{"kind":"CRITIQUE","stance":"WEAKNESS","title":"نمونه — پروب ۶۵ — ضعف آزمایشی بی‌پاسخ","detail":"از اسکریپت دود موج ۶۵","action":""}')
    [ "$AC" = "200" ] && break
    echo "  (create attempt $t → $AC, honest retry)"; sleep 4
  done
  local NEWID=$(python3 -c "
import json
d=json.load(open('/tmp/s65-live-last.json'))
print(d.get('data',d).get('item',{}).get('id',''))
" 2>/dev/null)
  if [ "$AC" = "200" ] && [ -n "$NEWID" ]; then ok "CRITIQUE/WEAKNESS created live ($NEWID)"; else bad "launch item create failed ($AC)"; NEWID=""; fi

  if [ -n "$NEWID" ]; then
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

  local PC="000"
  for t in 1 2 3; do
    PC=$(api -X PATCH "$BASE/api/projects/$PID/launch/$NEWID" -H 'Content-Type: application/json' \
      -d '{"action":"پاسخ ثبت شد — قانون هیچ‌چیز بی‌جواب نمی‌ماند"}')
    [ "$PC" = "200" ] && break
    echo "  (answer attempt $t → $PC, honest retry)"; sleep 5
  done
  RC2="000"
  for t in 1 2 3; do
    RC2=$(api "$BASE/api/projects/$PID/launch")
    [ "$RC2" = "200" ] && break
    sleep 5
  done
  python3 - <<'EOF'
import json,sys
sys.exit(1 if not open('/tmp/s65-live-last.json').read().lstrip().startswith('{') else 0)
EOF
  if [ $? -ne 0 ]; then bad "overview read kept failing after answer ($RC2)"; return; fi
  python3 - <<'EOF'
import json,sys
d=json.load(open('/tmp/s65-live-last.json'))
dd=d.get('data',d)
ok = dd.get('stats',{}).get('unanswered')==0
print(('  ✓ answered → unanswered back to 0' if ok else '  ✗ answer did not clear the flag'))
sys.exit(0 if ok else 1)
EOF
  [ $? -eq 0 ] && ok "PATCH answer clears the unanswered flag" || bad "PATCH answer failed ($PC)"
  fi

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

  BC="000"
  for t in 1 2 3; do
    BC=$(api "$BASE/api/projects/$PID")
    [ "$BC" = "200" ] && break
    echo "  (bundle attempt $t → $BC, honest retry)"; sleep 5
  done
  if [ "$BC" = "200" ] && python3 - <<'EOF'
import json,sys
d=json.load(open('/tmp/s65-live-last.json'))
p=d.get('data',d).get('project',{})
ok = p.get('status')=='COMPLETED' and p.get('launchedAt')
print(('  ✓ bundle live: status=COMPLETED + launchedAt present' if ok else f'  ✗ bundle wrong live: status={p.get("status")} launchedAt={p.get("launchedAt")}'))
sys.exit(0 if ok else 1)
EOF
  then ok "bundle verified: COMPLETED + launchedAt"
  else bad "bundle status wrong ($BC)"; fi

  # Honest second-completion rejection (retry through transient windows; the
  # ONLY accepted success code here is the 409 ALREADY_COMPLETED contract).
  DC="000"
  for t in 1 2 3 4 5; do
    DC=$(api -X POST "$BASE/api/projects/$PID/complete" -H 'Content-Type: application/json' \
      -d '{"reason":"تلاش دوبارهٔ پروب — باید صادقانه ۴۰۹ بدهد"}')
    { [ "$DC" = "409" ] || [ "$DC" = "200" ]; } && break
    echo "  (second-complete attempt $t → $DC, honest retry)"; sleep 5
  done
  python3 -c "
import json
d=json.load(open('/tmp/s65-live-last.json'))
e=d.get('error',{})
assert d.get('ok') is False and e.get('code')=='ALREADY_COMPLETED', e
" 2>/dev/null && ok "second completion honestly rejected (ALREADY_COMPLETED)" || bad "second completion not rejected ($DC)"

  # Cleanup: the marker-scoped clear must take the 10 launch items too.
  CC="000"
  for t in 1 2 3; do
    CC=$(api -X POST "$BASE/api/demo/clear")
    [ "$CC" = "200" ] && break
    echo "  (clear attempt $t → $CC, honest retry)"; sleep 5
  done
  python3 -c "
import json
d=json.load(open('/tmp/s65-live-last.json'))
c=d.get('data',d).get('counts',{})
assert c.get('ideas')==2 and c.get('launchItems')==10, c
" 2>/dev/null && ok "demo clear: 2 ideas + 10 launch items removed exactly" || { bad "demo clear wrong ($CC)"; python3 -c "import json;print('   counts:', json.load(open('/tmp/s65-live-last.json'))[:300] if isinstance(json.load(open('/tmp/s65-live-last.json')),str) else json.dumps(json.load(open('/tmp/s65-live-last.json')),ensure_ascii=False)[:300])" 2>/dev/null || true; }

  local HC2=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$BASE/api/health")
  [ "$HC2" = "200" ] && ok "health steady after cleanup" || bad "health degraded ($HC2)"
}

probe_domain "https://focusos.hamid-khobee1.workers.dev" "wd"
probe_domain "https://foco.xxx2.qzz.io" "qzz"

echo ""
echo "=== LIVE S65 RESULT: PASS=$PASS_COUNT FAIL=$FAIL_COUNT ==="
if [ "$FAIL_COUNT" -eq 0 ]; then echo "S65 LIVE: ALL GREEN"; exit 0; else echo "S65 LIVE: FAILURES PRESENT"; exit 1; fi
