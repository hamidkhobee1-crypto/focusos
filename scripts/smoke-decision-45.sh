#!/usr/bin/env bash
# FocusOS — decision #45 smoke on the LIVE deployment:
#   M1 health 3x200
#   M2 fresh user register (retry pattern)
#   M3 GET /api/opportunities → search.configured=false (honest state intact)
#   M4 POST /api/opportunities/search → status unconfigured, message contains
#      NO secret names (SEARCH_API / Secret) — clean user-facing copy only
#   M5 live chunk scan: the removed sentence «پیکربندی نشده» must not appear
#      in any JS chunk referenced by the app shell
set -uo pipefail
BASE="https://focusos.hamid-khobee1.workers.dev"
C=/tmp/fos45-cookies.txt
PASS=0; FAIL=0
check() { if [ "$3" = "1" ]; then echo "  ✓ $1 — $2"; PASS=$((PASS+1)); else echo "  ✗ $1 — $2"; FAIL=$((FAIL+1)); fi; }

echo "== M1: health 3x200 =="
OK=1
for i in 1 2 3; do
  CODE=$(curl -s -o /tmp/h45-$i.json -w '%{http_code}' "$BASE/api/health")
  [ "$CODE" = "200" ] || OK=0
  sleep 1
done
check M1 "health 3x200" "$OK"

echo "== M2: fresh user register =="
EMAIL="smoke45-$(date +%s)-$RANDOM@focusos.test"
R=$(curl -s -c "$C" -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 45\",\"password\":\"Smoke45Pass!\"}")
echo "$R" | rg -q '"ok":true' && check M2 "register ok" 1 || check M2 "register: $R" 0

echo "== M3: honest search.configured=false from live API =="
CODE=$(curl -s -o /tmp/fos45-opp.json -w '%{http_code}' -b "$C" "$BASE/api/opportunities")
CFG=$(python3 -c "import json;d=json.load(open('/tmp/fos45-opp.json'));print(d['data'].get('search',{}).get('configured'))" 2>/dev/null || echo "?")
check M3 "GET /api/opportunities 200 + configured=$CFG" "$([ "$CODE" = "200" ] && [ "$CFG" = "False" ] && echo 1 || echo 0)"

echo "== M4: search API copy carries no secret names =="
CODE=$(curl -s -o /tmp/fos45-search.json -w '%{http_code}' -b "$C" "$BASE/api/opportunities/search?q=$(python3 -c "import urllib.parse;print(urllib.parse.quote('ابزار فروش'))")")
python3 - <<'PYEOF'
import json
d = json.load(open('/tmp/fos45-search.json'))
d = d.get('data', d)
print(f"  · status={d.get('status')} message={str(d.get('message'))[:80]}…")
msg = str(d.get('message', ''))
ok = d.get('status') == 'unconfigured' and 'SEARCH_API' not in msg and 'Secret' not in msg and 'پیکربندی نشده' not in msg
exit(0 if ok else 1)
PYEOF
PYOUT=$?
check M4 "unconfigured + clean copy (no SEARCH_API/Secret/پیکربندی نشده)" "$([ "$PYOUT" -eq 0 ] && echo 1 || echo 0)"

echo "== M5: live chunks carry no removed sentence =="
HTML=$(curl -s "$BASE/en" 2>/dev/null || curl -s "$BASE/")
FOUND=0
for CH in $(echo "$HTML" | rg -o '/_next/static/chunks/[a-zA-Z0-9._-]+\.js' | sort -u | head -12); do
  BODY=$(curl -s "$BASE$CH" | head -c 400000)
  echo "$BODY" | rg -q "پیکربندی نشده" && FOUND=$((FOUND+1)) && echo "    · leaked in $CH"
done
check M5 "removed sentence absent from ${FOUND:=0} leaked chunks across app-shell chunks" "$([ "$FOUND" = "0" ] && echo 1 || echo 0)"

echo
echo "SMOKE-45 RESULT: PASS=$PASS FAIL=$FAIL"
exit $FAIL
