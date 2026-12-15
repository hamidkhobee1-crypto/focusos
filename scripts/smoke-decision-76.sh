#!/usr/bin/env bash
# Wave #76 live smoke — the scheduled reminder sweep is LIVE, gated, and
# honest, on PRODUCTION (both domains).
#
# What can honestly be verified from OUTSIDE the Worker:
#   1. health (db:ok, rateLimitTable:ok) on both domains;
#   2. the new route POST /api/notifications/sweep EXISTS in production and
#      refuses unauthenticated calls with the honest 401 SWEEP_UNAUTHORIZED;
#   3. a WRONG presented secret is also refused 401 (constant-time compare
#      path exercised against a real deployed gate);
#   4. the wave-#74 push path is untouched (sw.js with both handlers,
#      GET /api/push honest 401).
#
# The cron's own 2h run is verifiable in the Worker logs (verbatim
# [reminder-sweep] scheduled heartbeat ok: {...}) and each run writes the
# notifications.sweep audit row — that surface is INSIDE the Worker and is
# stated as the honest boundary, never claimed from here.
#
# Usage: bash scripts/smoke-decision-76.sh            # both domains
set -euo pipefail
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  PASS  $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL  $1"; }
check() { if [ "$2" = "$3" ]; then ok "$1 ($2)"; else bad "$1 — expected [$3] got [$2]"; fi }

DOMAINS=(
  "https://focusos.hamid-khobee1.workers.dev"
  "https://foco.xxx2.qzz.io"
)

echo "=== wave-76 live smoke (scheduled reminder sweep) on ${#DOMAINS[@]} domains ==="

for BASE in "${DOMAINS[@]}"; do
  echo "--- $BASE"

  # 1. health — bounded honest polling for documented transient Turso windows
  H_OK=0
  for i in 1 2 3 4 5; do
    H=$(curl -sS --max-time 20 "$BASE/api/health" || true)
    if [[ "$H" == *'"db":"ok"'* && "$H" == *'"rateLimitTable":"ok"'* ]]; then H_OK=1; break; fi
    echo "  ...health retry $i (documented transient window)"; sleep 5
  done
  [ "$H_OK" = "1" ] && ok "[$BASE] health db:ok + rateLimitTable:ok" || bad "[$BASE] health: $H"

  # 2. the new sweep route exists and refuses unauthenticated calls honestly
  C1=$(curl -sS --max-time 20 -o /tmp/sweep76-noauth.json -w '%{http_code}' \
       -X POST "$BASE/api/notifications/sweep")
  check "[$BASE] sweep unauthenticated" "$C1" "401"
  if grep -q "SWEEP_UNAUTHORIZED" /tmp/sweep76-noauth.json; then
    ok "[$BASE] honest SWEEP_UNAUTHORIZED code in body"
  else
    bad "[$BASE] body missing SWEEP_UNAUTHORIZED: $(cat /tmp/sweep76-noauth.json)"
  fi
  if grep -q "راز ارائه‌شده معتبر نیست" /tmp/sweep76-noauth.json; then
    ok "[$BASE] Persian honest message in body"
  else
    bad "[$BASE] body missing Persian message"
  fi

  # 3. a wrong secret is refused with the same honest 401
  C2=$(curl -sS --max-time 20 -o /tmp/sweep76-wrong.json -w '%{http_code}' \
       -X POST "$BASE/api/notifications/sweep" \
       -H "x-agent-sweep-secret: wrong-secret-probe-0000000000")
  check "[$BASE] sweep wrong secret" "$C2" "401"

  # 4. the wave-#74 push path is untouched
  SW_CODE=$(curl -sS --max-time 20 -o /tmp/sw76.js -w '%{http_code}' "$BASE/sw.js")
  check "[$BASE] sw.js served" "$SW_CODE" "200"
  if rg -q 'addEventListener\("push"' /tmp/sw76.js && rg -q 'notificationclick' /tmp/sw76.js; then
    ok "[$BASE] sw.js both handlers intact"
  else
    bad "[$BASE] sw.js handlers missing"
  fi

  C3=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/push")
  check "[$BASE] GET /api/push unauthenticated" "$C3" "401"
done

echo "=== summary: PASS=$PASS FAIL=$FAIL ==="
[ "$FAIL" = "0" ] && echo "ALL GREEN" || echo "FAILURES PRESENT (honest, not hidden)"
exit $([ "$FAIL" = "0" ] && echo 0 || echo 1)
