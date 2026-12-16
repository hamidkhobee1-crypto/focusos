#!/usr/bin/env bash
# Wave #78 live smoke — the honest AI-quota answer, the focus smart fill
# infrastructure and the «آخرین یادآور زمان‌بندی‌شده» reader, on PRODUCTION
# (both domains).
#
# What can honestly be verified from OUTSIDE the Worker:
#   1. health (db:ok, rateLimitTable:ok) on both domains;
#   2. the new GET /api/notifications/sweep/last refuses unauthenticated
#      calls with the honest 401;
#   3. with a REAL registered probe session the route returns 200 with the
#      honest shaped contract (available/readable booleans, no userId leak);
#   4. GET /api/ai/status stays honest: providers booleans + lastError/
#      lastSuccess/window24h from the real ledger (the 2026-12-14 4006
#      quota row may or may not still be the newest error — BOTH are honest);
#   5. regression pins: sw.js both handlers, the wave-#76 sweep gate still
#      refuses unauthenticated POSTs, GET /api/push honest 401.
#
# Honest boundaries (never claimed from outside):
#   - triggering a REAL quota 503 externally is impossible while the daily
#     allocation is unexhausted — the classification is proven by tests on
#     the verbatim ledger text;
#   - the cron's own execution lives in Worker logs + the audit row.
#
# Usage: bash scripts/smoke-decision-78.sh
set -euo pipefail
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  PASS  $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL  $1"; }
check() { if [ "$2" = "$3" ]; then ok "$1 ($2)"; else bad "$1 — expected [$3] got [$2]"; fi }

# Optional override: SMOKE_DOMAINS="https://..." bash scripts/smoke-decision-78.sh
if [ -n "${SMOKE_DOMAINS:-}" ]; then
  DOMAINS=("$SMOKE_DOMAINS")
else
  DOMAINS=(
    "https://focusos.hamid-khobee1.workers.dev"
    "https://foco.xxx2.qzz.io"
  )
fi
STAMP=$(date +%s)
EMAIL="probe78-smoke-${STAMP}@probe.focusos.local"
PASSW="probe78-smoke-${STAMP}k7"
COOKIE_JAR=/tmp/smoke78.cookies
rm -f "$COOKIE_JAR"

echo "=== wave-78 live smoke on ${#DOMAINS[@]} domains ==="

for BASE in "${DOMAINS[@]}"; do
  LABEL="${BASE#https://}"
  echo "--- $BASE"

  # 1. health — bounded honest polling for documented transient Turso windows
  H_OK=0
  for i in 1 2 3 4 5 6 7 8 9 10; do
    H=$(curl -sS --max-time 20 "$BASE/api/health" || true)
    if [[ "$H" == *'"db":"ok"'* && "$H" == *'"rateLimitTable":"ok"'* ]]; then H_OK=1; break; fi
    echo "  ...health retry $i (documented transient window)"; sleep 8
  done
  [ "$H_OK" = "1" ] && ok "[$LABEL] health db:ok + rateLimitTable:ok" || bad "[$LABEL] health: $H"

  # 2. the new reader refuses unauthenticated calls honestly
  C1=$(curl -sS --max-time 20 -o /tmp/smoke78-noauth.json -w '%{http_code}' \
       "$BASE/api/notifications/sweep/last")
  check "[$LABEL] sweep/last unauthenticated" "$C1" "401"
  if grep -q "UNAUTHORIZED" /tmp/smoke78-noauth.json; then
    ok "[$LABEL] honest UNAUTHORIZED code in body"
  else
    bad "[$LABEL] body missing UNAUTHORIZED: $(cat /tmp/smoke78-noauth.json)"
  fi

  # 3. a real probe session — bounded honest retries for the documented
  # transient Turso windows (503 DB_TIMEOUT), waves #53–#77 pattern. Both
  # domains share ONE backend: if the email already exists (409 honest),
  # the session comes from LOGIN with the same probe credentials — never a
  # weakened criterion, just the documented shared-backend reality.
  REG=0
  for i in 1 2 3 4 5 6 7 8; do
    REG=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o /tmp/smoke78.reg.json -w '%{http_code}' \
         -X POST "$BASE/api/auth/register" \
         -H 'content-type: application/json' \
         -d "{\"name\":\"Probe 78 Smoke\",\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
    if [ "$REG" = "200" ] || [ "$REG" = "409" ]; then break; fi
    echo "  ...register retry $i (code $REG — documented transient window)"; sleep 12
  done
  if [ "$REG" = "200" ]; then
    ok "[$LABEL] probe account registered (200)"
  elif [ "$REG" = "409" ]; then
    ok "[$LABEL] probe email already on the shared backend (409 honest)"
    LOGIN=0
    for i in 1 2 3 4 5 6 7 8; do
      LOGIN=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o /tmp/smoke78.login.json -w '%{http_code}' \
           -X POST "$BASE/api/auth/login" \
           -H 'content-type: application/json' \
           -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
      if [ "$LOGIN" = "200" ]; then break; fi
      echo "  ...login retry $i (code $LOGIN — documented transient window)"; sleep 12
    done
    if [ "$LOGIN" = "200" ]; then
      ok "[$LABEL] probe session obtained via login on the shared backend (200)"
    else
      bad "[$LABEL] login stayed unhealthy after honest retries: $LOGIN"
    fi
  else
    bad "[$LABEL] register stayed unhealthy after honest retries: $REG"
  fi
  SESS=$(grep fos_session "$COOKIE_JAR" 2>/dev/null | awk '{print $NF}' | tail -1 || true)
  if [ -n "${SESS:-}" ]; then ok "[$LABEL] probe session cookie present"; else bad "[$LABEL] no fos_session cookie"; fi

  # 4. the shaped honest contract, authenticated (bounded honest retries)
  C4=0
  for i in 1 2 3 4 5 6 7 8; do
    C4=$(curl -sS --max-time 25 -H "cookie: fos_session=${SESS}" \
         -o /tmp/smoke78-last.json -w '%{http_code}' "$BASE/api/notifications/sweep/last" || true)
    if [ "$C4" = "200" ]; then break; fi
    echo "  ...sweep/last retry $i (code $C4 — documented transient window)"; sleep 12
  done
  check "[$LABEL] sweep/last authenticated" "$C4" "200"
  node -e '
    const v = JSON.parse(require("fs").readFileSync("/tmp/smoke78-last.json", "utf8"));
    const s = v.data ?? v;
    const has = (k) => Object.prototype.hasOwnProperty.call(s, k);
    const need = ["available","readable","sweptAt","ageMinutes","stale","candidates","synced","remindersCreated","quietHoursSkipped","truncated","myFailures","otherFailuresCount","totalFailures"];
    const missing = need.filter((k) => !has(k));
    if (missing.length === 0) { console.log("CONTRACT_OK", s.available, s.readable); } else { console.log("CONTRACT_MISSING", missing.join(",")); }
  ' > /tmp/smoke78-contract.txt
  if grep -q "CONTRACT_OK" /tmp/smoke78-contract.txt; then
    ok "[$LABEL] sweep/last honest contract complete (available/readable: $(awk '{print $2, $3}' /tmp/smoke78-contract.txt))"
  else
    bad "[$LABEL] sweep/last contract: $(cat /tmp/smoke78-contract.txt)"
  fi
  if ! grep -q '"userId"' /tmp/smoke78-last.json; then
    ok "[$LABEL] sweep/last leaks no userId field"
  else
    bad "[$LABEL] sweep/last body contains a userId"
  fi

  # 5. the AI status ledger stays honest on production (bounded honest retries)
  C5=0
  for i in 1 2 3 4 5 6 7 8; do
    C5=$(curl -sS --max-time 25 -H "cookie: fos_session=${SESS}" \
         -o /tmp/smoke78-ai.json -w '%{http_code}' "$BASE/api/ai/status" || true)
    if [ "$C5" = "200" ]; then break; fi
    echo "  ...ai/status retry $i (code $C5 — documented transient window)"; sleep 12
  done
  check "[$LABEL] ai/status authenticated" "$C5" "200"
  if node -e '
    const v = JSON.parse(require("fs").readFileSync("/tmp/smoke78-ai.json", "utf8"));
    const s = v.data ?? v;
    process.exit(s.providers && typeof s.providers.workersAi.configured === "boolean" && (s.lastError === null || typeof s.lastError.endpoint === "string") ? 0 : 1);
  '; then
    ok "[$LABEL] ai/status honest telemetry present"
  else
    bad "[$LABEL] ai/status shape unexpected: $(head -c 300 /tmp/smoke78-ai.json)"
  fi
  AI_SNIP=$(node -e '
    const v = JSON.parse(require("fs").readFileSync("/tmp/smoke78-ai.json", "utf8"));
    const s = v.data ?? v;
    console.log(JSON.stringify({providers: s.providers, lastError: s.lastError && {endpoint: s.lastError.endpoint, createdAt: s.lastError.createdAt}, window24h: s.window24h && {total: s.window24h.total, ok: s.window24h.ok, error: s.window24h.error}}));
  ')
  echo "    [evidence] ai/status: $AI_SNIP"

  # 6. regression pins — the wave-#74/76 paths untouched
  SW_CODE=$(curl -sS --max-time 20 -o /tmp/smoke78-sw.js -w '%{http_code}' "$BASE/sw.js")
  check "[$LABEL] sw.js served" "$SW_CODE" "200"
  if rg -q 'addEventListener\("push"' /tmp/smoke78-sw.js && rg -q 'notificationclick' /tmp/smoke78-sw.js; then
    ok "[$LABEL] sw.js both handlers intact"
  else
    bad "[$LABEL] sw.js handlers missing"
  fi
  C6=$(curl -sS --max-time 20 -o /tmp/smoke78-sweep401.json -w '%{http_code}' \
       -X POST "$BASE/api/notifications/sweep")
  check "[$LABEL] wave-76 sweep gate still refuses" "$C6" "401"
  C7=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/push")
  check "[$LABEL] GET /api/push unauthenticated" "$C7" "401"
done

echo "=== summary: PASS=$PASS FAIL=$FAIL ==="
[ "$FAIL" = "0" ] && echo "ALL GREEN" || echo "FAILURES PRESENT (honest, not hidden)"
exit $([ "$FAIL" = "0" ] && echo 0 || echo 1)
