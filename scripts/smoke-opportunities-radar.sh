#!/usr/bin/env bash
# Local end-to-end smoke for decision #37 — the professional AI radar.
# Runs the REAL app against a local OpenAI-compatible mock (scripts/mock-ai-provider.mjs):
#   auth wall → idea → radar analysis → honest proposal flow → prefill-save → verify provenance.
# The mock is sandbox-only; production uses the real Workers AI binding.
set -uo pipefail

BASE="http://127.0.0.1:3000"
J1=/tmp/radar-u1.txt
J2=/tmp/radar-u2.txt
PASS=0; FAIL=0

ok()   { PASS=$((PASS+1)); echo "  ✓ $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  ✗ $1"; }

code() { curl -s -o /tmp/radar-body.json -w "%{http_code}" "$@"; }

echo "== M1: auth wall — radar without a session must be 401 =="
C=$(code -X POST "$BASE/api/opportunities/radar" -H 'content-type: application/json' -d '{"ideaId":"x"}')
[ "$C" = "401" ] && ok "unauthenticated radar → 401" || bad "expected 401, got $C"

echo "== M2: register two users (retry on substrate flaps) =="
reg() {
  local jar=$1 mail=$2 pass=$3 name=$4
  for i in 1 2 3; do
    C=$(code -c "$jar" -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
      -d "{\"email\":\"$mail\",\"password\":\"$pass\",\"name\":\"$name\"}")
    [ "$C" = "200" ] && return 0
    sleep 1
  done
  return 1
}
reg "$J1" "radar-u1-$(date +%s)@test.local" "Passw0rd!test" "کاربر رادار یک" && ok "user1 registered" || bad "user1 registration failed"
reg "$J2" "radar-u2-$(date +%s)@test.local" "Passw0rd!test" "کاربر رادار دو" && ok "user2 registered" || bad "user2 registration failed"

echo "== M3: user1 creates the idea the radar will analyze =="
C=$(code -b "$J1" -X POST "$BASE/api/ideas" -H 'content-type: application/json' -d '{
  "title":"پلتفرم اعتبارسنجی ایده‌های استارتاپی",
  "description":"ابزار فارسی‌زبان برای سنجش سریع ایده‌ها",
  "problem":"اعتبارسنجی ایده سخت و پرهزینه است",
  "targetCustomer":"بنیان‌گذاران فاز اول",
  "revenueModel":"",
  "category":"SaaS",
  "tags":["ai","validation"]
}')
IDEA_ID=$(python3 -c "import json;d=json.load(open('/tmp/radar-body.json'));print(d['data']['idea']['id'])" 2>/dev/null)
[ "$C" = "200" ] && [ -n "$IDEA_ID" ] && ok "idea created: $IDEA_ID" || { bad "idea create failed ($C)"; cat /tmp/radar-body.json; exit 1; }

echo "== M4: ownership wall — user2 must NOT analyze user1's idea =="
C=$(code -b "$J2" -X POST "$BASE/api/opportunities/radar" -H 'content-type: application/json' -d "{\"ideaId\":\"$IDEA_ID\"}")
[ "$C" = "404" ] && ok "foreign idea → 404 IDEA_NOT_FOUND" || bad "expected 404, got $C"

echo "== M5: the radar itself — full AI chain on the user's own idea =="
C=$(code -b "$J1" -X POST "$BASE/api/opportunities/radar" -H 'content-type: application/json' -d "{\"ideaId\":\"$IDEA_ID\"}")
[ "$C" = "200" ] && ok "radar 200" || { bad "radar failed ($C)"; cat /tmp/radar-body.json; exit 1; }
python3 - <<'EOF'
import json, sys
d = json.load(open('/tmp/radar-body.json'))
d = d.get('data', d)
props = d.get('proposals', [])
assert d.get('status') == 'ok', 'status!=ok'
assert 3 <= len(props) <= 6, f'proposals={len(props)}'
assert len(d.get('summary','')) >= 20, 'summary too short'
for p in props:
    assert p['horizon'] in ('QUICK_WIN','MID_TERM','LONG_TERM'), p['horizon']
    assert p['evidenceNeed'].strip(), 'missing evidenceNeed'
    assert '缺' not in json.dumps(p, ensure_ascii=False), 'foreign glyph leaked'
    assert 'http' not in json.dumps(p, ensure_ascii=False).lower(), 'model invented a URL'
print(f"  ✓ {len(props)} honest proposals, horizons+evidence present, no foreign glyphs, no invented URLs")
EOF
[ $? -eq 0 ] && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); bad "radar payload assertions failed"; }
echo "$PASS/$FAIL" > /dev/null

echo "== M6: prefill-save — user saves one proposal as sourceType AI / credibility UNKNOWN =="
P1=$(python3 -c "import json;print(json.dumps(json.load(open('/tmp/radar-body.json'))['data']['proposals'][0],ensure_ascii=False))")
C=$(code -b "$J1" -X POST "$BASE/api/opportunities" -H 'content-type: application/json' -d "$(python3 - "$P1" <<'EOF'
import json, sys
p = json.loads(sys.argv[1])
print(json.dumps({
  "title": p["title"],
  "description": "مدل درآمدی: " + p["revenueModel"] + " — " + p["description"],
  "sourceType": "AI",
  "credibility": "UNKNOWN",
  "pros": p["pros"],
  "cons": p["cons"],
  "suggestedAction": p["suggestedAction"],
  "relatedIdeaId": None,
  "notes": "از تحلیل هوشمند رادار — افق: " + p["horizon"],
}, ensure_ascii=False))
EOF
)")
[ "$C" = "200" ] && ok "proposal saved through the normal create route" || { bad "save failed ($C)"; cat /tmp/radar-body.json; }
OPP_ID=$(python3 -c "import json;print(json.load(open('/tmp/radar-body.json'))['data']['opportunity']['id'])" 2>/dev/null)

echo "== M7: verify the saved provenance is honest =="
C=$(code -b "$J1" "$BASE/api/opportunities")
python3 - "$OPP_ID" <<'EOF'
import json, sys
opp_id = sys.argv[1]
d = json.load(open('/tmp/radar-body.json'))
d = d.get('data', d)
rows = [o for o in d.get('opportunities', []) if o['id'] == opp_id]
assert len(rows) == 1, 'saved opportunity missing'
o = rows[0]
assert o['sourceType'] == 'AI', o['sourceType']
assert o['credibility'] == 'UNKNOWN', o['credibility']
assert 'رادار' in o['notes'], 'provenance note missing'
print('  ✓ saved row carries sourceType=AI, credibility=UNKNOWN, radar provenance note')
EOF
[ $? -eq 0 ] && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); bad "provenance verification failed"; }

echo
echo "RESULT: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] && echo "RADAR SMOKE GREEN" || echo "RADAR SMOKE RED"
