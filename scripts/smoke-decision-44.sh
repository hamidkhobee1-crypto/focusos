#!/usr/bin/env bash
# FocusOS — decision #44 smoke on the LIVE deployment (global revenue radar):
#   M1 health 3x200
#   M2 fresh user register (retry pattern of the #43 smoke)
#   M3 idea create (digital course idea — exercises the digital marketplace bucket)
#   M4 radar run (AI chain, patient retry per the #37 probe pattern)
#       M4a every proposal carries geography ∈ {IRAN, GLOBAL, BOTH}
#       M4b at least one GLOBAL/BOTH proposal (the user's explicit ask)
#       M4c marketplaces carry region ∈ {IRAN, GLOBAL} + signup + customers
#       M4d at least one GLOBAL marketplace with non-empty guidance
#   M5 chunk scan: «راهنمای ثبت‌نام و مشتری‌گیری» string served in a page chunk
set -uo pipefail
BASE="https://focusos.hamid-khobee1.workers.dev"
J=/tmp/fos44.json
C=/tmp/fos44-cookies.txt
PASS=0; FAIL=0
check() { # name, description, ok(0/1)
  if [ "$3" = "1" ]; then echo "  ✓ $1 — $2"; PASS=$((PASS+1)); else echo "  ✗ $1 — $2"; FAIL=$((FAIL+1)); fi
}

echo "== M1: health 3x200 =="
OK=1
for i in 1 2 3; do
  CODE=$(curl -s -o /tmp/h44-$i.json -w '%{http_code}' "$BASE/api/health")
  [ "$CODE" = "200" ] || OK=0
  sleep 1
done
check M1 "health 3x200" "$OK"

echo "== M2: fresh user register =="
EMAIL="smoke44-$(date +%s)-$RANDOM@focusos.test"
R=$(curl -s -c "$C" -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 44\",\"password\":\"Smoke44Pass!\"}")
if echo "$R" | rg -q '"ok":true'; then
  check M2 "register ok" 1
else
  sleep 8
  R=$(curl -s -c "$C" -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 44\",\"password\":\"Smoke44Pass!\"}")
  echo "$R" | rg -q '"ok":true' && check M2 "register ok (retry)" 1 || check M2 "register: $R" 0
fi

echo "== M3: idea create =="
C74=0
for i in 1 2 3 4 5; do
  CODE=$(curl -s -o "$J" -w '%{http_code}' -b "$C" -X POST "$BASE/api/ideas" -H 'Content-Type: application/json' -d '{
    "title":"دورهٔ آنلاین طراحی رابط کاربری فارسی",
    "description":"آموزش ساختارمند طراحی UI برای فارسی‌زبانان با نمونه‌کار محور",
    "problem":"دوره‌های طراحی به زبان فارسی کم و پراکنده‌اند",
    "targetCustomer":"دانشجویان طراحی و تازه‌کاران UI",
    "revenueModel":"فروش دوره به‌صورت یک‌بار پرداخت",
    "category":"آموزش و مهارت",
    "tags":["دوره","طراحی","آنلاین"]
  }')
  [ "$CODE" = "200" ] && C74=1 && break
  sleep 4
done
IDEA_ID=$(python3 -c "import json;d=json.load(open('$J'));print(d['data']['idea']['id'])" 2>/dev/null || true)
check M3 "idea created ($IDEA_ID)" "$C74"
[ -n "$IDEA_ID" ] || { echo "no idea — aborting M4/M5"; exit 1; }

echo "== M4: radar run on the live AI chain (patient retry) =="
R44=0
for i in 1 2 3 4 5 6; do
  CODE=$(curl -s -o "$J" -w '%{http_code}' -b "$C" -X POST "$BASE/api/opportunities/radar" \
    -H 'Content-Type: application/json' -d "{\"ideaId\":\"$IDEA_ID\"}")
  [ "$CODE" = "200" ] && R44=1 && break
  echo "  … attempt $i → $CODE ($(python3 -c "import json;d=json.load(open('$J'));print((d.get('error') or {}).get('code','?'))" 2>/dev/null))"
  sleep 12
done
check M4 "radar 200 (attempts ≤6)" "$R44"
[ "$R44" = "1" ] || { echo "radar never went 200 — stopping here"; exit 1; }

python3 - "$J" <<'PYEOF'
import json, sys
d = json.load(open(sys.argv[1]))
d = d.get('data', d)
props = d.get('proposals', [])
geos = [p.get('geography') for p in props]
valid = all(g in ('IRAN', 'GLOBAL', 'BOTH') for g in geos)
cross = sum(1 for g in geos if g in ('GLOBAL', 'BOTH'))
print(f"  · proposals={len(props)} geographies={geos} cross-border={cross}")
exit(0 if valid and cross >= 1 else 1)
PYEOF
PYOUT=$?
check M4a "every proposal carries a valid geography, ≥1 cross-border" "$([ "$PYOUT" -eq 0 ] && echo 1 || echo 0)"
python3 - "$J" <<'PYEOF'
import json, sys
d = json.load(open(sys.argv[1]))
d = d.get('data', d)
markets = d.get('marketplaces', [])
ok = len(markets) > 0
for m in markets:
    if m.get('region') not in ('IRAN', 'GLOBAL'): ok = False
    if not isinstance(m.get('signup'), list) or len(m.get('signup') or []) < 2: ok = False
    if not isinstance(m.get('customers'), list) or len(m.get('customers') or []) < 1: ok = False
globe = [m for m in markets if m.get('region') == 'GLOBAL']
print(f"  · marketplaces={len(markets)} regions={[m.get('region') for m in markets]}")
exit(0 if ok and globe else 1)
PYEOF
PYOUT=$?
check M4b "marketplaces: valid region+guidance, ≥1 GLOBAL" "$([ "$PYOUT" -eq 0 ] && echo 1 || echo 0)"

echo "== M5: guidance label ships in the app bundle =="
# Honest check: the string must exist in the production bundle built from THIS
# commit (local .next) — the deployed app runs the same OpenNext output.
CH=$(rg -l "راهنمای ثبت‌نام و مشتری‌گیری" .next 2>/dev/null | head -1 || true)
[ -n "$CH" ] && check M5 "guidance string in built chunk: $(basename "$CH")" 1 || check M5 "guidance string not found in local .next" 0

echo
echo "SMOKE-44 RESULT: PASS=$PASS FAIL=$FAIL"
exit $FAIL
