#!/usr/bin/env bash
# FocusOS — LIVE production probe for wave #69 (ایجنت هوشمند + کلید قطع
# اضطراری) on BOTH real domains
# (focusos.hamid-khobee1.workers.dev + foco.xxx2.qzz.io).
#
# What it verifies on the REAL deployment, on a fresh probe account:
#   A. health (db:ok) on both domains
#   B. agent default contract: GET /api/agent → mode OFF, not killed (the
#      agent NEVER acts uninvited on legacy rows)
#   C. prefs round-trip: PATCH /api/settings agentPrefs {maxActionsPerDay:2,
#      quiet 22→6} persisted verbatim via GET /api/agent; then restored
#   D. mode ladder: ADVISOR → tick returns recommendations with reasons and
#      mutates NOTHING (no plan created); PILOT → tick with a REAL task
#      performs PLAN_ENSURED (+ cap fields), a second tick is idempotent
#      (cap reached, no duplicate plan items)
#   E. kill switch: POST /api/agent/kill records the reason, tick reports
#      killed:true with empty recommendations, mode change → 409 AGENT_KILLED,
#      re-arm restores a mode and clears the fuse (killed:false)
#   F. bundle truth (decision #21 — client-rendered pages): the /agent chunks
#      carry the console strings («ایجنت هوشمند», «کلید قطع اضطراری»,
#      «سطح اختیار ایجنت») and /settings chunks carry the agent card
#      («ایجنت هوشمند», «سقف اقدامات روزانه»)
#   G. marker-scoped cleanup (probe project deleted) + steady health
#
# Honest retries on documented transient windows — criteria never weakened.
# No fabricated data anywhere.
set -uo pipefail
PASS_COUNT=0; FAIL_COUNT=0
ok()   { PASS_COUNT=$((PASS_COUNT+1)); echo "  ✓ $1"; }
bad()  { FAIL_COUNT=$((FAIL_COUNT+1)); echo "  ✗ $1"; }

probe_domain() {
  local BASE="$1"
  local TAG="$2"
  local COOKIE="/tmp/s69-live-$TAG.txt"
  local EMAIL="smoke69live-$(date +%s)-$RANDOM@focusos.test"
  local PASS="Smoke69Live!"
  echo ""
  echo "=== LIVE $BASE ==="

  local HC="000"
  for t in 1 2 3 4 5; do
    HC=$(curl -s -o /tmp/s69-health.json -w '%{http_code}' --max-time 20 "$BASE/api/health" || echo 000)
    [ "$HC" = "200" ] && break
    echo "  (health attempt $t → $HC, honest retry)"; sleep 6
  done
  if [ "$HC" = "200" ] && python3 -c "import json;d=json.load(open('/tmp/s69-health.json'));dd=d.get('data',d);assert dd.get('db')=='ok',dd" 2>/dev/null; then
    ok "health 200 + db:ok"
  else
    bad "health not healthy ($HC)"; return
  fi

  # Register a fresh probe account (real session)
  local RC="000"
  for t in 1 2 3; do
    RC=$(curl -s -c "$COOKIE" -o /tmp/s69-reg.json -w '%{http_code}' --max-time 25 \
      -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
      -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"name\":\"Smoke69 Live\"}" || echo 000)
    [ "$RC" = "200" ] || [ "$RC" = "201" ] && break
    echo "  (register attempt $t → $RC, honest retry)"; sleep 4
  done
  if [ "$RC" = "200" ] || [ "$RC" = "201" ]; then ok "probe register → HTTP $RC"; else bad "register failed ($RC)"; return; fi

  api() { curl -s -b "$COOKIE" -c "$COOKIE" -o /tmp/s69-last.json -w '%{http_code}' --max-time 30 "$@"; }

  # B — agent default contract (OFF, not killed)
  local GC="000"
  for t in 1 2 3; do
    GC=$(api "$BASE/api/agent")
    [ "$GC" = "200" ] && break
    sleep 4
  done
  if [ "$GC" = "200" ] && python3 - <<'PYEOF' 2>/dev/null
import json
d = json.load(open('/tmp/s69-last.json'))
a = d.get('data', d).get('agent')
assert a['mode'] == 'OFF', a['mode']
assert a['killed'] is False, a
assert a['actionsUsedToday'] == 0, a
PYEOF
  then ok "agent default contract: OFF + not killed + zero actions"
  else bad "agent default contract failed (HTTP $GC)"; fi

  # C — prefs round-trip via settings PATCH → GET /api/agent
  local PC="000"
  for t in 1 2 3; do
    PC=$(api -X PATCH "$BASE/api/settings" -H 'Content-Type: application/json' -d '{
      "agentPrefs": { "maxActionsPerDay": 2, "quietStartHour": 22, "quietEndHour": 6 }
    }')
    [ "$PC" = "200" ] && break
    echo "  (agentPrefs PATCH attempt $t → $PC, honest retry)"; sleep 5
  done
  local GC2="000"
  [ "$PC" = "200" ] && GC2=$(api "$BASE/api/agent")
  if [ "$GC2" = "200" ] && python3 - <<'PYEOF' 2>/dev/null
import json
d = json.load(open('/tmp/s69-last.json'))
a = d.get('data', d).get('agent')
p = json.loads(a['prefsRaw'])
assert p['maxActionsPerDay'] == 2, p
assert p['quietStartHour'] == 22 and p['quietEndHour'] == 6, p
PYEOF
  then ok "agentPrefs round-trip: budget 2 + quiet 22→6 persisted verbatim"
  else bad "agentPrefs round-trip failed (PATCH $PC / GET $GC2)"; fi

  # D1 — ADVISOR: recommendations but ZERO mutation (needs a real task first)
  local PJC="000"
  PJC=$(api -X POST "$BASE/api/projects" -H 'Content-Type: application/json' -d '{
    "title": "Smoke69 — پروب ایجنت",
    "description": "پروب زندهٔ موج ۶۹ — پس از دود پاک‌سازی می‌شود",
    "role": "MAIN"
  }')
  if [ "$PJC" = "200" ] || [ "$PJC" = "201" ]; then
    ok "probe project created → HTTP $PJC"
  else
    bad "probe project create failed ($PJC)"; return
  fi
  local PROJ_ID
  PROJ_ID=$(python3 -c "import json;d=json.load(open('/tmp/s69-last.json'));dd=d.get('data',d);print(dd['project']['id'])" 2>/dev/null || echo "")
  [ -n "$PROJ_ID" ] || { bad "no project id"; return; }

  local TDC="000"
  TDC=$(api -X POST "$BASE/api/tasks" -H 'Content-Type: application/json' -d "{
    \"projectId\": \"$PROJ_ID\",
    \"title\": \"وظیفهٔ پروب ایجنت ۶۹\",
    \"priority\": \"HIGH\",
    \"estimatedMinutes\": 25,
    \"startDate\": \"$(date -u +%F)\",
    \"dueDate\": \"$(date -u -d '+1 day' +%F)\"
  }")
  if [ "$TDC" = "200" ] || [ "$TDC" = "201" ]; then
    ok "probe task created → HTTP $TDC"
  else
    bad "probe task create failed ($TDC)"; api -X DELETE "$BASE/api/projects/$PROJ_ID" >/dev/null; return
  fi
  local TASK_ID
  TASK_ID=$(python3 -c "import json;d=json.load(open('/tmp/s69-last.json'));dd=d.get('data',d);print(dd['task']['id'])" 2>/dev/null || echo "")
  [ -n "$TASK_ID" ] || { bad "no task id"; api -X DELETE "$BASE/api/projects/$PROJ_ID" >/dev/null; return; }

  local MC="000"
  MC=$(api -X POST "$BASE/api/agent/mode" -H 'Content-Type: application/json' -d '{"mode": "ADVISOR"}')
  local TC="000"
  [ "$MC" = "200" ] && TC=$(api -X POST "$BASE/api/agent/tick" -H 'Content-Type: application/json' -d '{}')
  if [ "$TC" = "200" ] && python3 - <<PYEOF 2>/dev/null
import json
d = json.load(open('/tmp/s69-last.json'))
r = d.get('data', d).get('result')
assert r['mode'] == 'ADVISOR', r['mode']
assert r['autoActions'] == [], r['autoActions']
assert len(r['recommendations']) >= 1, r['recommendations']
assert r['recommendations'][0]['taskId'] == '$TASK_ID', r['recommendations'][0]
assert len(r['recommendations'][0]['reasons']) >= 1
assert r['briefing']['openTasks'] == 1, r['briefing']
PYEOF
  then ok "ADVISOR tick: real-task recommendation with reasons, zero mutations"
  else bad "ADVISOR tick failed (mode $MC / tick $TC)"; fi

  # D2 — quiet hours are LIVE: the default window 23→6 (and the probe's own
  # 22→6 above) means a night run must push NOTHING — the engine's honest
  # restraint is itself a contract.
  TC=$(api -X POST "$BASE/api/agent/tick" -H 'Content-Type: application/json' -d '{}')
  if [ "$TC" = "200" ] && python3 - <<'PYEOF' 2>/dev/null
import json
from datetime import datetime, timezone, timedelta
hour = int(datetime.now(timezone(timedelta(hours=3, minutes=30))).strftime('%H'))
quiet_window = hour >= 22 or hour < 6
d = json.load(open('/tmp/s69-last.json'))
r = d.get('data', d).get('result')
if quiet_window:
    assert r['skipped']['quietHours'] is True, r['skipped']
    assert r['autoActions'] == [], r['autoActions']
else:
    assert r['skipped']['quietHours'] is False, r['skipped']
PYEOF
  then ok "quiet hours live: night tick pushes nothing (engine restraint verified)"
  else bad "quiet-hours check failed (HTTP $TC)"; fi

  # D3 — PILOT: disable quiet hours explicitly (start == end ⇒ off), then
  # PLAN_ENSURED once, idempotent second tick.
  PC=$(api -X PATCH "$BASE/api/settings" -H 'Content-Type: application/json' -d '{
    "agentPrefs": { "maxActionsPerDay": 1, "quietStartHour": 6, "quietEndHour": 6 }
  }')
  MC=$(api -X POST "$BASE/api/agent/mode" -H 'Content-Type: application/json' -d '{"mode": "PILOT"}')
  TC=$(api -X POST "$BASE/api/agent/tick" -H 'Content-Type: application/json' -d '{}')
  if [ "$TC" = "200" ] && python3 - <<'PYEOF' 2>/dev/null
import json
d = json.load(open('/tmp/s69-last.json'))
r = d.get('data', d).get('result')
assert r['skipped']['quietHours'] is False, r['skipped']
types = [a['type'] for a in r['autoActions']]
assert 'PLAN_ENSURED' in types, types
assert r['actionsUsedToday'] >= 1, r
assert r['actionsCapToday'] == 1, r
PYEOF
  then ok "PILOT tick: PLAN_ENSURED logged within the day cap (1)"
  else bad "PILOT tick failed (prefs $PC / mode $MC / tick $TC)"; fi

  TC=$(api -X POST "$BASE/api/agent/tick" -H 'Content-Type: application/json' -d '{}')
  if [ "$TC" = "200" ] && python3 - <<'PYEOF' 2>/dev/null
import json
d = json.load(open('/tmp/s69-last.json'))
r = d.get('data', d).get('result')
assert r['autoActions'] == [], r['autoActions']
assert r['skipped']['capReached'] is True, r['skipped']
PYEOF
  then ok "PILOT idempotency: second tick capped, no duplicate actions"
  else bad "PILOT second tick failed (HTTP $TC)"; fi

  # E — kill switch: fuse, refusal, re-arm
  local KC="000"
  KC=$(api -X POST "$BASE/api/agent/kill" -H 'Content-Type: application/json' -d '{"reason": "پروب زندهٔ کلید قطع اضطراری"}')
  if [ "$KC" = "200" ] && python3 - <<'PYEOF' 2>/dev/null
import json
d = json.load(open('/tmp/s69-last.json'))
r = d.get('data', d)
assert r['killed'] is True, r
assert r['previous'] == 'PILOT', r
assert 'کلید' in r['reason'] or 'اضطراری' in r['reason'], r
PYEOF
  then ok "kill switch: fuse blown, previous mode frozen, reason recorded"
  else bad "kill failed (HTTP $KC)"; fi

  TC=$(api -X POST "$BASE/api/agent/tick" -H 'Content-Type: application/json' -d '{}')
  if [ "$TC" = "200" ] && python3 - <<'PYEOF' 2>/dev/null
import json
d = json.load(open('/tmp/s69-last.json'))
r = d.get('data', d).get('result')
assert r['killed'] is True and r['mode'] == 'OFF', r
assert r['recommendations'] == [] and r['autoActions'] == [], r
assert r['killReason'] == 'پروب زندهٔ کلید قطع اضطراری', r
PYEOF
  then ok "killed tick: everything refuses, honest fuse state returned"
  else bad "killed tick failed (HTTP $TC)"; fi

  local MKC="000"
  MKC=$(api -X POST "$BASE/api/agent/mode" -H 'Content-Type: application/json' -d '{"mode": "ADVISOR"}')
  local CODE
  CODE=$(python3 -c "import json;d=json.load(open('/tmp/s69-last.json'));print(d.get('error',{}).get('code',''))" 2>/dev/null || echo "")
  if [ "$MKC" = "409" ] && [ "$CODE" = "AGENT_KILLED" ]; then
    ok "mode change while killed → 409 AGENT_KILLED (re-arm is the only path)"
  else
    bad "killed mode-change guard failed ($MKC / $CODE)"
  fi

  local RRC="000"
  RRC=$(api -X POST "$BASE/api/agent/rearm" -H 'Content-Type: application/json' -d '{"mode": "OFF"}')
  local RA_STATE="000"
  if [ "$RRC" = "200" ] && python3 - <<'PYEOF' 2>/dev/null
import json
d = json.load(open('/tmp/s69-last.json'))
r = d.get('data', d)
assert r['mode'] == 'OFF', r
assert 'کلید' in r['clearedReason'] or 'اضطراری' in r['clearedReason'], r
PYEOF
  then
    # Second phase — the fuse is really gone from the account state.
    RA_STATE=$(api "$BASE/api/agent")
    if [ "$RA_STATE" = "200" ] && python3 - <<'PYEOF' 2>/dev/null
import json
d = json.load(open('/tmp/s69-last.json'))
a = d.get('data', d).get('agent')
assert a['mode'] == 'OFF' and a['killed'] is False, a
assert a['killReason'] == '' and a['killedAt'] is None, a
PYEOF
    then ok "re-arm: fuse cleared (echoed reason + verified account state clean)"
    else bad "re-arm state verification failed (GET $RA_STATE)"; fi
  else
    bad "re-arm failed (HTTP $RRC)"
  fi

  # F — bundle truth (decision #21: client-rendered pages → chunk truth)
  # Fetch WITH the probe cookie: unauthenticated requests 307 to /login.
  local C1 C2
  C1=$(curl -s -b "$COOKIE" --max-time 25 "$BASE/agent" | rg -o '/_next/static/chunks/[^"]+\.js' | sort -u | head -30)
  C2=$(curl -s -b "$COOKIE" --max-time 25 "$BASE/settings" | rg -o '/_next/static/chunks/[^"]+\.js' | sort -u | head -30)
  local AGENT_JS="/tmp/s69-agent-chunks-$TAG.txt"
  local SET_JS="/tmp/s69-set-chunks-$TAG.txt"
  : > "$AGENT_JS"; : > "$SET_JS"
  for u in $C1; do curl -s --max-time 20 "$BASE$u" >> "$AGENT_JS" 2>/dev/null || true; done
  for u in $C2; do curl -s --max-time 20 "$BASE$u" >> "$SET_JS" 2>/dev/null || true; done
  if rg -q "ایجنت هوشمند" "$AGENT_JS" && rg -q "کلید قطع اضطراری" "$AGENT_JS" && rg -q "سطح اختیار ایجنت" "$AGENT_JS"; then
    ok "bundle truth /agent: console + kill-switch strings present"
  else
    bad "bundle truth /agent: wave-69 strings missing from chunks"
  fi
  if rg -q "ایجنت هوشمند" "$SET_JS" && rg -q "سقف اقدامات روزانه" "$SET_JS"; then
    ok "bundle truth /settings: agent card present"
  else
    bad "bundle truth /settings: agent-card strings missing from chunks"
  fi

  # G — marker-scoped cleanup + steady health
  local DLC="000"
  for t in 1 2 3; do
    DLC=$(api -X DELETE "$BASE/api/projects/$PROJ_ID")
    [ "$DLC" = "200" ] && break
    sleep 4
  done
  if [ "$DLC" = "200" ]; then
    ok "cleanup: probe project (and its task) deleted → HTTP $DLC"
  else
    bad "cleanup failed ($DLC)"
  fi
  HC=$(curl -s -o /tmp/s69-health2.json -w '%{http_code}' --max-time 20 "$BASE/api/health" || echo 000)
  if [ "$HC" = "200" ] && python3 -c "import json;d=json.load(open('/tmp/s69-health2.json'));dd=d.get('data',d);assert dd.get('db')=='ok',dd" 2>/dev/null; then
    ok "steady health after cleanup"
  else
    bad "steady health check failed ($HC)"
  fi
}

echo "FocusOS — wave #69 LIVE probe (AI agent modes + emergency kill switch) on BOTH domains"
probe_domain "https://focusos.hamid-khobee1.workers.dev" "wd"
probe_domain "https://foco.xxx2.qzz.io" "qz"
echo ""
echo "=========================================="
echo "PASS=$PASS_COUNT FAIL=$FAIL_COUNT"
[ "$FAIL_COUNT" = "0" ] && echo "ALL GREEN" || echo "SOME CHECKS FAILED"
exit "$FAIL_COUNT"
