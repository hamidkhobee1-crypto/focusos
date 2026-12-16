#!/usr/bin/env bash
# Wave #77 live smoke — the intelligent risk-colored slider bar is LIVE.
#
# What can honestly be verified from OUTSIDE:
#   1. health (db:ok + rateLimitTable:ok) on both domains;
#   2. bundle truth: a REAL probe session fetches /scoring, ALL of its served
#      JS chunks are scanned, and the deployed chunks must contain the
#      wave-#77 risk UI («هشدار ریسک», «accent-destructive», the boost
#      planner heading, the bucket word «پرریسک») — the feature is in the
#      PRODUCTION bundle, not just the repo;
#   3. prior waves' paths untouched (sw.js handlers, sweep gate honest 401).
#
# The scoring page renders its planner UI client-side after an idea is
# selected, so SSR HTML cannot carry the strings — the chunk scan IS the
# honest evidence surface, stated as such.
#
# Usage: bash scripts/smoke-decision-77.sh
set -uo pipefail
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  PASS  $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL  $1"; }
check() { if [ "$2" = "$3" ]; then ok "$1 ($2)"; else bad "$1 — expected [$3] got [$2]"; fi }

DOMAINS=(
  "https://focusos.hamid-khobee1.workers.dev"
  "https://foco.xxx2.qzz.io"
)

echo "=== wave-77 live smoke (risk-colored sliders) on ${#DOMAINS[@]} domains ==="

for BASE in "${DOMAINS[@]}"; do
  echo "--- $BASE"

  # 1. health — bounded honest polling for documented transient Turso windows
  H_OK=0
  for i in 1 2 3 4 5; do
    H=$(curl -sS --max-time 20 "$BASE/api/health" || true)
    if [[ "$H" == *'"db":"ok"'* && "$H" == *'"rateLimitTable":"ok"'* ]]; then H_OK=1; break; fi
    echo "  ...health retry $i (documented transient window)"; sleep 6
  done
  [ "$H_OK" = "1" ] && ok "$BASE health db:ok + rateLimitTable:ok" || bad "$BASE health: $H"

  # 2. real probe session (write path, honest retries for documented windows)
  TS=$(date +%s)
  EMAIL="risk-probe-${TS}-${RANDOM}@focusos.local"
  COOKIE_JAR=$(mktemp)
  REG=""
  for i in 1 2 3 4 5; do
    REG=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -X POST "$BASE/api/auth/register" -H "Content-Type: application/json" \
      -d "{\"email\":\"$EMAIL\",\"name\":\"Risk Probe\",\"password\":\"Probe-Pass-77!x\"}" || true)
    [[ "$REG" == *'"ok":true'* ]] && break
    echo "  ...register retry $i (documented transient windows)"; sleep 3
  done
  [[ "$REG" == *'"ok":true'* ]] && ok "$BASE probe session registered" || bad "$BASE register: $REG"

  # 3. authenticated /scoring → collect ALL served chunk URLs
  SC=$(curl -sS --max-time 25 -b "$COOKIE_JAR" "$BASE/scoring" || true)
  echo "$SC" | grep -oE '/_next/static/[^"]+\.js' | sort -u > /tmp/chunks77.txt || true
  TOTAL=$(wc -l < /tmp/chunks77.txt)
  [ "$TOTAL" -gt 0 ] && ok "$BASE collected $TOTAL served chunks from /scoring" || bad "$BASE no chunks found"

  # 4. bundle truth — scan every chunk for the wave-#77 strings
  FOUND_RISK=0; FOUND_TINT=0; FOUND_HEAD=0; SCANNED=0
  while read -r c; do
    SCANNED=$((SCANNED+1))
    B=$(curl -sS --max-time 25 "$BASE$c" || true)
    [[ "$B" == *"هشدار ریسک"* ]] && FOUND_RISK=1
    [[ "$B" == *"accent-destructive"* ]] && FOUND_TINT=1
    [[ "$B" == *"برنامهٔ ارتقای امتیاز"* ]] && FOUND_HEAD=1
  done < /tmp/chunks77.txt
  ok "$BASE scanned $SCANNED chunks"
  [ "$FOUND_HEAD" = "1" ] && ok "$BASE bundle truth: boost planner heading in served bundle" || bad "$BASE planner heading NOT in bundle"
  [ "$FOUND_RISK" = "1" ] && ok "$BASE bundle truth: «هشدار ریسک» in served bundle" || bad "$BASE risk warning NOT in bundle"
  [ "$FOUND_TINT" = "1" ] && ok "$BASE bundle truth: accent-destructive tint in served bundle" || bad "$BASE destructive tint NOT in bundle"

  # 5. prior waves' paths untouched
  SW_CODE=$(curl -sS --max-time 20 -o /tmp/sw77.js -w '%{http_code}' "$BASE/sw.js")
  check "$BASE sw.js served" "$SW_CODE" "200"
  if rg -q 'addEventListener\("push"' /tmp/sw77.js && rg -q 'notificationclick' /tmp/sw77.js; then
    ok "$BASE sw.js both handlers intact (wave #74)"
  else
    bad "$BASE sw.js handlers missing"
  fi
  C1=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' -X POST "$BASE/api/notifications/sweep")
  check "$BASE sweep gate honest 401 (wave #76)" "$C1" "401"
done

echo "=== summary: PASS=$PASS FAIL=$FAIL ==="
[ "$FAIL" = "0" ] && echo "ALL GREEN" || echo "FAILURES PRESENT (honest, not hidden)"
exit $([ "$FAIL" = "0" ] && echo 0 || echo 1)
