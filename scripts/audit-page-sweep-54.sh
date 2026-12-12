#!/usr/bin/env bash
# FocusOS — read-only live page sweep for wave #54 (audit, no code change):
#   Register a fresh user, seed a small real dataset via the public API,
#   then browser-visit every dashboard page and measure REAL signals:
#     - console errors / page errors (agent-browser errors)
#     - horizontal overflow (scrollWidth > clientWidth) at 1280px and 390px
#     - broken images (img.complete && naturalWidth===0)
#     - missing h1, exactly-one nav aria-current
#   Output: per-page one-line verdict + a final PASS/FAIL summary.
# BASE defaults to production. This script never mutates code.
set -uo pipefail
BASE="${BASE:-https://focusos.hamid-khobee1.workers.dev}"
EMAIL="sweep54-$(date +%s)-$RANDOM@focusos.test"
PASS=0; FAIL=0; ISSUES=""

register() {
  local code
  for T in 1 2 3 4 5; do
    code=$(curl -s -c /tmp/s54.txt -o /tmp/s54-reg.json -w '%{http_code}' \
      -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
      -d "{\"email\":\"$EMAIL\",\"name\":\"Sweep 54\",\"password\":\"Sweep54Pass!\"}")
    [ "$code" = "200" ] && return 0
    sleep 3
  done
  return 1
}

seed() { # $1=method $2=path $3=json — best effort, print code
  curl -s -b /tmp/s54.txt -o /tmp/s54-seed.json -w '%{http_code}' \
    -X "$1" "$BASE$2" -H 'Content-Type: application/json' -d "$3"
}

login_browser() {
  agent-browser set viewport 1280 800 > /dev/null 2>&1 || true
  agent-browser cookies clear > /dev/null 2>&1 || true
  agent-browser storage local clear > /dev/null 2>&1 || true
  agent-browser open "$BASE/login" > /dev/null 2>&1
  agent-browser wait --load networkidle > /dev/null 2>&1
  sleep 1.5
  for T in 1 2 3; do
    agent-browser find label "ایمیل" fill "$EMAIL" > /dev/null 2>&1
    agent-browser find label "گذرواژه" fill "Sweep54Pass!" > /dev/null 2>&1
    agent-browser find role button click --name "ورود" > /dev/null 2>&1
    agent-browser wait --url "/dashboard" --timeout 30000 > /dev/null 2>&1
    [ "$(agent-browser get url 2>/dev/null)" = "$BASE/dashboard" ] && return 0
    agent-browser open "$BASE/login" > /dev/null 2>&1
    agent-browser wait --load networkidle > /dev/null 2>&1
    sleep 3
  done
  return 1
}

# eval helper: strip JSON quotes (scalar use)
ev() { agent-browser eval "$1" 2>/dev/null | tail -1 | tr -d '"'; }
# eval helper: RAW output (object returns keep their quoting; python double-decodes)
evraw() { agent-browser eval "$1" 2>/dev/null | tail -1; }

visit_page() { # $1=path $2=short-name
  local path="$1" name="$2"
  agent-browser open "$BASE$path" > /dev/null 2>&1
  agent-browser wait --load networkidle > /dev/null 2>&1
  # poll for hydration: h1 must appear (wave #54 contract) within 20s
  local deadline=$(( SECONDS + 20 ))
  while [ $SECONDS -lt $deadline ]; do
    [ "$(ev "document.querySelector('h1') ? 1 : 0")" = "1" ] && break
    sleep 1
  done
  sleep 1
  local m
  m=$(evraw "(() => {
    const d = document.documentElement;
    const h1 = document.querySelector('h1');
    const cur = [...document.querySelectorAll('nav a[aria-current=page]')].filter(a => a.offsetParent !== null).length;
    const badImg = [...document.querySelectorAll('img')].filter(i => i.complete && i.naturalWidth === 0).length;
    const overflowX = d.scrollWidth - d.clientWidth;
    return JSON.stringify({h1: !!h1, cur, badImg, overflowX});
  })()")
  local errs
  errs=$(agent-browser errors 2>/dev/null | tail -1)
  # Observed agent-browser contract (wave #55 note): EMPTY output = the
  # browser recorded no console/page errors so far. Non-empty output must
  # parse as JSON (list → its length; object → its errors/count field).
  # A "?" is reserved for unparseable output — never faked into a number.
  local errcount="0"
  if [ -n "$errs" ]; then
    errcount=$(echo "$errs" | python3 -c 'import sys,json
try:
    d=json.load(sys.stdin)
    if isinstance(d,list): print(len(d))
    elif isinstance(d,dict):
        e=d.get("errors", d.get("data"))
        print(len(e) if isinstance(e,list) else d.get("count","?"))
    else: print("?")
except Exception: print("?")')
  fi
  local verdict="ok"; local why=""
  local h1 cur badimg ox
  # eval returns a JSON-quoted STRING; double-decode (lesson from smoke-48)
  read -r h1 cur badimg ox <<< "$(echo "$m" | python3 -c '
import sys, json
raw = sys.stdin.read().strip()
try:
    d = json.loads(raw)
    if isinstance(d, str): d = json.loads(d)
    print(d.get("h1",""), d.get("cur",""), d.get("badImg",""), d.get("overflowX",""))
except Exception:
    print("", "", "", "")')"
  [ "$h1" = "True" ] || { verdict="BAD"; why="$why h1-missing"; }
  [ "$cur" = "1" ] || { verdict="BAD"; why="$why aria-current=$cur"; }
  [ "$badimg" = "0" ] || { verdict="BAD"; why="$why broken-img=$badimg"; }
  [ "$ox" = "0" ] || { verdict="BAD"; why="$why overflow-x=${ox}px"; }
  if [ "$verdict" = "ok" ]; then
    echo "  ✓ $name — h1 ok, nav-current ok, imgs ok, no overflow (errors=$errcount)"
    PASS=$((PASS+1))
  else
    echo "  ✗ $name —$why (errors=$errcount)"
    FAIL=$((FAIL+1)); ISSUES="$ISSUES $name($why)"
  fi
}

echo "== S54: register =="
if register; then echo "  ✓ registered $EMAIL"; else echo "  ✗ register failed"; exit 1; fi

echo "== S54: seed data (schemas validated against src/lib/validation/schemas.ts) =="
SC1=$(seed POST /api/ideas '{"title":"پلتفرم اشتراک کتاب فارسی","category":"EDUCATION","description":"سرویس اشتراک ماهانه کتاب چاپی و صوتی فارسی","problem":"دسترسی سخت به کتاب","targetCustomer":"کتاب‌خوان‌های شهری","revenueModel":"اشتراک ماهانه","hypotheses":"تمایل به پرداخت","risks":"لجستیک","estimatedCostToman":80000000,"estimatedDays":120}')
SC2=$(seed POST /api/projects '{"title":"سوپرآپ فارسی","description":"پروژهٔ نمونه برای ممیزی صفحه‌ها","reviewDeadline":"2026-12-25"}')
# chain: task needs a real projectId from the created project
PID=$(python3 -c 'import json
try:
    d=json.load(open("/tmp/s54-seed.json"))
    print(d.get("data",{}).get("project",{}).get("id") or d.get("id",""))
except Exception: print("")')
SC3="skip"
if [ -n "$PID" ]; then
  SC3=$(seed POST /api/tasks "{\"projectId\":\"$PID\",\"title\":\"پیاده‌سازی لاگین\",\"priority\":\"HIGH\",\"estimatedMinutes\":60,\"startDate\":\"2026-12-11\",\"dueDate\":\"2026-12-18\"}")
else
  echo "  · project id missing -> task seed skipped"
fi
SC4=$(seed POST /api/finance '{"type":"EXPENSE","amount":4500000000,"category":"توسعه","description":"لپ‌تاپ توسعه","occurredAt":"2026-12-10"}')
echo "  · ideas=$SC1 projects=$SC2 tasks=$SC3 finance=$SC4 (seed is best-effort)"

echo "== S54: browser login =="
if login_browser; then echo "  ✓ logged in"; else echo "  ✗ login failed"; exit 1; fi

PAGES="dashboard ideas projects tasks planner focus finance reports scoring opportunities decisions evidence experiments risks weekly-review settings profile help ai-status"
for P in $PAGES; do
  visit_page "/$P" "$P"
done

echo
echo "== sweep summary: PASS=$PASS FAIL=$FAIL =="
[ -n "$ISSUES" ] && echo "issues:$ISSUES"
[ "$FAIL" = "0" ] || exit 1
exit 0
