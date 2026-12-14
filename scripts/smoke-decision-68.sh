#!/usr/bin/env bash
# FocusOS — LIVE production probe for wave #68 (تمرکز حرفه‌ای‌تر: ویجت کنار
# ساعت + تایمر موبایل واکنش‌گرا + تنظیمات تمرکز + حذف کادر متن راهنمای صوتی
# در موبایل) on BOTH real domains
# (focusos.hamid-khobee1.workers.dev + foco.xxx2.qzz.io).
#
# What it verifies on the REAL deployment:
#   A. health (db:ok) on both domains
#   B. focus prefs round-trip on the REAL API: PATCH /api/settings with the
#      three wave-68 fields (focusDurations / focusDefaultMinutes /
#      focusDailyGoalMinutes) → persisted verbatim, read back through
#      /api/auth/me; a second PATCH restores the original contract values
#      ([15,25,45,60] / 25 / 0) — the probe leaves no trace in the account
#   C. a REAL focus session started with a wave-68 custom duration (30 min —
#      a value the old hard-coded UI could never offer): project → task →
#      focus/start → the session DTO carries plannedMinutes=30 → honest
#      abandon (no fabricated minutes)
#   D. bundle truth (decision #21 — client-rendered pages): the /focus
#      chunks carry the glance-widget + remaining-time strings («جلسه در یک
#      نگاه», «باقی‌مانده», «هدف روزانه تنظیم نشده») and the /settings
#      chunks carry the focus editor + caption choice («تنظیمات تمرکز»,
#      «نمایش متن راهنمای صوتی», «هرگز — بدون کادر متن»)
#   E. marker-scoped cleanup (probe project deleted) + health steady
#
# Honest retries on documented transient Turso windows — criteria never
# weakened. No fabricated data anywhere.
set -uo pipefail
PASS_COUNT=0; FAIL_COUNT=0
ok()   { PASS_COUNT=$((PASS_COUNT+1)); echo "  ✓ $1"; }
bad()  { FAIL_COUNT=$((FAIL_COUNT+1)); echo "  ✗ $1"; }

probe_domain() {
  local BASE="$1"
  local TAG="$2"
  local COOKIE="/tmp/s68-live-$TAG.txt"
  local EMAIL="smoke68live-$(date +%s)-$RANDOM@focusos.test"
  local PASS="Smoke68Live!"
  echo ""
  echo "=== LIVE $BASE ==="

  local HC="000"
  for t in 1 2 3 4 5; do
    HC=$(curl -s -o /tmp/s68-health.json -w '%{http_code}' --max-time 20 "$BASE/api/health" || echo 000)
    [ "$HC" = "200" ] && break
    echo "  (health attempt $t → $HC, honest retry)"; sleep 6
  done
  if [ "$HC" = "200" ] && python3 -c "import json;d=json.load(open('/tmp/s68-health.json'));dd=d.get('data',d);assert dd.get('db')=='ok',dd" 2>/dev/null; then
    ok "health 200 + db:ok"
  else
    bad "health not healthy ($HC)"; return
  fi

  # Register a fresh probe account (real session)
  local RC="000"
  for t in 1 2 3; do
    RC=$(curl -s -c "$COOKIE" -o /tmp/s68-reg.json -w '%{http_code}' --max-time 25 \
      -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
      -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"name\":\"Smoke68 Live\"}" || echo 000)
    [ "$RC" = "200" ] || [ "$RC" = "201" ] && break
    echo "  (register attempt $t → $RC, honest retry)"; sleep 4
  done
  if [ "$RC" = "200" ] || [ "$RC" = "201" ]; then ok "probe register → HTTP $RC"; else bad "register failed ($RC)"; return; fi

  api() { curl -s -b "$COOKIE" -c "$COOKIE" -o /tmp/s68-last.json -w '%{http_code}' --max-time 30 "$@"; }

  # B — focus prefs round-trip (wave #68)
  local PC="000"
  for t in 1 2 3; do
    PC=$(api -X PATCH "$BASE/api/settings" -H 'Content-Type: application/json' -d '{
      "focusDurations": [15, 30, 45, 60],
      "focusDefaultMinutes": 30,
      "focusDailyGoalMinutes": 120
    }')
    [ "$PC" = "200" ] && break
    echo "  (settings PATCH attempt $t → $PC, honest retry)"; sleep 5
  done
  if [ "$PC" = "200" ]; then
    ok "focus prefs PATCH → HTTP 200"
  else
    bad "focus prefs PATCH failed ($PC)"; return
  fi

  local MC="000"
  for t in 1 2 3; do
    MC=$(api "$BASE/api/auth/me")
    [ "$MC" = "200" ] && break
    sleep 4
  done
  if [ "$MC" = "200" ] && python3 - <<'PYEOF' 2>/dev/null
import json
d = json.load(open('/tmp/s68-last.json'))
s = d.get('data', d).get('settings')
raw = s['focusDurations']
v = raw if isinstance(raw, list) else json.loads(raw)
assert v == [15, 30, 45, 60], v
assert int(s['focusDefaultMinutes']) == 30, s['focusDefaultMinutes']
assert int(s['focusDailyGoalMinutes']) == 120, s['focusDailyGoalMinutes']
PYEOF
  then ok "round-trip: durations [15,30,45,60] + default 30 + goal 120 persisted verbatim"
  else bad "focus prefs round-trip failed (HTTP $MC)"; fi

  # B2 — restore the original contract values (probe leaves no trace)
  local RC2="000"
  api -X PATCH "$BASE/api/settings" -H 'Content-Type: application/json' \
    -d '{"focusDurations": [15, 25, 45, 60], "focusDefaultMinutes": 25, "focusDailyGoalMinutes": 0}' >/dev/null
  RC2=$(api "$BASE/api/auth/me")
  if [ "$RC2" = "200" ] && python3 - <<'PYEOF' 2>/dev/null
import json
d = json.load(open('/tmp/s68-last.json'))
s = d.get('data', d).get('settings')
raw = s['focusDurations']
v = raw if isinstance(raw, list) else json.loads(raw)
assert v == [15, 25, 45, 60], v
assert int(s['focusDefaultMinutes']) == 25 and int(s['focusDailyGoalMinutes']) == 0
PYEOF
  then ok "restore: original contract values [15,25,45,60]/25/0 verified"
  else bad "restore of original values failed (HTTP $RC2)"; fi

  # C — REAL focus session with a wave-68 custom duration (30 min)
  local PJC="000"
  PJC=$(api -X POST "$BASE/api/projects" -H 'Content-Type: application/json' -d '{
    "title": "Smoke68 — پروب تمرکز حرفه‌ای",
    "description": "پروب زندهٔ موج ۶۸ — پس از دود پاک‌سازی می‌شود",
    "role": "MAIN"
  }')
  if [ "$PJC" = "200" ] || [ "$PJC" = "201" ]; then
    ok "probe project created → HTTP $PJC"
  else
    bad "probe project create failed ($PJC)"; return
  fi
  local PROJ_ID
  PROJ_ID=$(python3 -c "import json;d=json.load(open('/tmp/s68-last.json'));dd=d.get('data',d);print(dd['project']['id'])" 2>/dev/null || echo "")
  [ -n "$PROJ_ID" ] || { bad "no project id"; return; }

  local TDC="000"
  TDC=$(api -X POST "$BASE/api/tasks" -H 'Content-Type: application/json' -d "{
    \"projectId\": \"$PROJ_ID\",
    \"title\": \"وظیفهٔ پروب موج ۶۸\",
    \"priority\": \"MEDIUM\",
    \"estimatedMinutes\": 30,
    \"startDate\": \"$(date -u +%F)\",
    \"dueDate\": \"$(date -u -d '+1 day' +%F)\"
  }")
  if [ "$TDC" = "200" ] || [ "$TDC" = "201" ]; then
    ok "probe task created → HTTP $TDC"
  else
    bad "probe task create failed ($TDC)"; api -X DELETE "$BASE/api/projects/$PROJ_ID" >/dev/null; return
  fi
  local TASK_ID
  TASK_ID=$(python3 -c "import json;d=json.load(open('/tmp/s68-last.json'));dd=d.get('data',d);print(dd['task']['id'])" 2>/dev/null || echo "")
  [ -n "$TASK_ID" ] || { bad "no task id"; api -X DELETE "$BASE/api/projects/$PROJ_ID" >/dev/null; return; }

  local FSC="000"
  for t in 1 2 3; do
    FSC=$(api -X POST "$BASE/api/focus/start" -H 'Content-Type: application/json' \
      -d "{\"taskId\": \"$TASK_ID\", \"plannedMinutes\": 30}")
    [ "$FSC" = "200" ] && break
    echo "  (focus/start attempt $t → $FSC, honest retry)"; sleep 5
  done
  if [ "$FSC" = "200" ] && python3 - <<'PYEOF' 2>/dev/null
import json
d = json.load(open('/tmp/s68-last.json'))
s = d.get('data', d).get('session')
assert int(s['plannedMinutes']) == 30, s['plannedMinutes']
assert isinstance(s['elapsedSeconds'], int) and s['elapsedSeconds'] >= 0
assert 'taskTitle' in s and s['taskId']
PYEOF
  then ok "live focus session: plannedMinutes=30 (wave-68 custom duration) round-trips"
  else bad "focus session round-trip failed (HTTP $FSC)"; fi

  # Honest abandon — the probe session never fabricates minutes.
  local ABC="000"
  ABC=$(api -X POST "$BASE/api/focus/abandon" -H 'Content-Type: application/json' -d '{}')
  if [ "$ABC" = "200" ]; then
    ok "probe session abandoned honestly (no fabricated minutes)"
  else
    bad "focus abandon failed ($ABC)"
  fi

  # D — bundle truth (decision #21: client-rendered pages → chunk truth)
  # Fetch WITH the probe cookie: unauthenticated requests 307 to /login.
  local C1 C2
  C1=$(curl -s -b "$COOKIE" --max-time 25 "$BASE/focus" | rg -o '/_next/static/chunks/[^"]+\.js' | sort -u | head -30)
  C2=$(curl -s -b "$COOKIE" --max-time 25 "$BASE/settings" | rg -o '/_next/static/chunks/[^"]+\.js' | sort -u | head -30)
  local FOCUS_JS="/tmp/s68-focus-chunks-$TAG.txt"
  local SET_JS="/tmp/s68-set-chunks-$TAG.txt"
  : > "$FOCUS_JS"; : > "$SET_JS"
  for u in $C1; do curl -s --max-time 20 "$BASE$u" >> "$FOCUS_JS" 2>/dev/null || true; done
  for u in $C2; do curl -s --max-time 20 "$BASE$u" >> "$SET_JS" 2>/dev/null || true; done
  if rg -q "جلسه در یک نگاه" "$FOCUS_JS" && rg -q "باقی‌مانده" "$FOCUS_JS" && rg -q "هدف روزانه تنظیم نشده" "$FOCUS_JS"; then
    ok "bundle truth /focus: glance widget + remaining digits + honest-goal strings present"
  else
    bad "bundle truth /focus: wave-68 strings missing from chunks"
  fi
  if rg -q "تنظیمات تمرکز" "$SET_JS" && rg -q "نمایش متن راهنمای صوتی" "$SET_JS" && rg -q "بدون کادر متن" "$SET_JS"; then
    ok "bundle truth /settings: focus editor + caption choice present"
  else
    bad "bundle truth /settings: wave-68 strings missing from chunks"
  fi

  # E — marker-scoped cleanup + steady health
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
  HC=$(curl -s -o /tmp/s68-health2.json -w '%{http_code}' --max-time 20 "$BASE/api/health" || echo 000)
  if [ "$HC" = "200" ] && python3 -c "import json;d=json.load(open('/tmp/s68-health2.json'));dd=d.get('data',d);assert dd.get('db')=='ok',dd" 2>/dev/null; then
    ok "steady health after cleanup"
  else
    bad "steady health check failed ($HC)"
  fi
}

echo "FocusOS — wave #68 LIVE probe (focus professional + settings + caption) on BOTH domains"
probe_domain "https://focusos.hamid-khobee1.workers.dev" "wd"
probe_domain "https://foco.xxx2.qzz.io" "qz"
echo ""
echo "=========================================="
echo "PASS=$PASS_COUNT FAIL=$FAIL_COUNT"
[ "$FAIL_COUNT" = "0" ] && echo "ALL GREEN" || echo "SOME CHECKS FAILED"
exit "$FAIL_COUNT"
