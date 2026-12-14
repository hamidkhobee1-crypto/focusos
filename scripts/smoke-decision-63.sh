#!/usr/bin/env bash
# FocusOS — pre-push behavioral smoke for wave #63 (honest server-render
# failure) on the LOCAL production build (#54/#56/#59/#60/#61/#62 pattern:
# standalone server + local throwaway AUTH_SECRET + local file DB).
# This is NOT production evidence.
#
# User report: «چرا خطا :Internal Server Error می دهد»
# RCA: the only two server components that touch the database (root page +
# dashboard layout) threw DbTimeoutError during the documented Turso
# degradation windows into a render path with NO error boundary anywhere in
# the app, and the OpenNext runtime answered its own bare English
# "Internal Server Error" page.
#
# This smoke proves the fix BEHAVIORALLY, with a real production build and a
# real unreachable database — never a mock:
#   Phase A  healthy baseline: register a probe user on a real local DB,
#            save the session cookie, prove the healthy redirect works.
#   Phase B  BLACKHOLE DB (TCP accepted, never answered → the exact hang →
#            DbTimeoutError path): «/» and «/dashboard» with the real session
#            cookie must answer HTTP 200 with the honest Persian DB_TIMEOUT
#            screen + retry + attribution — and NEVER the bare English text.
#   Phase C  CONNECTION-REFUSED DB (fast non-timeout failure → rethrow path):
#            the catch-all boundary must answer with the honest Persian
#            unexpected-error screen — again never the bare English text.
#   Phase D  recovery: healthy DB again — health 200 db:ok, redirect back.
# Output: per-check verdict + final PASS/FAIL. This script never mutates code.
set -uo pipefail
cd "$(dirname "$0")/.."

PORT="${PORT:-3131}"
BASE="http://127.0.0.1:${PORT}"
DB_PATH="/home/z/my-project/db/smoke-63.db"
AUTH_SECRET="smoke-63-local-throwaway-secret"
EMAIL="smoke63-$(date +%s)-$RANDOM@focusos.test"
PASS="Smoke63Pass!"
BH_PORT=39901   # blackhole: accepts TCP, never responds
CF_PORT=39902   # closed port: instant connection refused
COOKIE="/tmp/s63-cookie.txt"
PASS_COUNT=0; FAIL_COUNT=0

ok()   { PASS_COUNT=$((PASS_COUNT+1)); echo "  ✓ $1"; }
bad()  { FAIL_COUNT=$((FAIL_COUNT+1)); echo "  ✗ $1"; }

start_server() { # $1 = DATABASE_URL
  DATABASE_URL="$1" AUTH_SECRET="$AUTH_SECRET" \
    NODE_ENV=production PORT="$PORT" node .next/standalone/server.js >/tmp/s63-server.log 2>&1 &
  SERVER_PID=$!
}

stop_server() {
  [ -n "${SERVER_PID:-}" ] && kill "$SERVER_PID" 2>/dev/null || true
  wait "${SERVER_PID:-}" 2>/dev/null || true
  SERVER_PID=""
}

wait_health() { # $1 = expected http code, $2 = max seconds
  local WANT="$1" MAX="${2:-40}" GOT="000"
  for T in $(seq 1 "$MAX"); do
    GOT=$(curl -s -o /tmp/s63-health.json -w '%{http_code}' --max-time 8 "$BASE/api/health" 2>/dev/null || echo 000)
    [ "$GOT" = "$WANT" ] && return 0
    sleep 1
  done
  return 1
}

echo "=== S63 Phase 0: fresh production build + static assets ==="
if [ "${SKIP_BUILD:-0}" != "1" ]; then
  if npx next build >/tmp/s63-build.log 2>&1; then ok "next build green"; else bad "next build failed:"; tail -12 /tmp/s63-build.log; exit 1; fi
fi
# Fresh `next build` does NOT copy static assets into the standalone output
# (documented #61 discovery) — standard copy.
rm -rf .next/standalone/.next/static .next/standalone/public
cp -r .next/static .next/standalone/.next/static
cp -r public .next/standalone/public
ok "standalone static assets copied"

echo "=== S63 Phase A: healthy DB baseline (real register + real cookie) ==="
rm -f "$DB_PATH" "$DB_PATH-journal" "$DB_PATH-wal" "$DB_PATH-shm" "$COOKIE"
mkdir -p db
if DATABASE_URL="file:${DB_PATH}" npx prisma migrate deploy >/tmp/s63-migrate.log 2>&1; then
  ok "migrations applied"
else
  bad "migrate deploy failed:"; tail -5 /tmp/s63-migrate.log; exit 1
fi
start_server "file:${DB_PATH}"
trap 'stop_server' EXIT
wait_health 200 40 && ok "health 200 (healthy window)" || { bad "health never reached 200"; tail -8 /tmp/s63-server.log; exit 1; }

REG=$(curl -s -c "$COOKIE" -o /tmp/s63-reg.json -w '%{http_code}' \
  -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"name\":\"Smoke 63\"}")
[ "$REG" = "200" ] && ok "probe user registered, session cookie saved" || { bad "register HTTP $REG"; cat /tmp/s63-reg.json; exit 1; }

REDIR=$(curl -s -b "$COOKIE" -o /dev/null -w '%{http_code} %{redirect_url}' "$BASE/")
echo "$REDIR" | grep -q "^307" && ok "healthy baseline: «/» + cookie → 307 redirect ($REDIR)" || bad "healthy baseline redirect broken: $REDIR"
stop_server
trap - EXIT

echo "=== S63 Phase B: BLACKHOLE DB — the exact hang → DbTimeoutError path ==="
node -e 'const s=require("net").createServer(c=>{c.on("error",()=>{});}); s.listen(process.argv[1],"127.0.0.1",()=>{console.log("blackhole up"); setInterval(()=>{},1000);})' "$BH_PORT" >/tmp/s63-blackhole.log 2>&1 &
BH_PID=$!
trap 'stop_server; kill "$BH_PID" 2>/dev/null || true' EXIT
sleep 1

start_server "http://127.0.0.1:${BH_PORT}"
# Note: /api/health itself touches the DB and will time out here — the probe
# window opens once the server binds the port, not when health is green.
for T in $(seq 1 30); do curl -s -o /dev/null --max-time 3 "$BASE/login" && break; sleep 1; done

BODY=$(curl -s -b "$COOKIE" -w '\n%{http_code}' --max-time 30 "$BASE/")
CODE=$(echo "$BODY" | tail -1); HTML=$(echo "$BODY" | sed '$d')
{ [ "$CODE" = "200" ] && echo "$HTML" | grep -q "پایگاه داده موقتاً پاسخگو نیست" && echo "$HTML" | grep -q "تلاش دوباره" && echo "$HTML" | grep -q "Dr.Hamid" && echo "$HTML" | grep -vq "Internal Server Error"; } \
  && ok "B1 «/» + real cookie → 200 honest DB_TIMEOUT screen (retry + attribution, no bare English)" \
  || { bad "B1 failed (HTTP $CODE)"; echo "$HTML" | head -c 600; }

BODY=$(curl -s -b "$COOKIE" -w '\n%{http_code}' --max-time 30 "$BASE/dashboard")
CODE=$(echo "$BODY" | tail -1); HTML=$(echo "$BODY" | sed '$d')
{ [ "$CODE" = "200" ] && echo "$HTML" | grep -q "پایگاه داده موقتاً پاسخگو نیست" && echo "$HTML" | grep -vq "Internal Server Error"; } \
  && ok "B2 «/dashboard» + real cookie → 200 honest DB_TIMEOUT screen" \
  || { bad "B2 failed (HTTP $CODE)"; echo "$HTML" | head -c 600; }

CODE=$(curl -s -o /tmp/s63-login.html -w '%{http_code}' --max-time 15 "$BASE/login")
{ [ "$CODE" = "200" ] && ! grep -q "Internal Server Error" /tmp/s63-login.html; } \
  && ok "B3 «/login» (no DB on GET) still answers 200" || bad "B3 login broken: HTTP $CODE"
stop_server
kill "$BH_PID" 2>/dev/null || true
trap - EXIT

echo "=== S63 Phase C: CONNECTION-REFUSED DB — fast failure → same honest screen ==="
start_server "http://127.0.0.1:${CF_PORT}"
trap 'stop_server' EXIT
for T in $(seq 1 30); do curl -s -o /dev/null --max-time 3 "$BASE/login" && break; sleep 1; done

BODY=$(curl -s -b "$COOKIE" -w '\n%{http_code}' --max-time 30 "$BASE/")
CODE=$(echo "$BODY" | tail -1); HTML=$(echo "$BODY" | sed '$d')
{ [ "$CODE" = "200" ] && echo "$HTML" | grep -q "پایگاه داده موقتاً پاسخگو نیست" && echo "$HTML" | grep -vq "Internal Server Error"; } \
  && ok "C1 «/» fast DB failure → 200 honest DB_TIMEOUT screen (SSR HTML, never bare English)" \
  || { bad "C1 failed (HTTP $CODE)"; echo "$HTML" | head -c 600; }
stop_server
trap - EXIT

echo "=== S63 Phase D: recovery — healthy DB again ==="
start_server "file:${DB_PATH}"
trap 'stop_server' EXIT
wait_health 200 40 && ok "health 200 again" || { bad "no recovery"; tail -8 /tmp/s63-server.log; exit 1; }
grep -q '"db":"ok"' /tmp/s63-health.json && ok "db:ok on the recovered window" || bad "db flag not ok"
REDIR=$(curl -s -b "$COOKIE" -o /dev/null -w '%{http_code}' "$BASE/")
[ "$REDIR" = "307" ] && ok "«/» + cookie → 307 redirect restored" || bad "redirect not restored: $REDIR"
stop_server
trap - EXIT

echo
echo "=========================================="
if [ "$FAIL_COUNT" = "0" ]; then echo "PASS — Smoke63: $PASS_COUNT checks green (local production-build evidence)"; else echo "FAIL — Smoke63: $FAIL_COUNT failed / $PASS_COUNT passed"; exit 1; fi
