#!/usr/bin/env bash
# FocusOS — decision #46 smoke on the LIVE deployment (readable radar history
# + geography preserved on save):
#   M1  health 3x200
#   M2  fresh user register (retry pattern)
#   M3  idea create
#   M4  radar run on the live AI chain (patient retry) → proposals valid
#   M5  GET /api/opportunities/radar (history contract the #46 UI renders):
#       M5a ≥1 record; newest record = summary + ideaTitle + proposals array
#       M5b every proposal carries title/revenueModel/horizon/geography and
#           geography ∈ {IRAN, GLOBAL, BOTH} (the #44 mandate survives history)
#       M5c cross-border proposals ≥1 (same honest mix as the fresh run)
#   M6  bundle/live guards: new history strings in local .next (deploy pins
#       the SHA) + live app-shell chunks still free of «پیکربندی نشده»
set -uo pipefail
BASE="https://focusos.hamid-khobee1.workers.dev"
J=/tmp/fos46.json
H=/tmp/fos46-history.json
C=/tmp/fos46-cookies.txt
PASS=0; FAIL=0
check() { # name, description, ok(0/1)
  if [ "$3" = "1" ]; then echo "  ✓ $1 — $2"; PASS=$((PASS+1)); else echo "  ✗ $1 — $2"; FAIL=$((FAIL+1)); fi
}

echo "== M1: health 3x200 =="
OK=1
for i in 1 2 3; do
  CODE=$(curl -s -o /tmp/h46-$i.json -w '%{http_code}' "$BASE/api/health")
  [ "$CODE" = "200" ] || OK=0
  sleep 1
done
check M1 "health 3x200" "$OK"

echo "== M2: fresh user register =="
EMAIL="smoke46-$(date +%s)-$RANDOM@focusos.test"
R=$(curl -s -c "$C" -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 46\",\"password\":\"Smoke46Pass!\"}")
if echo "$R" | rg -q '"ok":true'; then
  check M2 "register ok" 1
else
  sleep 8
  R=$(curl -s -c "$C" -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 46\",\"password\":\"Smoke46Pass!\"}")
  echo "$R" | rg -q '"ok":true' && check M2 "register ok (retry)" 1 || check M2 "register: $R" 0
fi

echo "== M3: idea create =="
C46=0
for i in 1 2 3 4 5; do
  CODE=$(curl -s -o "$J" -w '%{http_code}' -b "$C" -X POST "$BASE/api/ideas" -H 'Content-Type: application/json' -d '{
    "title":"پلتفرم اشتراک اسباب‌بازی کودک",
    "description":"اشتراک ماهانه اسباب‌بازی آموزشی با ارسال و بازگشت دوره‌ای",
    "problem":"خرید مداوم اسباب‌بازی گران و هدررفت فضای خانه است",
    "targetCustomer":"خانواده‌های دارای کودک ۲ تا ۷ سال",
    "revenueModel":"اشتراک ماهانه با پلن سه‌سطحی",
    "category":"خانواده و کودک",
    "tags":["اشتراک","کودک","اجاره"]
  }')
  [ "$CODE" = "200" ] && C46=1 && break
  sleep 4
done
IDEA_ID=$(python3 -c "import json;d=json.load(open('$J'));print(d['data']['idea']['id'])" 2>/dev/null || true)
check M3 "idea created ($IDEA_ID)" "$C46"
[ -n "$IDEA_ID" ] || { echo "no idea — aborting M4/M5"; exit 1; }

echo "== M4: radar run on the live AI chain (patient retry) =="
R46=0
for i in 1 2 3 4 5 6; do
  CODE=$(curl -s -o "$J" -w '%{http_code}' -b "$C" -X POST "$BASE/api/opportunities/radar" \
    -H 'Content-Type: application/json' -d "{\"ideaId\":\"$IDEA_ID\"}")
  [ "$CODE" = "200" ] && R46=1 && break
  echo "  … attempt $i → $CODE ($(python3 -c "import json;d=json.load(open('$J'));print((d.get('error') or {}).get('code','?'))" 2>/dev/null))"
  sleep 12
done
check M4 "radar 200 (attempts ≤6)" "$R46"
[ "$R46" = "1" ] || { echo "radar never went 200 — stopping here"; exit 1; }

echo "== M5: history contract (GET /api/opportunities/radar) =="
CODE=$(curl -s -o "$H" -w '%{http_code}' -b "$C" "$BASE/api/opportunities/radar")
[ "$CODE" = "200" ] && check M5a "history endpoint 200" 1 || check M5a "history endpoint: $CODE" 0

python3 - "$H" <<'PYEOF'
import json, sys
d = json.load(open(sys.argv[1]))
d = d.get('data', d)
hist = d.get('history', [])
print(f"  · history records={len(hist)}")
ok = len(hist) >= 1
newest = hist[0] if ok else {}
for k in ('summary', 'ideaTitle', 'createdAt'):
    if not isinstance(newest.get(k), str) or not newest.get(k):
        ok = False
props = newest.get('proposals')
if not isinstance(props, list) or len(props) == 0:
    ok = False
print(f"  · newest: ideaTitle={str(newest.get('ideaTitle'))[:40]!r} proposals={len(props) if isinstance(props, list) else 'NOT-ARRAY'}")
exit(0 if ok else 1)
PYEOF
PYOUT=$?
check M5b "newest record: summary+ideaTitle+parsed proposals array" "$([ "$PYOUT" -eq 0 ] && echo 1 || echo 0)"

python3 - "$H" <<'PYEOF'
import json, sys
d = json.load(open(sys.argv[1]))
d = d.get('data', d)
newest = d.get('history', [{}])[0]
props = newest.get('proposals', [])
ok = isinstance(props, list) and len(props) >= 1
geos = []
for p in (props or []):
    for k in ('title', 'revenueModel', 'horizon', 'geography'):
        if not isinstance(p.get(k), str) or not p.get(k):
            ok = False
    if p.get('geography') not in ('IRAN', 'GLOBAL', 'BOTH'):
        ok = False
    geos.append(p.get('geography'))
cross = sum(1 for g in geos if g in ('GLOBAL', 'BOTH'))
print(f"  · proposals={len(props)} geographies={geos} cross-border={cross}")
exit(0 if ok and cross >= 1 else 1)
PYEOF
PYOUT=$?
check M5c "every proposal render-ready (title/revenueModel/horizon/geography), ≥1 cross-border" "$([ "$PYOUT" -eq 0 ] && echo 1 || echo 0)"

echo "== M6: bundle + live guards =="
CH=$(rg -l "فرضیهٔ این تحلیل" .next 2>/dev/null | head -1 || true)
[ -n "$CH" ] && check M6a "history string in built chunk: $(basename "$CH")" 1 || check M6a "history string not found in local .next" 0
HTML=$(curl -s "$BASE/" 2>/dev/null)
FOUND=0
for CHX in $(echo "$HTML" | rg -o '/_next/static/chunks/[a-zA-Z0-9._-]+\.js' | sort -u | head -12); do
  BODY=$(curl -s "$BASE$CHX" | head -c 400000)
  echo "$BODY" | rg -q "پیکربندی نشده" && FOUND=$((FOUND+1)) && echo "    · leaked in $CHX"
done
check M6b "removed #45 sentence still absent from live chunks ($FOUND leaked)" "$([ "$FOUND" = "0" ] && echo 1 || echo 0)"

echo
echo "SMOKE-46 RESULT: PASS=$PASS FAIL=$FAIL"
exit $FAIL
