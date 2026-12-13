#!/usr/bin/env bash
# FocusOS — wave #60 VISUAL CHECK: the «golden ecosystem» dashboard.
# Boots the local standalone production build on a throwaway DB, registers a
# seeded user on the EMERALD_GOLD palette, and captures REAL browser
# screenshots (desktop 1440px + mobile 390px + light-theme desktop) into
# download/ as wave evidence. This is local evidence, not production evidence.
set -uo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-3120}"
BASE="${BASE:-http://127.0.0.1:${PORT}}"
DB_PATH="/home/z/my-project/db/visual-60.db"
EMAIL="visual60@focusos.test"
PASS="Visual60Pass!"
OUT="/home/z/my-project/download"
mkdir -p "$OUT"

command -v agent-browser >/dev/null 2>&1 || { echo "✗ agent-browser CLI missing"; exit 2; }

if [ "${SKIP_SERVER:-0}" != "1" ]; then
  if [ ! -f "$DB_PATH" ]; then
    DATABASE_URL="file:${DB_PATH}" bunx prisma migrate deploy >/tmp/v60-migrate.log 2>&1 || { echo "✗ migrate failed"; tail -3 /tmp/v60-migrate.log; exit 1; }
  fi
  DATABASE_URL="file:${DB_PATH}" AUTH_SECRET="visual-60-throwaway-secret" \
    NODE_ENV=production PORT="$PORT" node .next/standalone/server.js >/tmp/v60-server.log 2>&1 &
  SERVER_PID=$!
  trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
fi

HEALTH="000"
for T in $(seq 1 30); do
  HEALTH=$(curl -s -o /tmp/v60-health.json -w '%{http_code}' --max-time 8 "$BASE/api/health" || echo 000)
  [ "$HEALTH" = "200" ] && break
  sleep 1
done
[ "$HEALTH" = "200" ] || { echo "✗ health=$HEALTH"; tail -5 /tmp/v60-server.log 2>/dev/null; exit 1; }
echo "✓ health 200"

# Register + seed + golden theme (idempotent: 409 on the second run is fine).
CODE=$(curl -s -c /tmp/v60.txt -o /tmp/v60-reg.json -w '%{http_code}' \
  -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"حمید\",\"password\":\"$PASS\"}")
echo "register=$CODE"
curl -s -b /tmp/v60.txt -o /dev/null -X POST "$BASE/api/demo/seed" || true
curl -s -b /tmp/v60.txt -o /dev/null -X PATCH "$BASE/api/settings" -H 'Content-Type: application/json' -d '{"theme":"EMERALD_GOLD"}' || true

# Fresh browser session, login through the real form.
agent-browser set viewport 1440 900 >/dev/null 2>&1 || true
agent-browser cookies clear >/dev/null 2>&1 || true
agent-browser storage local clear >/dev/null 2>&1 || true
agent-browser open "$BASE/login" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1; sleep 1.5
agent-browser find label "ایمیل" fill "$EMAIL" >/dev/null 2>&1
agent-browser find label "گذرواژه" fill "$PASS" >/dev/null 2>&1
agent-browser find role button click --name "ورود" >/dev/null 2>&1
agent-browser wait --url "/dashboard" --timeout 30000 >/dev/null 2>&1
URL="$(agent-browser get url 2>/dev/null)"
[ "$URL" = "$BASE/dashboard" ] || { echo "✗ login landed on: $URL"; exit 1; }
echo "✓ logged in → /dashboard"

# Force the golden palette locally (the boot script applies it before paint).
agent-browser eval "localStorage.setItem('focusos.theme','EMERALD_GOLD'); 'ok'" >/dev/null 2>&1
agent-browser reload >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1; sleep 2.5

CLS="$(agent-browser eval "document.documentElement.className" 2>/dev/null | tail -1)"
echo "html-class=$CLS"
H2="$(agent-browser eval "document.querySelector('.focusos-hero h2')?.textContent?.slice(0,40)||'MISSING'" 2>/dev/null | tail -1)"
echo "hero-h2=$H2"
CHIPS="$(agent-browser eval "document.querySelectorAll('#idea-assistant button[type=button]').length" 2>/dev/null | tail -1)"
echo "starter-chips=$CHIPS"
CONSOLE_N="$(agent-browser errors 2>/dev/null | wc -l | tr -d ' ')"
echo "console-errors-lines=$CONSOLE_N"

agent-browser screenshot --full "$OUT/dashboard-golden-desktop.png" >/dev/null 2>&1 && echo "✓ desktop screenshot"
agent-browser eval "window.scrollTo(0,0)" >/dev/null 2>&1

# Mobile pass.
agent-browser set viewport 390 844 >/dev/null 2>&1
sleep 1.5
agent-browser screenshot --full "$OUT/dashboard-golden-mobile.png" >/dev/null 2>&1 && echo "✓ mobile screenshot"

# Light-theme pass (hero must adapt without hard-coded hex).
agent-browser set viewport 1440 900 >/dev/null 2>&1
agent-browser eval "localStorage.setItem('focusos.theme','LIGHT'); 'ok'" >/dev/null 2>&1
agent-browser reload >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1; sleep 2
agent-browser screenshot --full "$OUT/dashboard-light-desktop.png" >/dev/null 2>&1 && echo "✓ light screenshot"

agent-browser close >/dev/null 2>&1 || true
echo "DONE"
