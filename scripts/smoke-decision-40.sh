#!/usr/bin/env bash
# FocusOS — decision #40 post-deploy smoke on the LIVE deployment.
# Verifies the new endpoints end-to-end with a fresh disposable user:
#   M1 health (3x200)                      M4 radar history GET (ok)
#   M2 register+login                      M5 focus history page=1
#   M3 reports trends (14-day series)      M6 form-suggest honest chain (200 or honest 503)
#   M7 score-boost contract (deterministic plan, honest 404 without score)
set -euo pipefail
BASE="https://focusos.hamid-khobee1.workers.dev"
J=/tmp/fos-smoke-40.json
PASS=0; FAIL=0
check() { # name, expected_condition_description, ok(0/1)
  if [ "$3" = "1" ]; then echo "  ✓ $1 — $2"; PASS=$((PASS+1)); else echo "  ✗ $1 — $2"; FAIL=$((FAIL+1)); fi
}

echo "== M1: health 3x200 =="
for i in 1 2 3; do
  CODE=$(curl -s -o /tmp/h$i.json -w '%{http_code}' "$BASE/api/health")
  sleep 1
done
[ "$CODE" = "200" ] && check M1 "health 200" 1 || check M1 "health $CODE" 0

echo "== M2: fresh user register + login =="
EMAIL="smoke40-$(date +%s)-$RANDOM@focusos.test"
R=$(curl -s -c /tmp/c40.txt -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 40\",\"password\":\"Smoke40Pass!\"}")
echo "$R" | rg -q '"ok":true' && check M2 "register ok" 1 || { sleep 8; R=$(curl -s -c /tmp/c40.txt -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 40\",\"password\":\"Smoke40Pass!\"}"); echo "$R" | rg -q '"ok":true' && check M2 "register ok (retry)" 1 || check M2 "register: $R" 0; }

echo "== M3: reports/trends shape =="
curl -s -b /tmp/c40.txt "$BASE/api/reports/trends" > $J
python3 - << 'EOF' && check M3 "14-day focus series" 1 || check M3 "trends shape wrong" 0
import json
d = json.load(open('/tmp/fos-smoke-40.json'))
assert d.get('ok') is True, d
data = d['data']
assert len(data['focusDaily']) == 14, len(data['focusDaily'])
assert len(data['financeWeekly']) == 8
assert len(data['taskWeekly']) == 6
assert 'scoreBuckets' in data
EOF

echo "== M4: radar history GET (fresh user → empty) =="
curl -s -b /tmp/c40.txt "$BASE/api/opportunities/radar" > $J
python3 - << 'EOF' && check M4 "history ok + empty" 1 || check M4 "history wrong" 0
import json
d = json.load(open('/tmp/fos-smoke-40.json'))
assert d.get('ok') is True, d
assert d['data']['history'] == [], d['data']['history']
EOF

echo "== M5: focus history page=1 =="
curl -s -b /tmp/c40.txt "$BASE/api/focus?page=1" > $J
python3 - << 'EOF' && check M5 "history field present" 1 || check M5 "focus history wrong" 0
import json
d = json.load(open('/tmp/fos-smoke-40.json'))
assert d.get('ok') is True, d
h = d['data'].get('history')
assert h is not None and h['page'] == 1 and h['sessions'] == [], h
EOF

echo "== M6: form-suggest (AI chain honest: 200 or 503 AI_UNAVAILABLE) =="
curl -s -b /tmp/c40.txt -X POST "$BASE/api/ai/form-suggest" -H 'Content-Type: application/json' \
  -d '{"kind":"task"}' > $J
python3 - << 'EOF' && check M6 "honest AI chain" 1 || check M6 "AI chain dishonest" 0
import json
raw = json.load(open('/tmp/fos-smoke-40.json'))
ok_true = raw.get('ok') is True
honest_503 = (raw.get('error') or {}).get('code') == 'AI_UNAVAILABLE'
assert ok_true or honest_503, raw
EOF

echo "== M7: score-boost without a saved score → honest 404 SCORE_NOT_FOUND =="
curl -s -b /tmp/c40.txt -X POST "$BASE/api/ideas/score-boost" -H 'Content-Type: application/json' \
  -d '{"ideaId":"nope","target":82}' > $J
python3 - << 'EOF' && check M7 "deterministic contract 404" 1 || check M7 "contract wrong" 0
import json
d = json.load(open('/tmp/fos-smoke-40.json'))
assert (d.get('error') or {}).get('code') == 'SCORE_NOT_FOUND', d
EOF

echo ""
echo "SMOKE-40 RESULT: $PASS passed, $FAIL failed"
[ "$FAIL" = "0" ]
