#!/usr/bin/env bash
# Incident probe (2026-12-16 16:30:37 UTC, Ray a6af12db1e09a23e):
# the owner's authenticated GET /dashboard on foco.xxx2.qzz.io answered
# Cloudflare Error 1102 "Worker exceeded resource limits".
#
# Reproduction: a REAL registered probe session (the wave-#78 smoke pattern),
# then repeated authenticated GET /dashboard document requests on BOTH
# domains, measuring status + wall time. Also probes the API endpoints the
# dashboard page itself calls, to separate document-SSR failures from data
# failures. Purely observational — no criteria, no mutations beyond the
# probe account registration the project has always used.
set -uo pipefail
STAMP=$(date +%s)
EMAIL="probe79-1102-${STAMP}@probe.focusos.local"
PASSW="probe79-1102-${STAMP}k7"

DOMAINS=("https://focusos.hamid-khobee1.workers.dev" "https://foco.xxx2.qzz.io")

for BASE in "${DOMAINS[@]}"; do
  LABEL="${BASE#https://}"
  JAR=/tmp/probe79-${STAMP}-${LABEL//./-}.cookies
  rm -f "$JAR"
  echo "=== $BASE — session setup ==="
  # register with bounded retries (documented Turso transient windows), 409 → login
  CODE=0
  for i in 1 2 3 4 5 6 7 8; do
    CODE=$(curl -sS --max-time 25 -c "$JAR" -o /tmp/probe79.reg.json -w '%{http_code}' \
      -X POST "$BASE/api/auth/register" \
      -H 'content-type: application/json' \
      -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSW\",\"name\":\"Probe 1102\"}" || true)
    if [ "$CODE" = "200" ] || [ "$CODE" = "201" ]; then echo "  registered ($CODE)"; break; fi
    if [ "$CODE" = "409" ]; then
      echo "  exists → login path"
      CODE=$(curl -sS --max-time 25 -c "$JAR" -o /tmp/probe79.reg.json -w '%{http_code}' \
        -X POST "$BASE/api/auth/login" \
        -H 'content-type: application/json' \
        -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSW\"}" || true)
      echo "  login: $CODE"; break
    fi
    echo "  ...register retry $i (code $CODE)"; sleep 6
  done

  echo "--- $BASE — authenticated GET /dashboard x5 (document request) ---"
  for n in 1 2 3 4 5; do
    curl -sS --max-time 60 -b "$JAR" -o /tmp/probe79.dash.html -w "  dash #$n: %{http_code} in %{time_total}s (size %{size_download})\n" \
      "$BASE/dashboard" || echo "  dash #$n: curl error"
    if grep -q "Error 1102" /tmp/probe79.dash.html 2>/dev/null; then echo "  >>> 1102 BODY CONFIRMED on #$n"; fi
  done

  echo "--- $BASE — dashboard data APIs (the page's own fetches) ---"
  for EP in /api/reports/summary /api/planner/today /api/focus /api/reports/trends /api/projects; do
    curl -sS --max-time 40 -b "$JAR" -o /tmp/probe79.api.json -w "  $EP: %{http_code} in %{time_total}s\n" \
      "$BASE$EP" || echo "  $EP: curl error"
  done
done
echo "=== probe done ==="
