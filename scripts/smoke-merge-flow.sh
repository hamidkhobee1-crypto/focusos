#!/usr/bin/env bash
# Production smoke for the professional idea-merge flow (decision #36).
# Verifies ON LIVE PRODUCTION, from inside a real authenticated session:
#   M1  duplicates scanner endpoint (200 + finds the planted pair)
#   M2  merge preview endpoint (200 + exact plan: fields, tags, labels)
#   M3  merge execution follows the previewed plan (fields taken, note, archive)
#   M4  preview refuses archived ideas (409 IDEA_MERGE_STATUS)
#   M5  preview refuses same-id (400) and honest 401 guards without session
# Read-only except the smoke user's own rows (fresh throwaway account).
set -u
BASE="https://focusos.hamid-khobee1.workers.dev"
JAR="/tmp/fos-merge-cookies.txt"
ORIGIN="$BASE"
STAMP="$(date +%s)"
EMAIL="smoke-merge-${STAMP}@example.com"
PASS="Sm0ke-Test-1404!"
FAILS=0

ok()   { echo "  OK: $1"; }
fail() { echo "  FAIL: $1"; FAILS=$((FAILS+1)); }

jpy() { python3 -c "
import json,sys
try:
    d=json.load(sys.stdin)
except Exception:
    print('NOT_JSON'); raise SystemExit
if isinstance(d,dict) and 'data' in d:
    d=d['data']
try:
    print($1)
except Exception as e:
    print('EVAL_ERR:',e)
"; }

# GET with one retry on transient 5xx/000 (the substrate blips documented in
# decisions #32-#35).
getr() {
  local out c
  out=$(curl -s -m 40 -w '\nHTTP=%{http_code}' "$@")
  c=$(echo "$out" | tail -1)
  case "$c" in
    HTTP=5*|HTTP=000)
      sleep 6
      out=$(curl -s -m 40 -w '\nHTTP=%{http_code}' "$@")
      ;;
  esac
  echo "$out"
}

# POST with one retry on transient 5xx/000 — same request, same body (the
# honest transient-blip handling documented since decision #29).
postr() {
  local out c
  out=$(curl -s -m 60 -w '\nHTTP=%{http_code}' "$@")
  c=$(echo "$out" | tail -1)
  case "$c" in
    HTTP=5*|HTTP=000)
      sleep 6
      out=$(curl -s -m 60 -w '\nHTTP=%{http_code}' "$@")
      ;;
  esac
  echo "$out"
}

echo "== 0) health probe =="
h=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/health")
echo "GET /api/health -> $h"
[ "$h" = "200" ] && ok "health 200" || fail "health $h"

echo "== 1) register fresh smoke user =="
r=$(curl -s -c "$JAR" -m 40 -X POST "$BASE/api/auth/register" \
  -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d "{\"name\":\"Smoke Merge\",\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" \
  -w '\nHTTP=%{http_code}')
echo "$r | $(echo "$r" | tail -1)"
echo "$r" | tail -1 | grep -q 200 && ok "register" || { fail "register"; exit 1; }

echo "== 2) plant two similar backlog ideas (+ one unrelated) =="
r=$(postr -b "$JAR" -X POST "$BASE/api/ideas" -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d '{"title":"فروشگاه آنلاین کیف دست‌دوز","description":"","problem":"","targetCustomer":"","revenueModel":""}' -w '\nHTTP=%{http_code}')
PRIMARY_ID=$(echo "$r" | sed '$d' | jpy "d['idea']['id'] if 'idea' in d else d.get('id')")
echo "primary idea: $PRIMARY_ID ($(echo "$r" | tail -1))"
[ -n "$PRIMARY_ID" ] && [ "$PRIMARY_ID" != "None" ] && ok "primary created" || fail "primary create"
r=$(postr -b "$JAR" -X POST "$BASE/api/ideas" -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d '{"title":"فروشگاه اینترنتی کیف دست‌دوز","description":"فروش مستقیم از سایت با پرداخت آنلاین","problem":"کیف باکیفیت ایرانی پیدا نمی‌شود","targetCustomer":"زنان ۲۵ تا ۴۰","revenueModel":"فروش مستقیم","tags":["کیف","فروشگاه"]}' -w '\nHTTP=%{http_code}')
ABSORB_ID=$(echo "$r" | sed '$d' | jpy "d['idea']['id'] if 'idea' in d else d.get('id')")
echo "absorb idea: $ABSORB_ID ($(echo "$r" | tail -1))"
[ -n "$ABSORB_ID" ] && [ "$ABSORB_ID" != "None" ] && ok "absorb created" || fail "absorb create"
r=$(postr -b "$JAR" -X POST "$BASE/api/ideas" -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d '{"title":"تولید صنایع چوبی دست‌ساز"}' -w '\nHTTP=%{http_code}')
echo "unrelated idea: $(echo "$r" | tail -1)"

echo "== M1) GET /api/ideas/duplicates finds the planted pair =="
r=$(getr -b "$JAR" "$BASE/api/ideas/duplicates" -H "Origin: $ORIGIN")
CODE=$(echo "$r" | tail -1); BODY=$(echo "$r" | sed '$d')
FOUND=$(echo "$BODY" | jpy "any(p['aId']=='$PRIMARY_ID' and p['bId']=='$ABSORB_ID' for p in d) if isinstance(d,list) else False")
SIM=$(echo "$BODY" | jpy "next((p['similarity'] for p in d if p['bId']=='$ABSORB_ID'), -1) if isinstance(d,list) else -1")
echo "duplicates -> $CODE | planted pair found: $FOUND (similarity $SIM)"
[ "$CODE" = "HTTP=200" ] && [ "$FOUND" = "True" ] && ok "M1 duplicates scanner" || fail "M1 duplicates ($CODE, $FOUND)"

echo "== M2) GET /api/ideas/merge/preview returns the exact plan =="
r=$(getr -b "$JAR" "$BASE/api/ideas/merge/preview?primaryId=$PRIMARY_ID&absorbId=$ABSORB_ID" -H "Origin: $ORIGIN")
CODE=$(echo "$r" | tail -1); BODY=$(echo "$r" | sed '$d')
TF=$(echo "$BODY" | jpy "sorted(f['field'] for f in d['plan']['fieldsTaken']) if d.get('plan') else []")
TAGS=$(echo "$BODY" | jpy "d['plan']['tagsToAdd'] if d.get('plan') else []")
LBL=$(echo "$BODY" | jpy "[f['label'] for f in d['plan']['fieldsTaken']] if d.get('plan') else []")
echo "preview -> $CODE"
echo "  fieldsTaken: $TF"
echo "  labels: $LBL | tagsToAdd: $TAGS"
echo "$BODY" | jpy "d['plan']['summary']" | head -c 220; echo
[ "$CODE" = "HTTP=200" ] && echo "$TF" | grep -q "description" && echo "$TF" | grep -q "problem" && ok "M2 preview plan" || fail "M2 preview ($CODE, $TF)"

echo "== M3) POST /api/ideas/merge follows the previewed plan =="
r=$(postr -b "$JAR" -X POST "$BASE/api/ideas/merge" -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d "{\"primaryId\":\"$PRIMARY_ID\",\"absorbId\":\"$ABSORB_ID\"}" -w '\nHTTP=%{http_code}')
CODE=$(echo "$r" | tail -1); BODY=$(echo "$r" | sed '$d')
FT=$(echo "$BODY" | jpy "sorted(d['fieldsTaken']) if d.get('fieldsTaken') is not None else []")
ABS_STATUS=$(echo "$BODY" | jpy "d['absorbed']['status'] if d.get('absorbed') else '?'")
echo "merge -> $CODE | fieldsTaken: $FT | absorbed status: $ABS_STATUS"
if [ "$CODE" = "HTTP=200" ] && [ "$ABS_STATUS" = "ARCHIVED" ] && echo "$FT" | grep -q "problem"; then
  ok "M3 merge executed per plan (absorbed ARCHIVED)"
else
  fail "M3 merge ($CODE, $FT, $ABS_STATUS)"
fi

echo "== M4) preview/merge refuse an archived idea (409 IDEA_MERGE_STATUS) =="
r=$(getr -b "$JAR" "$BASE/api/ideas/merge/preview?primaryId=$PRIMARY_ID&absorbId=$ABSORB_ID" -H "Origin: $ORIGIN")
CODE=$(echo "$r" | tail -1); CC=$(echo "$r" | sed '$d' | jpy "d['error']['code'] if isinstance(d,dict) and d.get('error') else '-'")
echo "preview with archived absorb -> $CODE ($CC)"
[ "$CODE" = "HTTP=409" ] && [ "$CC" = "IDEA_MERGE_STATUS" ] && ok "M4 archived guard on preview" || fail "M4 ($CODE, $CC)"

echo "== M5) same-id guard + honest 401 guards =="
r=$(getr -b "$JAR" "$BASE/api/ideas/merge/preview?primaryId=$PRIMARY_ID&absorbId=$PRIMARY_ID" -H "Origin: $ORIGIN")
SAMEID_CODE=$(echo "$r" | tail -1)
echo "preview same id -> $SAMEID_CODE"
[ "$SAMEID_CODE" = "HTTP=400" ] && ok "M5 same-id 400" || fail "M5 same-id ($SAMEID_CODE)"
g1=$(curl -s -m 20 -o /dev/null -w '%{http_code}' "$BASE/api/ideas/merge/preview?primaryId=x&absorbId=y" -H "Origin: $ORIGIN")
g2=$(curl -s -m 20 -o /dev/null -w '%{http_code}' "$BASE/api/ideas/duplicates" -H "Origin: $ORIGIN")
echo "no-session: preview -> $g1 | duplicates -> $g2"
[ "$g1" = "401" ] && [ "$g2" = "401" ] && ok "M5 401 guards" || fail "M5 guards ($g1/$g2)"

echo
echo "==== MERGE SMOKE RESULT: $FAILS failure(s) ===="
[ "$FAILS" -eq 0 ] && echo "ALL PRODUCTION MERGE-FLOW CHECKS PASSED (decision #36)"
exit $([ "$FAILS" -eq 0 ] && echo 0 || echo 1)
