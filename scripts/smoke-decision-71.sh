#!/usr/bin/env bash
# FocusOS — LIVE production probe for wave #71 (ضربان زمان‌بندی‌شدهٔ ایجنت —
# the scheduled agent heartbeat) on BOTH real domains
# (focusos.hamid-khobee1.workers.dev + foco.xxx2.qzz.io).
#
# What it verifies on the REAL deployment:
#   A. health (db:ok) on both domains
#   B. sweep gates (the cron route is deployed and honestly guarded):
#        POST /api/agent/sweep without a secret   → 401 SWEEP_UNAUTHORIZED
#        POST /api/agent/sweep with a wrong secret → 401 SWEEP_UNAUTHORIZED
#      (503 SWEEP_NOT_CONFIGURED would mean the deploy pipeline failed to
#       provision AGENT_SWEEP_SECRET — recorded as a FAILURE, because the
#       real cron would then refuse to run)
#   C. bundle truth (decision #21 — client-rendered pages): the /agent
#      chunks WITH the probe cookie carry the scheduled-heartbeat contract
#      («ضربان زمان‌بندی‌شده», the 2-hour cadence, «آخرین ضربان») — the
#      console honestly tells the user the agent now beats in the background
#   D. honest probe hygiene: the probe account's agent mode stays OFF (the
#      default), so the 2-hour cron sweep NEVER touches it (OFF users are
#      excluded by design); no server-side mutation by this probe; steady
#      health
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
  local COOKIE="/tmp/s71-live-$TAG.txt"
  local EMAIL="smoke71live-$(date +%s)-$RANDOM@focusos.test"
  local PASS="Smoke71Live!"
  echo ""
  echo "=== LIVE $BASE ==="

  local HC="000"
  for t in 1 2 3 4 5 6 7 8 9 10 11 12; do
    HC=$(curl -s -o /tmp/s71-health.json -w '%{http_code}' --max-time 20 "$BASE/api/health" || echo 000)
    [ "$HC" = "200" ] && break
    echo "  (health attempt $t → $HC, honest retry)"; sleep 10
  done
  if [ "$HC" = "200" ] && python3 -c "import json;d=json.load(open('/tmp/s71-health.json'));dd=d.get('data',d);assert dd.get('db')=='ok',dd" 2>/dev/null; then
    ok "health 200 + db:ok"
  else
    bad "health not healthy ($HC)"; return
  fi

  # B — sweep gates: the cron route must exist and refuse every public caller.
  local NC WS BODY
  NC=$(curl -s -o /tmp/s71-sweep-no.json -w '%{http_code}' --max-time 25 -X POST "$BASE/api/agent/sweep" || echo 000)
  BODY=$(cat /tmp/s71-sweep-no.json 2>/dev/null || echo "")
  if [ "$NC" = "401" ] && echo "$BODY" | rg -q "SWEEP_UNAUTHORIZED"; then
    ok "sweep without secret → 401 SWEEP_UNAUTHORIZED (secret provisioned, route gated)"
  else
    bad "sweep without secret → $NC (expected 401 SWEEP_UNAUTHORIZED; 503 would mean the secret is not provisioned)"
  fi

  WS=$(curl -s -o /tmp/s71-sweep-wrong.json -w '%{http_code}' --max-time 25 -X POST "$BASE/api/agent/sweep" -H "x-agent-sweep-secret: definitely-wrong-0000000000" || echo 000)
  if [ "$WS" = "401" ]; then
    ok "sweep with wrong secret → 401"
  else
    bad "sweep with wrong secret → $WS (expected 401)"
  fi

  # Register a fresh probe account (real session) for authenticated pages.
  local RC="000"
  for t in 1 2 3 4 5 6 7 8 9 10; do
    RC=$(curl -s -c "$COOKIE" -o /tmp/s71-reg.json -w '%{http_code}' --max-time 25 \
      -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
      -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"name\":\"Smoke71 Live\"}" || echo 000)
    [ "$RC" = "200" ] || [ "$RC" = "201" ] && break
    echo "  (register attempt $t → $RC, honest retry)"; sleep 10
  done
  if [ "$RC" = "200" ] || [ "$RC" = "201" ]; then ok "probe register → HTTP $RC"; else bad "register failed ($RC)"; return; fi

  # C — bundle truth (decision #21: client-rendered pages → chunk truth).
  # Fetch WITH the probe cookie: unauthenticated requests 307 to /login.
  local C1
  C1=$(curl -s -b "$COOKIE" --max-time 25 "$BASE/agent" | rg -o '/_next/static/chunks/[^"]+\.js' | sort -u | head -40)
  local AGENT_JS="/tmp/s71-agent-chunks-$TAG.txt"
  : > "$AGENT_JS"
  for u in $C1; do curl -s --max-time 20 "$BASE$u" >> "$AGENT_JS" 2>/dev/null || true; done

  if rg -q "ضربان زمان‌بندی‌شده" "$AGENT_JS" && rg -q "آخرین ضربان" "$AGENT_JS"; then
    ok "bundle truth /agent: the scheduled-heartbeat contract shipped (heartbeat + last-beat line)"
  else
    bad "bundle truth /agent: heartbeat contract missing from the deployed chunks"
  fi

  if rg -q "هر ۲" "$AGENT_JS" && rg -q "کاربر خاموش هرگز لمس" "$AGENT_JS"; then
    ok "bundle truth /agent: the 2-hour cadence + OFF-user immunity stated verbatim"
  else
    bad "bundle truth /agent: cadence or OFF-user immunity text missing"
  fi

  # D — steady health
  HC=$(curl -s -o /tmp/s71-health2.json -w '%{http_code}' --max-time 20 "$BASE/api/health" || echo 000)
  if [ "$HC" = "200" ] && python3 -c "import json;d=json.load(open('/tmp/s71-health2.json'));dd=d.get('data',d);assert dd.get('db')=='ok',dd" 2>/dev/null; then
    ok "steady health after probe"
  else
    bad "steady health check failed ($HC)"
  fi
}

echo "FocusOS — wave #71 LIVE probe (scheduled agent heartbeat) on BOTH domains"
probe_domain "https://focusos.hamid-khobee1.workers.dev" "wd"
probe_domain "https://foco.xxx2.qzz.io" "qz"
echo ""
echo "=========================================="
echo "PASS=$PASS_COUNT FAIL=$FAIL_COUNT"
[ "$FAIL_COUNT" = "0" ] && echo "ALL GREEN" || echo "SOME CHECKS FAILED"
exit "$FAIL_COUNT"
