#!/usr/bin/env bash
# FocusOS — decision #43 smoke on the LIVE deployment (productivity wave):
#   M1 health 3x200
#   M2 fresh user register+login (retry pattern of the #40 smoke)
#   M3 demo seed → honest counts + marker rows via API
#   M4 double seed → honest 409 DEMO_EXISTS
#   M5 deadline reminders → TASK_DUE_SOON + TASK_OVERDUE, idempotent re-poll
#   M6 clear → zero demo rows, non-marker task survives (own project)
#   M7 reports PDF bundle marker (authenticated chunk scan)
set -uo pipefail
BASE="https://focusos.hamid-khobee1.workers.dev"
J=/tmp/fos43.json
C=/tmp/fos43-cookies.txt
PASS=0; FAIL=0
check() { # name, description, ok(0/1)
  if [ "$3" = "1" ]; then echo "  ✓ $1 — $2"; PASS=$((PASS+1)); else echo "  ✗ $1 — $2"; FAIL=$((FAIL+1)); fi
}

echo "== M1: health 3x200 =="
OK=1
for i in 1 2 3; do
  CODE=$(curl -s -o /tmp/h43-$i.json -w '%{http_code}' "$BASE/api/health")
  [ "$CODE" = "200" ] || OK=0
  sleep 1
done
check M1 "health 3x200" "$OK"

echo "== M2: fresh user register + login =="
EMAIL="smoke43-$(date +%s)-$RANDOM@focusos.test"
R=$(curl -s -c "$C" -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 43\",\"password\":\"Smoke43Pass!\"}")
if echo "$R" | rg -q '"ok":true'; then
  check M2 "register ok" 1
else
  sleep 8
  R=$(curl -s -c "$C" -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$EMAIL\",\"name\":\"Smoke 43\",\"password\":\"Smoke43Pass!\"}")
  echo "$R" | rg -q '"ok":true' && check M2 "register ok (retry)" 1 || check M2 "register: $R" 0
fi

echo "== M3: demo seed → honest counts + marker rows =="
curl -s -b "$C" -X POST "$BASE/api/demo/seed" -H 'Origin: '"$BASE" > $J
python3 - << 'EOF' && check M3 "seed counts + marker rows" 1 || check M3 "seed payload wrong" 0
import json
d = json.load(open('/tmp/fos43.json'))
assert d.get('ok') is True, d
c = d['data']['counts']
assert c['ideas'] == 2 and c['projects'] == 1 and c['tasks'] == 8, c
assert c['risks'] == 3 and c['finance'] == 6 and c['experiments'] == 2, c
assert c['evidence'] == 2 and c['decisions'] == 2 and c['goals'] == 2 and c['phases'] == 2 and c['milestones'] == 1, c
EOF
# Marker rows actually readable through the user-facing APIs:
curl -s -b "$C" "$BASE/api/ideas" > $J
IDEAS_MARK=$(python3 -c "
import json
d = json.load(open('/tmp/fos43.json'))
items = d['data']['ideas'] if isinstance(d['data'], dict) else d['data']
print(1 if any('نمونه — ' in (i.get('title') or '') for i in items) else 0)" 2>/dev/null || echo 0)
check M3b "demo idea visible via /api/ideas" "$IDEAS_MARK"
curl -s -b "$C" "$BASE/api/tasks" > $J
TASKS_MARK=$(python3 -c "
import json
d = json.load(open('/tmp/fos43.json'))
items = d['data']['tasks'] if isinstance(d['data'], dict) and 'tasks' in d['data'] else (d['data'] if isinstance(d['data'], list) else [])
print(1 if any('نمونه — ' in (i.get('title') or '') for i in items) else 0)" 2>/dev/null || echo 0)
check M3c "demo tasks visible via /api/tasks" "$TASKS_MARK"

echo "== M4: double seed → honest 409 DEMO_EXISTS =="
CODE=$(curl -s -b "$C" -o $J -w '%{http_code}' -X POST "$BASE/api/demo/seed" -H 'Origin: '"$BASE")
M4=$(python3 -c "
import json
d = json.load(open('/tmp/fos43.json'))
err = d.get('error') or {}
print(1 if ('$CODE' == '409' and err.get('code') == 'DEMO_EXISTS') else 0)" 2>/dev/null || echo 0)
check M4 "409 DEMO_EXISTS on double seed (code=$CODE body: $(head -c 120 $J))" "$M4"

echo "== M5: deadline reminders sync on bell poll (idempotent) =="
curl -s -b "$C" "$BASE/api/notifications" > $J
python3 - << 'EOF' && check M5 "TASK_DUE_SOON + TASK_OVERDUE created with relatedId" 1 || check M5 "reminders missing" 0
import json
d = json.load(open('/tmp/fos43.json'))
assert d.get('ok') is True, d
rows = d['data']['notifications']
due = [n for n in rows if n['type'] == 'TASK_DUE_SOON']
over = [n for n in rows if n['type'] == 'TASK_OVERDUE']
assert len(due) >= 1 and len(over) >= 1, (len(due), len(over))
assert all(n.get('relatedId') for n in due + over), rows[:3]
open('/tmp/fos43-remcount.txt', 'w').write(str(len([n for n in rows if n['type'] in ('TASK_DUE_SOON','TASK_OVERDUE')])))
EOF
sleep 2
curl -s -b "$C" "$BASE/api/notifications" > $J
M5B=$(python3 -c "
import json
d = json.load(open('/tmp/fos43.json'))
rows = [n for n in d['data']['notifications'] if n['type'] in ('TASK_DUE_SOON','TASK_OVERDUE')]
print(1 if str(len(rows)) == open('/tmp/fos43-remcount.txt').read().strip() else 0)" 2>/dev/null || echo 0)
check M5b "re-poll adds nothing (idempotent)" "$M5B"

echo "== M6: clear → zero demo rows, real data survives =="
# A real (non-marker) project + task that must survive the clear.
curl -s -b "$C" -X POST "$BASE/api/projects" -H 'Content-Type: application/json' -H 'Origin: '"$BASE" \
  -d '{"title":"پروژهٔ واقعی دود","description":"survivor","role":"MAIN"}' > $J
PID=$(python3 -c "
import json
d = json.load(open('/tmp/fos43.json'))
print(d['data']['project']['id'] if 'project' in d['data'] else d['data']['id'])" 2>/dev/null || echo "")
curl -s -b "$C" -X POST "$BASE/api/tasks" -H 'Content-Type: application/json' -H 'Origin: '"$BASE" \
  -d "{\"projectId\":\"$PID\",\"title\":\"وظیفهٔ واقعی دود\",\"estimatedMinutes\":30,\"dueDate\":\"$(date -u -d '+2 hours' +%Y-%m-%dT%H:%M:%SZ)\"}" > $J
TID=$(python3 -c "
import json
d = json.load(open('/tmp/fos43.json'))
print(d['data']['task']['id'] if 'task' in d['data'] else d['data'].get('id',''))" 2>/dev/null || echo "")
[ -n "$TID" ] && check M6a "real task created before clear" 1 || check M6a "real task create failed: $(cat $J | head -c 120)" 0

curl -s -b "$C" -X POST "$BASE/api/demo/clear" -H 'Origin: '"$BASE" > $J
python3 - << 'EOF' && check M6 "clear counts honest" 1 || check M6 "clear payload wrong" 0
import json
d = json.load(open('/tmp/fos43.json'))
assert d.get('ok') is True, d
c = d['data']['counts']
assert c['ideas'] == 2 and c['tasks'] == 8 and c['projects'] == 1, c
assert c['notifications'] >= 2, c
EOF
curl -s -b "$C" "$BASE/api/ideas" > $J
NO_DEMO=$(python3 -c "
import json
d = json.load(open('/tmp/fos43.json'))
items = d['data']['ideas'] if isinstance(d['data'], dict) else d['data']
print(1 if all('نمونه — ' not in (i.get('title') or '') for i in items) else 0)" 2>/dev/null || echo 0)
check M6b "no demo rows remain via /api/ideas" "$NO_DEMO"
curl -s -b "$C" "$BASE/api/tasks" > $J
SURVIVED=$(python3 -c "
import json
d = json.load(open('/tmp/fos43.json'))
items = d['data']['tasks'] if isinstance(d['data'], dict) and 'tasks' in d['data'] else (d['data'] if isinstance(d['data'], list) else [])
print(1 if any((i.get('id') == '$TID' or i.get('title') == 'وظیفهٔ واقعی دود') for i in items) else 0)" 2>/dev/null || echo 0)
check M6c "non-marker task survived the clear" "$SURVIVED"

echo "== M7: reports PDF bundle marker (authenticated chunk scan) =="
rm -f /tmp/fos43-page.html /tmp/fos43-chunks.txt
curl -s -b "$C" "$BASE/reports" -o /tmp/fos43-page.html
grep -oE 'src="[^"]*_next/static/chunks/[^"]*\.js"' /tmp/fos43-page.html | sed 's/src="//; s/"$//' | sort -u > /tmp/fos43-chunks.txt
grep -oE 'href="[^"]*_next/static/chunks/[^"]*\.js"' /tmp/fos43-page.html | sed 's/href="//; s/"$//' | sort -u >> /tmp/fos43-chunks.txt
M7=0
if [ -s /tmp/fos43-chunks.txt ]; then
  rm -f /tmp/fos43-all.js
  while read -r U; do
    case "$U" in http*) FULL="$U";; /*) FULL="$BASE$U";; *) FULL="$BASE/$U";; esac
    curl -s "$FULL" >> /tmp/fos43-all.js 2>/dev/null
  done < /tmp/fos43-chunks.txt
  if rg -q 'دریافت PDF' /tmp/fos43-all.js && rg -q 'ذخیره به‌صورت PDF' /tmp/fos43-all.js; then
    M7=1
  fi
fi
check M7 "«دریافت PDF» present in reports bundle" "$M7"

echo
echo "RESULT: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" = "0" ] && echo "SMOKE-43 GREEN" || echo "SMOKE-43 RED"
exit "$FAIL"
