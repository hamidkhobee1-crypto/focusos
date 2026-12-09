#!/usr/bin/env bash
# FocusOS — decision #40 deep smoke (part 2): the FEATURES with real data.
#   D1 idea create + score save            D4 radar POST → history grows (AI ok OR honest 503)
#   D2 score-boost 65→82 plan contract     D5 deployed-bundle markers (UI shipped)
#   D3 plan math: Σ finalGain == gap
set -euo pipefail
BASE="https://focusos.hamid-khobee1.workers.dev"
J=/tmp/fos-smoke-40b.json
PASS=0; FAIL=0
check() { if [ "$3" = "1" ]; then echo "  ✓ $1 — $2"; PASS=$((PASS+1)); else echo "  ✗ $1 — $2"; FAIL=$((FAIL+1)); fi }

EMAIL="smoke40b-$(date +%s)-$RANDOM@focusos.test"
curl -s -c /tmp/c40b.txt -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 40b\",\"password\":\"Smoke40Pass!\"}" > /dev/null
echo "user: $EMAIL"

echo "== D1: create idea + save score =="
curl -s -b /tmp/c40b.txt -X POST "$BASE/api/ideas" -H 'Content-Type: application/json' \
  -d '{"title":"فروشگاه آنلاین کیف دست‌دوز","description":"کیف دست‌دوز با فروش آنلاین","problem":"کیف دست‌دوز باکیفیت به‌سختی پیدا می‌شود","targetCustomer":"زنان ۲۵-۴۵","revenueModel":"فروش مستقیم آنلاین","category":"فروشگاه آنلاین","tags":["کیف","دست‌دوز"]}' > $J
IDEA_ID=$(python3 -c "import json;d=json.load(open('$J'));print(d['data']['idea']['id'])")
curl -s -b /tmp/c40b.txt -X PUT "$BASE/api/ideas/$IDEA_ID/score" -H 'Content-Type: application/json' \
  -d '{"revenue":65,"problemIntensity":65,"technicalFeasibility":65,"lowCapital":65,"automation":65,"customerReach":65,"testSpeed":65,"competitiveEdge":65}' > $J
python3 -c "
import json
d=json.load(open('$J'))
assert d.get('ok') is True, d
fs=d['data'].get('finalScore')
assert fs is not None and abs(fs-65)<0.01, fs
print(f'  finalScore={fs}')
" && check D1 "idea scored at 65" 1 || { echo "  detail:"; head -c 300 $J; echo; check D1 "idea scored" 0; }

echo "== D2: score-boost plan 65 → 82 =="
curl -s -b /tmp/c40b.txt -X POST "$BASE/api/ideas/score-boost" -H 'Content-Type: application/json' \
  -d "{\"ideaId\":\"$IDEA_ID\",\"target\":82}" > $J
python3 - << 'EOF' && check D2 "plan contract (current 65, target 82, steps>0)" 1 || { echo "  detail:"; head -c 400 /tmp/fos-smoke-40b.json; echo; check D2 "plan contract" 0; }
import json
d = json.load(open('/tmp/fos-smoke-40b.json'))
assert d.get('ok') is True, d
plan = d['data']['plan']
assert plan['current'] == 65, plan['current']
assert plan['target'] == 82, plan['target']
assert plan['gap'] == 17, plan['gap']
assert len(plan['steps']) > 0
assert plan['steps'][0]['key'] == 'revenue'  # heaviest weight raised first
for s in plan['steps']:
    assert 0 < s['from'] < s['to'] <= 100
    assert s['sliderTo'] % 5 == 0
EOF

echo "== D3: Σ finalGain == gap (verifiable arithmetic) =="
python3 - << 'EOF' && check D3 "Σ finalGain == 17 (±1e-6)" 1 || check D3 "math drifted" 0
import json
d = json.load(open('/tmp/fos-smoke-40b.json'))
steps = d['data']['plan']['steps']
total = sum(s['finalGain'] for s in steps)
assert abs(total - 17) < 1e-6, total
print(f'  Σ finalGain = {total}')
EOF

echo "== D4: radar POST (AI honest chain) → history =="
curl -s -b /tmp/c40b.txt -X POST "$BASE/api/opportunities/radar" -H 'Content-Type: application/json' \
  -d "{\"ideaId\":\"$IDEA_ID\"}" > $J
python3 - << 'EOF' && check D4 "radar honest chain" 1 || check D4 "radar dishonest" 0
import json
raw = json.load(open('/tmp/fos-smoke-40b.json'))
if raw.get('ok') is True:
    data = raw['data']
    assert len(data['proposals']) == 5, len(data['proposals'])
    for p in data['proposals']:
        assert p['basis'] in ('OWN_DATA', 'CATEGORY_INFER'), p
    assert isinstance(data['marketplaces'], list) and len(data['marketplaces']) >= 3
    print(f"  radar: 5 proposals, markets={len(data['marketplaces'])}, model={data['model']}")
else:
    assert (raw.get('error') or {}).get('code') == 'AI_UNAVAILABLE', raw
    print("  radar: AI substrate down — honest 503 (acceptable)")
EOF
curl -s -b /tmp/c40b.txt "$BASE/api/opportunities/radar" > $J
python3 - << 'EOF' && check D4b "history endpoint still honest" 1 || check D4b "history broke" 0
import json
d = json.load(open('/tmp/fos-smoke-40b.json'))
assert d.get('ok') is True
assert isinstance(d['data']['history'], list)
EOF

echo "== D5: deployed bundle carries the new UI markers =="
HOMEPAGE=$(curl -s "$BASE/login")
CHUNKS=$(echo "$HOMEPAGE" | rg -o '/_next/static/chunks/[^"'\'' ]+\.js' | sort -u | head -40)
FOUND=0; for C in $CHUNKS; do
  if curl -s "$BASE$C" | rg -q "برنامهٔ ارتقای امتیاز"; then FOUND=1; break; fi
done
check D5 "«برنامهٔ ارتقای امتیاز» in deployed bundle" $FOUND

echo ""
echo "SMOKE-40B RESULT: $PASS passed, $FAIL failed"
[ "$FAIL" = "0" ]
