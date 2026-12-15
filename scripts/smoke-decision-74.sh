#!/usr/bin/env bash
# Wave #74 live smoke — real phone delivery, end to end, on PRODUCTION.
#
# The probe registers a real session, subscribes a REAL structurally-valid
# push subscription whose endpoint is on the reserved .invalid TLD, triggers
# the REAL send pipeline (RFC 8292 VAPID JWT + RFC 8291 encryption + RFC 8030
# POST executed on the Worker), and demands the HONEST outcome:
#   sent:0 failed:1 — the sender ran, the unreachable endpoint failed truthfully,
#   and the failure is recorded in the device's lastError (never a fake success).
# Then it unsubscribes and verifies cleanup. Every step must hold, or the
# script exits non-zero.
#
# Usage: BASE=... ./smoke-decision-74.sh
set -euo pipefail
BASE="${BASE:-https://focusos.hamid-khobee1.workers.dev}"
TS=$(date +%s)
EMAIL="push-probe-${TS}@focusos.local"
PASS=0; FAIL=0

ok()   { PASS=$((PASS+1)); echo "  PASS  $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL  $1"; }
check() { if [ "$2" = "$3" ]; then ok "$1 ($2)"; else bad "$1 — expected [$3] got [$2]"; fi }

echo "=== wave-74 live smoke on $BASE ==="

# 0. health — bounded honest polling (same as the final check)
H_OK=0
for i in 1 2 3 4 5; do
  H=$(curl -sS --max-time 20 "$BASE/api/health" || true)
  if [[ "$H" == *'"db":"ok"'* ]]; then H_OK=1; break; fi
  echo "  ...health retry $i (documented transient Turso window)"; sleep 5
done
[ "$H_OK" = "1" ] && ok "health db:ok" || bad "health: $H"

# 1. service worker shipped
SW_CODE=$(curl -sS --max-time 20 -o /tmp/sw74.js -w '%{http_code}' "$BASE/sw.js")
check "sw.js served" "$SW_CODE" "200"
rg -q 'addEventListener\("push"' /tmp/sw74.js && ok "sw.js push handler" || bad "sw.js missing push handler"
rg -q 'notificationclick' /tmp/sw74.js && ok "sw.js click handler" || bad "sw.js missing click handler"

# 2. push status unauthenticated → honest 401
C1=$(curl -sS --max-time 20 -o /tmp/p74.json -w '%{http_code}' "$BASE/api/push")
check "GET /api/push unauthenticated" "$C1" "401"

# 3. real session (write path, honest retries for documented Turso windows)
COOKIE_JAR=$(mktemp)
REG=""
for i in 1 2 3 4 5; do
  REG=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -X POST "$BASE/api/auth/register" -H "Content-Type: application/json" \
    -d "{\"email\":\"$EMAIL\",\"name\":\"Push Probe\",\"password\":\"Probe-Pass-74!x\"}" || true)
  [[ "$REG" == *'"ok":true'* ]] && break
  echo "  ...register retry $i (documented transient windows)"; sleep 3
done
[[ "$REG" == *'"ok":true'* ]] && ok "probe session registered" || bad "register: $REG"
grep -q "fos_session" "$COOKIE_JAR" && ok "session cookie captured from register" || { bad "no session cookie"; exit 1; }

AUTH=$(python3 - "$COOKIE_JAR" << 'PYEOF'
import sys
for line in open(sys.argv[1]):
    parts = line.strip().split("\t")
    if len(parts) >= 7 and parts[5] == "fos_session":
        print(f"Cookie: fos_session={parts[6]}")
        break
PYEOF
)
[[ -n "$AUTH" ]] || { bad "cookie parse failed"; exit 1; }

# 4. push config in-session (DB-resolved VAPID public key) — honest polling
CFG_OK=0
for i in 1 2 3 4; do
  CFG=$(curl -sS --max-time 20 -H "$AUTH" "$BASE/api/push" || true)
  if python3 - "$CFG" << 'PYEOF' 2>/dev/null
import json, sys, base64
d = json.loads(sys.argv[1])
data = d.get("data", d)
assert data.get("configured") is True, "not configured"
pk = data["publicKey"]
raw = base64.urlsafe_b64decode(pk + "=" * (-len(pk) % 4))
assert len(raw) == 65 and raw[0] == 4, "not a 65-byte P-256 point"
PYEOF
  then CFG_OK=1; break; fi
  echo "  ...config retry $i (documented transient windows)"; sleep 8
done
[ "$CFG_OK" = "1" ] && ok "push config: configured=true + 65-byte public key" || bad "push config invalid (last: $CFG)"
if [ "$CFG_OK" != "1" ]; then exit 1; fi

# 5. subscribe a probe device (endpoint on .invalid — structurally valid,
# unreachable) — bounded honest polling through the documented Turso windows
EP="https://push.invalid/probe-${TS}"
SUB_CODE="0"
for i in 1 2 3 4 5 6; do
  SUB_CODE=$(curl -sS --max-time 25 -o /tmp/sub74.json -w '%{http_code}' -X POST "$BASE/api/push/subscribe" \
    -H "$AUTH" -H "Content-Type: application/json" \
    -d "{\"endpoint\":\"$EP\",\"keys\":{\"p256dh\":\"BB8UAUa_sbJR-E9N2-DUzc_Xev2YSpUg41eUAh-DErue7JlaCLH6dwTfPcwLUKlmUmP7dxH5X5-KRJxQluR8iSs\",\"auth\":\"Zm9jdXNvcy12ZWN0b3ItYXV0aA\"},\"deviceLabel\":\"پروب موج ۷۴\"}" || echo "0")
  [ "$SUB_CODE" = "200" ] && break
  echo "  ...subscribe retry $i (documented transient windows)"; sleep 10
done
check "subscribe probe device" "$SUB_CODE" "200"

# 6. REAL test send → honest {sent:0, failed:1} — bounded honest polling
SEND_OK=0
for i in 1 2 3 4 5 6; do
  SEND=$(curl -sS --max-time 30 -X POST -H "$AUTH" "$BASE/api/push/send" || true)
  if python3 - "$SEND" << 'PYEOF' 2>/dev/null
import json, sys
d = json.loads(sys.argv[1])
data = d.get("data", d)
assert data["sent"] == 0 and data["failed"] >= 1 and data["pruned"] == 0, data
PYEOF
  then SEND_OK=1; break; fi
  echo "  ...send retry $i (documented transient windows)"; sleep 10
done
[ "$SEND_OK" = "1" ] && ok "real send ran, honest failure recorded (sent:0 failed:1)" || bad "send summary not honest: $SEND"

# 7. the failure is recorded in the device's lastError (honest bookkeeping —
# with bounded honest polling for the documented Turso windows)
STAT_OK=0
for i in 1 2 3 4 5; do
  STAT=$(curl -sS --max-time 20 -H "$AUTH" "$BASE/api/push" || true)
  if python3 - "$STAT" << 'PYEOF' 2>/dev/null
import json, sys
d = json.loads(sys.argv[1])
data = d.get("data", d)
subs = [x for x in data.get("subscriptions", []) if x["endpointHost"] == "push.invalid"]
assert subs and subs[0]["lastError"], "no honest lastError"
PYEOF
  then STAT_OK=1; break; fi
  echo "  ...status retry $i (documented transient windows)"; sleep 8
done
[ "$STAT_OK" = "1" ] && ok "per-device lastError recorded honestly" || bad "lastError missing"

# 8. unsubscribe + verify cleanup (bounded honest polling for Turso windows)
UN_OK=0
for i in 1 2 3 4 5 6; do
  UNSUB=$(curl -sS --max-time 20 -X POST -H "$AUTH" -H "Content-Type: application/json" \
    -d "{\"endpoint\":\"$EP\"}" "$BASE/api/push/unsubscribe" || true)
  if [[ "$UNSUB" == *'"deleted":true'* ]]; then UN_OK=1; break; fi
  echo "  ...unsubscribe retry $i (documented transient windows)"; sleep 10
done
[ "$UN_OK" = "1" ] && ok "unsubscribe deleted:true" || bad "unsubscribe: $UNSUB"

# 9. final health — bounded honest polling until the real truth arrives
# (same pattern as waves #53/#57/#59: poll, never weaken the criterion)
H_OK=0
for i in 1 2 3 4 5; do
  H2=$(curl -sS --max-time 20 "$BASE/api/health" || true)
  if [[ "$H2" == *'"db":"ok"'* ]]; then H_OK=1; break; fi
  echo "  ...health retry $i (documented transient Turso window)"; sleep 5
done
[ "$H_OK" = "1" ] && ok "final health db:ok" || bad "final health: $H2"

echo
echo "=== RESULT: pass=$PASS fail=$FAIL ==="
[ "$FAIL" -eq 0 ] && echo "ALL GREEN — the real push pipeline ran end-to-end on production and stayed honest." || exit 1
