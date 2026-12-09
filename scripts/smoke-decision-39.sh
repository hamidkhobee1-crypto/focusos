#!/usr/bin/env bash
# FocusOS — local e2e smoke for decision #39 (notifications + avatar + polish).
# Self-contained: creates a fresh user, exercises the new endpoints end to
# end, verifies honest failure modes, and prints PASS/FAIL per check.
set -uo pipefail
BASE="${BASE:-http://localhost:3000}"
JAR="$(mktemp)"
LOG="$(mktemp)"
PASS=0; FAIL=0
ok()   { echo "PASS: $1"; PASS=$((PASS+1)); }
bad()  { echo "FAIL: $1"; FAIL=$((FAIL+1)); }
check(){ if [ "$1" = "$2" ]; then ok "$3"; else bad "$3 (expected=$1 got=$2)"; fi; }

H_ORIGIN="Origin: ${BASE}"
H_JSON="Content-Type: application/json"

echo "=== M0 — health ==="
code=$(curl -s -o /tmp/m0.json -w '%{http_code}' "$BASE/api/health")
check 200 "$code" "health 200"

echo "=== M1 — register fresh user ==="
TS=$(date +%s)
EMAIL="smoke39-${TS}@focusos.local"
code=$(curl -s -o /tmp/m1.json -w '%{http_code}' -c "$JAR" -X POST "$BASE/api/auth/register" \
  -H "$H_ORIGIN" -H "$H_JSON" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"Smoke39!Pass\",\"name\":\"دود ۳۹\"}")
if [ "$code" = "200" ] || [ "$code" = "201" ]; then ok "register ($code)"; else bad "register got $code"; cat /tmp/m1.json; fi

echo "=== M2 — avatar: valid PNG accepted ==="
# 2x2 red PNG (server re-validates magic bytes; size irrelevant)
PNG_B64="iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP8z8DAwMDAxAAAAyAB9gEAAAAASUVORK5CYII="
code=$(curl -s -o /tmp/m2.json -w '%{http_code}' -b "$JAR" -X PUT "$BASE/api/auth/avatar" \
  -H "$H_ORIGIN" -H "$H_JSON" -d "{\"dataUrl\":\"data:image/png;base64,$PNG_B64\"}")
check 200 "$code" "avatar PUT 200"
grep -q '"avatar":"data:image/png' /tmp/m2.json && ok "avatar persisted in response" || bad "avatar not in response"

echo "=== M3 — me carries avatar ==="
curl -s -b "$JAR" "$BASE/api/auth/me" > /tmp/m3.json
grep -q '"avatar":"data:image/png' /tmp/m3.json && ok "me.avatar present" || bad "me.avatar missing"

echo "=== M4 — avatar: hostile payload refused ==="
TEXT_B64=$(printf 'hello world' | base64)
code=$(curl -s -o /tmp/m4.json -w '%{http_code}' -b "$JAR" -X PUT "$BASE/api/auth/avatar" \
  -H "$H_ORIGIN" -H "$H_JSON" -d "{\"dataUrl\":\"data:image/png;base64,$TEXT_B64\"}")
check 400 "$code" "text-as-png refused 400"

echo "=== M5 — ideas + merge → notification ==="
code=$(curl -s -o /tmp/m5a.json -w '%{http_code}' -b "$JAR" -X POST "$BASE/api/ideas" \
  -H "$H_ORIGIN" -H "$H_JSON" -d '{"title":"ایدهٔ اصلی دود","description":"توضیح اصلی"}')
check 200 "$code" "idea A created"
IDA=$(python3 -c "import json;print(json.load(open('/tmp/m5a.json'))['data']['idea']['id'])")
code=$(curl -s -o /tmp/m5b.json -w '%{http_code}' -b "$JAR" -X POST "$BASE/api/ideas" \
  -H "$H_ORIGIN" -H "$H_JSON" -d '{"title":"ایدهٔ ادغام‌شونده دود","description":"توضیح دوم"}')
check 200 "$code" "idea B created"
IDB=$(python3 -c "import json;print(json.load(open('/tmp/m5b.json'))['data']['idea']['id'])")
code=$(curl -s -o /tmp/m5c.json -w '%{http_code}' -b "$JAR" -X POST "$BASE/api/ideas/merge" \
  -H "$H_ORIGIN" -H "$H_JSON" -d "{\"primaryId\":\"$IDA\",\"absorbId\":\"$IDB\"}")
check 200 "$code" "merge 200"

echo "=== M6 — notifications list has unread ≥1 ==="
curl -s -b "$JAR" "$BASE/api/notifications" > /tmp/m6.json
UNREAD=$(python3 -c "import json;print(json.load(open('/tmp/m6.json'))['data']['unreadCount'])")
if [ "$UNREAD" -ge 1 ]; then ok "unreadCount=$UNREAD"; else bad "unreadCount=$UNREAD"; fi
grep -q '"IDEA_MERGED"' /tmp/m6.json && ok "IDEA_MERGED present" || bad "IDEA_MERGED missing"
NID=$(python3 -c "import json;print(json.load(open('/tmp/m6.json'))['data']['notifications'][0]['id'])")

echo "=== M7 — mark one read / read-all / delete ==="
code=$(curl -s -o /tmp/m7.json -w '%{http_code}' -b "$JAR" -X PATCH "$BASE/api/notifications/$NID" -H "$H_ORIGIN")
check 200 "$code" "PATCH read 200"
code=$(curl -s -o /tmp/m7b.json -w '%{http_code}' -b "$JAR" -X POST "$BASE/api/notifications/read-all" -H "$H_ORIGIN")
check 200 "$code" "read-all 200"
UNREAD2=$(python3 -c "import json;print(json.load(open('/tmp/m7b.json'))['data']['markedRead'])")
check 0 "$UNREAD2" "read-all reports 0 remaining unread... wait — markedRead should be 0 here (already read)"
# ^ after PATCH, read-all should mark 0 rows.
code=$(curl -s -o /tmp/m7c.json -w '%{http_code}' -b "$JAR" -X DELETE "$BASE/api/notifications/$NID" -H "$H_ORIGIN")
check 200 "$code" "DELETE 200"

echo "=== M8 — foreign notification id is 404 ==="
code=$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X PATCH "$BASE/api/notifications/does-not-exist" -H "$H_ORIGIN")
check 404 "$code" "unknown id 404"

echo "=== M9 — unauthenticated avatar access is 401 ==="
code=$(curl -s -o /dev/null -w '%{http_code}' -X PUT "$BASE/api/auth/avatar" -H "$H_ORIGIN" -H "$H_JSON" -d '{"dataUrl":"x"}')
check 401 "$code" "anon PUT avatar 401"

echo "=== M10 — remove avatar ==="
code=$(curl -s -o /tmp/m10.json -w '%{http_code}' -b "$JAR" -X DELETE "$BASE/api/auth/avatar" -H "$H_ORIGIN")
check 200 "$code" "avatar DELETE 200"
grep -q '"avatar":null' /tmp/m10.json && ok "avatar nulled" || bad "avatar not nulled"

echo ""
echo "RESULT: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" = "0" ] && echo "SMOKE_GREEN" || echo "SMOKE_RED"
