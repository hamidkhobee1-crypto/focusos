#!/usr/bin/env bash
# FocusOS — wave #61 VISUAL CHECK: the neutral professional sidebar + the
# creator attribution signature. Boots the local standalone production build
# on a throwaway DB, registers a seeded user, and captures REAL browser
# screenshots (desktop dark, compact rail, mobile sheet, desktop light) into
# download/ as wave evidence. Local evidence, not production evidence.
set -uo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-3122}"
BASE="${BASE:-http://127.0.0.1:${PORT}}"
DB_PATH="/home/z/my-project/db/visual-61.db"
EMAIL="visual61@focusos.test"
PASS="Visual61Pass!"
OUT="/home/z/my-project/download"
mkdir -p "$OUT"

command -v agent-browser >/dev/null 2>&1 || { echo "✗ agent-browser CLI missing"; exit 2; }

if [ "${SKIP_SERVER:-0}" != "1" ]; then
  if [ ! -f "$DB_PATH" ]; then
    DATABASE_URL="file:${DB_PATH}" bunx prisma migrate deploy >/tmp/v61-migrate.log 2>&1 || { echo "✗ migrate failed"; tail -3 /tmp/v61-migrate.log; exit 1; }
  fi
  DATABASE_URL="file:${DB_PATH}" AUTH_SECRET="visual-61-throwaway-secret" \
    NODE_ENV=production PORT="$PORT" node .next/standalone/server.js >/tmp/v61-server.log 2>&1 &
  SERVER_PID=$!
  trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
fi

HEALTH="000"
for T in $(seq 1 30); do
  HEALTH=$(curl -s -o /tmp/v61-health.json -w '%{http_code}' --max-time 8 "$BASE/api/health" || echo 000)
  [ "$HEALTH" = "200" ] && break
  sleep 1
done
[ "$HEALTH" = "200" ] || { echo "✗ health=$HEALTH"; tail -5 /tmp/v61-server.log 2>/dev/null; exit 1; }
echo "✓ health 200"

# Register + seed (idempotent: 409 on the second run is fine).
CODE=$(curl -s -c /tmp/v61.txt -o /tmp/v61-reg.json -w '%{http_code}' \
  -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"حمید\",\"password\":\"$PASS\"}")
echo "register=$CODE"
curl -s -b /tmp/v61.txt -o /dev/null -X POST "$BASE/api/demo/seed" || true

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

# Dark default (product default) — expand every group for the evidence shot.
agent-browser eval "localStorage.setItem('focusos.theme','DARK'); localStorage.setItem('focusos.nav-groups', JSON.stringify({core:true,execution:true,revenue:true,risk:true,review:true,account:true})); 'ok'" >/dev/null 2>&1
agent-browser reload >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1; sleep 2.5
CLS="$(agent-browser eval "document.documentElement.className" 2>/dev/null | tail -1)"
echo "html-class=$CLS"
agent-browser screenshot --full "$OUT/sidebar-61-desktop-dark.png" >/dev/null 2>&1 && echo "✓ desktop dark screenshot"

# Compact rail evidence.
agent-browser find role button click --name "جمع کردن نوار کناری" >/dev/null 2>&1
sleep 1
agent-browser screenshot --full "$OUT/sidebar-61-compact-rail.png" >/dev/null 2>&1 && echo "✓ compact rail screenshot"
agent-browser find role button click --name "باز کردن نوار کناری" >/dev/null 2>&1
sleep 1

# Mobile sheet evidence (open drawer at 390px).
agent-browser set viewport 390 844 >/dev/null 2>&1
sleep 1.5
agent-browser find role button click --name "باز کردن ناوبری" >/dev/null 2>&1
sleep 1.5
agent-browser screenshot "$OUT/sidebar-61-mobile-sheet.png" >/dev/null 2>&1 && echo "✓ mobile sheet screenshot"
agent-browser find role button click --name "بستن" >/dev/null 2>&1 || true

# Light theme pass.
agent-browser set viewport 1440 900 >/dev/null 2>&1
agent-browser eval "localStorage.setItem('focusos.theme','LIGHT'); 'ok'" >/dev/null 2>&1
agent-browser reload >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1; sleep 2
agent-browser screenshot --full "$OUT/sidebar-61-desktop-light.png" >/dev/null 2>&1 && echo "✓ desktop light screenshot"

agent-browser close >/dev/null 2>&1 || true
echo "DONE"
