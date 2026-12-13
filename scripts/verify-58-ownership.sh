#!/usr/bin/env bash
# Wave #58 — targeted single-check verification: ownership 404 on
# POST /api/opportunities/radar/research (another user's idea never
# researches). Retries across the documented Turso degradation windows —
# a 503 DB_TIMEOUT is the contractual honest degradation, not a product
# failure; the check must land 404 in at least one healthy window.
set -uo pipefail
BASE="${BASE_URL:-https://focusos.hamid-khobee1.workers.dev}"
PASS_W="Smoke58Pass!2026"

EMAIL_A="v58a-$(date +%s)@focusos.local"
curl -s -o /dev/null -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL_A\",\"name\":\"V58 A\",\"password\":\"$PASS_W\"}"
curl -s -c /tmp/v58-a.txt -o /dev/null -X POST "$BASE/api/auth/login" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL_A\",\"password\":\"$PASS_W\"}"
IC=$(curl -s -b /tmp/v58-a.txt -X POST "$BASE/api/ideas" -H 'content-type: application/json' \
  -d '{"title":"ایدهٔ مالکیت‌سنج ۵۸","description":"تست مالکیت","category":"SaaS","tags":["test"],"intakeSource":"MANUAL"}' \
  | python3 -c "import json,sys;print(json.load(sys.stdin)['data']['idea']['id'])" 2>/dev/null)
echo "idea A: ${IC:-FAILED}"
[ -n "$IC" ] || exit 1

for i in 1 2 3 4 5; do
  sleep 45
  EMAIL_B="v58b-$(date +%s)-$i@focusos.local"
  curl -s -o /dev/null -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
    -d "{\"email\":\"$EMAIL_B\",\"name\":\"V58 B$i\",\"password\":\"$PASS_W\"}"
  curl -s -c /tmp/v58-b.txt -o /dev/null -X POST "$BASE/api/auth/login" -H 'content-type: application/json' \
    -d "{\"email\":\"$EMAIL_B\",\"password\":\"$PASS_W\"}"
  CODE=$(curl -s -b /tmp/v58-b.txt -o /tmp/v58-own.json -w '%{http_code}' -X POST "$BASE/api/opportunities/radar/research" \
    -H 'content-type: application/json' -d "{\"ideaId\":\"$IC\"}")
  BODY=$(head -c 160 /tmp/v58-own.json)
  echo "attempt $i: HTTP $CODE $BODY"
  if [ "$CODE" = "404" ]; then echo "OWNERSHIP-58: GREEN (404 in a healthy window)"; exit 0; fi
done
echo "OWNERSHIP-58: NOT PROVEN — all attempts hit degradation windows"
exit 1
