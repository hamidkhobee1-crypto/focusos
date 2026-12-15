#!/usr/bin/env bash
# scripts/shoot-responsive.sh — wave #75 visual capture: key pages at phone
# width (375×812) including an opened dialog, for the template contact sheet.
set -euo pipefail
S=focusos-shots
BASE="${1:-http://localhost:3000}"
COOKIE="${2:-}"
OUT="${3:-/tmp/shots}"
mkdir -p "$OUT"

ab() { agent-browser "$@" --session "$S"; }

ab close >/dev/null 2>&1 || true
ab set viewport 375 812
ab open "$BASE/login"
ab wait --load networkidle
if [ -n "$COOKIE" ]; then
  NAME="${COOKIE%%=*}"; VAL="${COOKIE#*=}"
  ab cookies set "$NAME" "$VAL"
fi

shoot() { # shoot <route> <name> [waitms]
  ab open "$BASE$1"
  ab wait --load networkidle
  ab wait "${3:-600}"
  ab screenshot --full "$OUT/$2.png"
  echo "shot: $2"
}

shoot /dashboard 01-dashboard
shoot /ideas 02-ideas
shoot /tasks 03-tasks
shoot /planner 04-planner
shoot /finance 05-finance
shoot /reports 06-reports
shoot /focus 07-focus
shoot /settings 08-settings
shoot /weekly-review 09-weekly
shoot /help 10-help

# Open the first idea's detail dialog (wave #17 dialog) at phone width.
ab open "$BASE/ideas"
ab wait --load networkidle
ab wait 600
ab snapshot -i -c 2>/dev/null | head -60 || true

ab close >/dev/null 2>&1 || true
echo "done → $OUT"
