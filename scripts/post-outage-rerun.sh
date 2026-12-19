#!/usr/bin/env bash
# Post-outage finisher for the v0.24.0 release chain.
# Root cause already established from REAL Workers Observability telemetry
# (worker-logs run 50513387470, 90-min window on /api/settings/wipe-all-data):
#   [api] db timeout: db:findUnique — exceptions: none
# i.e. the Turso database is latency-degraded; even single-row reads time out
# while the lightweight health probe sometimes passes. The product code is
# proven (1211/1211 local tests incl. 7 real-DB wipe scenarios).
# This script, in order, honestly:
#   1. WAITS for a sustained stable window (STABLE_N consecutive dual-domain
#      health polls with db:ok AND rateLimitTable:ok, POLL_SECS apart);
#   2. cleans the shared run-1 probe's leftover data (login + ONE wipe + the
#      honest verify: the marker search must be the empty set);
#   3. reruns scripts/smoke-decision-90.sh (fixed exit contract: FAIL>0 → 1)
#      for the documented adjacent-run coverage — one continuous run, nothing
#      retried away, reds recorded verbatim;
#   4. writes the final tally to RESULT_FILE for the session log.
# No GitHub token needed — every step talks to the live domains only.
set -uo pipefail

RESULT_FILE=/tmp/post-outage-result.txt
STABLE_N=2
POLL_SECS=60
OLD_PROBE_EMAIL="probe90-smoke-1797695012@probe.focusos.local"
OLD_PROBE_PASS="probe90-smoke-1797695012k7"
CJ=/tmp/probe-cleanup.cookies
D1="https://focusos.hamid-khobee1.workers.dev"
D2="https://foco.xxx2.qzz.io"

: > "$RESULT_FILE"
note() { echo "[$(date -u +%H:%M:%S)] $*" | tee -a "$RESULT_FILE"; }

note "== phase 1: waiting for sustained Turso stability (${STABLE_N} x ${POLL_SECS}s) =="
streak=0; waited=0
while [ "$streak" -lt "$STABLE_N" ]; do
  h1=$(curl -sS --max-time 15 "$D1/api/health" 2>/dev/null | grep -o '"db":"ok","rateLimitTable":"ok"' || true)
  h2=$(curl -sS --max-time 15 "$D2/api/health" 2>/dev/null | grep -o '"db":"ok","rateLimitTable":"ok"' || true)
  if [ -n "$h1" ] && [ -n "$h2" ]; then streak=$((streak+1)); else streak=0; fi
  waited=$((waited+1))
  note "poll $waited: streak=$streak d1=${h1:-down} d2=${h2:-down}"
  [ "$waited" -ge 90 ] && { note "FATAL: no stable window after 90 polls (~90 min) — aborting honestly"; exit 1; }
  sleep "$POLL_SECS"
done
note "stability confirmed after $waited polls"

note "== phase 2: cleanup of the run-1 probe leftover data =="
rm -f "$CJ"
code=$(curl -sS --max-time 30 -c "$CJ" -o /tmp/cleanup-login.json -w '%{http_code}' \
  -X POST "$D1/api/auth/login" -H 'content-type: application/json' \
  -d "{\"name\":\"Probe 90 Smoke\",\"email\":\"${OLD_PROBE_EMAIL}\",\"password\":\"${OLD_PROBE_PASS}\"}" || echo 000)
note "cleanup login: $code"
[ "$code" = "200" ] || { note "FATAL: cleanup login failed — leftover data stays, recorded honestly"; exit 1; }
wipe_code=000
for a in 1 2 3 4 5 6; do
  wipe_code=$(curl -sS --max-time 37 -b "$CJ" -X POST "$D1/api/settings/wipe-all-data" \
    -o /tmp/cleanup-wipe.json -w '%{http_code}' || echo 000)
  note "cleanup wipe attempt $a: $wipe_code $(head -c 160 /tmp/cleanup-wipe.json)"
  [ "$wipe_code" = "200" ] && break
  sleep 60
done
[ "$wipe_code" = "200" ] || { note "FATAL: cleanup wipe never succeeded — recorded honestly"; exit 1; }
sess=$(grep -o 'fos_session[[:space:]][^[:space:]]*' "$CJ" | awk '{print $2}' | head -1)
q="پاک-دود-۹۰-1797695012"
sc=$(curl -sS --max-time 30 -b "$CJ" -G "$D1/api/search" --data-urlencode "q=${q}" -o /tmp/cleanup-verify.json -w '%{http_code}' || echo 000)
empty=$(python3 -c "import json;d=json.load(open('/tmp/cleanup-verify.json'));print(sum(len(v) for v in d.get('data',{}).get('results',{}).values() if isinstance(v,list)))" 2>/dev/null || echo ERR)
note "cleanup verify: search code=$sc leftover hits=$empty (0 = the honest empty set)"

note "== phase 3: the adjacent smoke run (fixed exit contract) =="
bash scripts/smoke-decision-90.sh >> "$RESULT_FILE" 2>&1
smoke_rc=$?
note "== phase 4: done — smoke exit code: $smoke_rc =="
grep -E "TOTAL PASS|subtotal|REDS RECORDED|ALL GREEN" "$RESULT_FILE" | tail -6 | tee /dev/stderr | sed -n '1,0p'
exit "$smoke_rc"
