#!/usr/bin/env bash
# Read-only Turso latency characterization — the rotating-window question,
# settled with direct DB telemetry instead of inference from worker logs.
# Alternates a trivial SELECT 1 with a REAL single-table aggregate
# (SELECT COUNT(*) FROM RateLimitWindow — the same lightweight-read class
# that surfaced as db:findUnique timeouts in production), SAMPLES times,
# GAP_SECS apart, and writes a verbatim log plus a compact summary.
# No writes anywhere. Credentials via env only, never echoed.
set -u
SAMPLES="${SAMPLES:-40}"
GAP_SECS="${GAP_SECS:-10}"
LOG="${LOG:-/tmp/db-latency.log}"
: > "$LOG"
base="${TURSO_URL#libsql://}"
api="https://${base}/v2/pipeline"
ok=0; err=0
for i in $(seq 1 "$SAMPLES"); do
  ts=$(date -u +%H:%M:%S)
  if [ $((i % 2)) -eq 1 ]; then
    sql="SELECT 1"
    label="trivial"
  else
    sql="SELECT COUNT(*) FROM RateLimitWindow"
    label="realagg "
  fi
  t0=$(date +%s%N)
  resp=$(curl -sS --max-time 37 "$api" \
    -H "Authorization: Bearer ${TURSO_TOKEN}" \
    -H 'content-type: application/json' \
    -d "{\"requests\":[{\"type\":\"execute\",\"stmt\":{\"sql\":\"${sql}\"}}]}" 2>/dev/null) || resp=""
  t1=$(date +%s%N)
  ms=$(( (t1 - t0) / 1000000 ))
  if echo "$resp" | grep -q '"type":"ok"'; then
    ok=$((ok+1)); status="ok"
    val=$(echo "$resp" | grep -o '"value":"[0-9]*"' | head -1)
    echo "[$ts] $label ${ms}ms $status $val" | tee -a "$LOG"
  else
    err=$((err+1))
    msg=$(echo "$resp" | head -c 120)
    echo "[$ts] $label ${ms}ms ERR $msg" | tee -a "$LOG"
  fi
  [ "$i" -lt "$SAMPLES" ] && sleep "$GAP_SECS"
done
echo "=== summary: ok=$ok err=$err of $SAMPLES samples ===" | tee -a "$LOG"
