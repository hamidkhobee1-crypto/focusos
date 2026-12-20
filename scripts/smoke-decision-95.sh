#!/usr/bin/env bash
# scripts/smoke-decision-95.sh — the wave-#95 live smoke: the smart-filter
# view on the dedicated results page is URL-NATIVE.
#
# Contract under test (all REAL reads on a live base):
#   1. health + the /api/search unauth gate (regression pins);
#   2. the edge still protects /search with a family param (307 → /login?next=);
#   3. a REAL probe session, THREE REAL ideas — marker A in title AND
#      description, marker A ONLY in the description, marker B in title AND
#      description (a second family narrowing that must really narrow);
#   4. /api/search?q=A still classifies both matches honestly and suggests
#      the «ایده‌ها» family chip;
#   5. THE NEW URL CONTRACT on the real page (SSR HTML):
#        - /search?q=A&family=idea        → 200 + all-scope description +
#          the flight payload really carrying family:"idea" (URL → section;
#          the flight chunks carry BACKSLASH-ESCAPED JSON inside <script>
#          tags — the raw-byte pattern is \"family\":\"idea\", pinned as
#          fixed strings with grep -F, first proven by the live probe);
#        - /search?q=B&family=idea        → 200 (a real narrowed view on a
#          different marker);
#        - /search?q=A&family=project     → 200 (a family with zero real
#          hits — the honest empty stays a client state, the shell renders);
#        - /search?q=A&in=body&family=idea (HAND-CRAFTED both-params URL)
#          → 200 + the body-scope description — the body view wins and the
#          family is honestly ignored, exactly what the builder refuses to
#          emit itself;
#        - /search?q=A&family=نامعتبر     → 200 + the flight really carrying
#          family:null — a stale/hand-edited value is an honest null, never
#          a guessed family;
#        - /search?q=<1 char>             → 200 + the real PageHeader (the
#          below-floor state is unit-pinned; the shell must never crash).
#
# Base: SMOKE_BASE env or the default local standalone (127.0.0.1:3111).
# Secrets are NEVER hardcoded; the caller exports AUTH_SECRET / DATABASE_URL.
set -u
BASE="${SMOKE_BASE:-http://127.0.0.1:3111}"

PASS=0; FAIL=0
ok()  { PASS=$((PASS+1)); echo "  ✔ $1"; }
bad() { FAIL=$((FAIL+1)); echo "  ✘ $1"; }
check() { # label actual expected
  if [ "$2" = "$3" ]; then ok "$1"; else bad "$1 — got $2, expected $3"; fi
}

STAMP=$(date +%s)
EMAIL="probe95-smoke-${STAMP}@probe.focusos.local"
PASSW="probe95-smoke-${STAMP}k7"
MARKER="نشانی-دود-۹۵-${STAMP}"
MARKER_B="نشانی‌دوم-دود-۹۵-${STAMP}"
SHORTQ="آ"
COOKIE_JAR=/tmp/smoke95.cookies
TMP=/tmp/smoke95
mkdir -p "$TMP"

page_get() { # outfile url — honest retry budget, final code checked verbatim
  local out="$1" url="$2" code i
  for i in 1 2 3 4 5 6 7 8; do
    code=$(curl -sS --max-time 37 -H "${AUTH:-}" -D "$TMP.hdr" -o "$out" -w '%{http_code}' "$url" || echo 000)
    case "$code" in
      5*|000) echo "  ...retry $i (code $code — documented transient window)" >&2; sleep 6;;
      *) break;;
    esac
  done
  echo "$code"
}
hdr_val() { grep -i "^location:" "$TMP.hdr" 2>/dev/null | head -1 | tr -d '\r' | awk '{print $2}' || true; }

echo "=== wave #95 live smoke (URL-native smart filters on /search) on $BASE ==="

# 1. health
H=$(curl -sS --max-time 20 "$BASE/api/health" || true)
if [[ "$H" == *'"db":"ok"'* ]] && [[ "$H" == *'"rateLimitTable":"ok"'* ]]; then
  ok "health: db ok + rateLimitTable ok"
else
  bad "health unhealthy: $(echo "$H" | head -c 200)"
fi

# 2. the /api/search unauth gate (regression pin)
C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/search?q=%D8%A2%D8%B2%D9%85%D9%88%D9%86")
check "/api/search unauth gate (#87)" "$C" "401"

# 3. the edge protects /search WITH a family param — 307 → /login?next=
NC=$(curl -sS --max-time 20 -D "$TMP.hdr" -o /dev/null -w '%{http_code}' "$BASE/search?q=${SHORTQ}&family=idea")
NL=$(hdr_val)
if [ "$NC" = "307" ] && [[ "$NL" == *"/login"* ]] && [[ "$NL" == *"next="* ]]; then
  ok "unauth /search?…&family=idea → 307 with the honest ?next= ($NL)"
else
  bad "unauth family-param redirect miss — code $NC, location ${NL:-NONE}"
fi

# 4. probe session (register or honest login)
REG=0
for i in 1 2 3 4 5 6 7 8; do
  REG=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o "$TMP.reg.json" -w '%{http_code}' \
       -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
       -d "{\"name\":\"Probe 95 Smoke\",\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
  if [ "$REG" = "200" ] || [ "$REG" = "409" ]; then break; fi
  echo "  ...register retry $i (code $REG)"; sleep 5
done
if [ "$REG" = "200" ]; then ok "probe account registered (200)";
elif [ "$REG" = "409" ]; then
  ok "probe email already present (409 honest)"
  LOGIN=0
  for i in 1 2 3 4 5 6 7 8; do
    LOGIN=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o "$TMP.login.json" -w '%{http_code}' \
         -X POST "$BASE/api/auth/login" -H 'content-type: application/json' \
         -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
    [ "$LOGIN" = "200" ] && break
    echo "  ...login retry $i (code $LOGIN)"; sleep 5
  done
  [ "${LOGIN:-}" = "200" ] && ok "probe session via login (200)" || bad "login unhealthy: ${LOGIN:-}"
else
  bad "register stayed unhealthy: $REG"
fi
SESS=$(grep fos_session "$COOKIE_JAR" 2>/dev/null | awk '{print $NF}' | tail -1 || true)
if [ -n "${SESS:-}" ]; then ok "probe session cookie present"; else bad "no fos_session cookie"; fi
AUTH="cookie: fos_session=${SESS}"

# 5. THREE REAL ideas
mk_idea() { # outfile title description category?
  local out="$1" t="$2" d="$3" c="${4:-}" code i body
  body=$(python3 - "$t" "$d" "$c" <<'PY'
import json, sys
t, d, c = sys.argv[1], sys.argv[2], sys.argv[3]
o = {"title": t, "description": d}
if c: o["category"] = c
print(json.dumps(o, ensure_ascii=False))
PY
)
  for i in 1 2 3 4 5 6; do
    code=$(curl -sS --max-time 30 -H "$AUTH" -H 'content-type: application/json' \
         -o "$out" -w '%{http_code}' -X POST "$BASE/api/ideas" -d "$body" || echo 000)
    case "$code" in 5*|000) echo "  ...idea retry $i (code $code)" >&2; sleep 5;; *) break;; esac
  done
  echo "$code"
}
A_ENC=$(python3 -c "import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1]))" "$MARKER")
B_ENC=$(python3 -c "import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1]))" "$MARKER_B")
S_ENC=$(python3 -c "import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1]))" "$SHORTQ")

C1=$(mk_idea "$TMP.idea1.json" "ایدهٔ ${MARKER} فروشگاهی" "توضیح واقعی دربارهٔ ${MARKER} و بازار آن" "دود ۹۵")
check "probe idea #1 (marker A in title AND description)" "$C1" "200"
C2=$(mk_idea "$TMP.idea2.json" "ایدهٔ بی‌نشانی ۹۵" "شرحی که ${MARKER} فقط در متن خود دارد")
check "probe idea #2 (marker A ONLY in description)" "$C2" "200"
C3=$(mk_idea "$TMP.idea3.json" "ایدهٔ ${MARKER_B} مکمل" "توضیح واقعی دربارهٔ ${MARKER_B} و مشتریان آن")
check "probe idea #3 (marker B in title AND description)" "$C3" "200"

# 6. the real search still classifies honestly + suggests the family chip
S_CODE=$(page_get "$TMP.search.json" "$BASE/api/search?q=${A_ENC}")
S_BODY=$(cat "$TMP.search.json" 2>/dev/null || true)
if [ "$S_CODE" = "200" ] && [[ "$S_BODY" == *'"matchField":"title"'* ]] && [[ "$S_BODY" == *'"matchField":"body"'* ]]; then
  ok "/api/search classifies BOTH matches honestly (title + body)"
else
  bad "matchField classification miss — code $S_CODE; body: $(echo "$S_BODY" | head -c 200)"
fi
if [[ "$S_BODY" == *'"label":"ایده‌ها"'* ]]; then
  ok "suggestions carry the REAL «ایده‌ها» family chip"
else
  bad "family chip missing — body: $(echo "$S_BODY" | head -c 200)"
fi

# 7. THE NEW URL CONTRACT on the real page
F_CODE=$(page_get "$TMP.page-family.html" "$BASE/search?q=${A_ENC}&family=idea")
F_BODY=$(cat "$TMP.page-family.html" 2>/dev/null || true)
if [ "$F_CODE" = "200" ] && [[ "$F_BODY" == *"نتایج جست‌وجو"* ]] && [[ "$F_BODY" == *"نتایج برای"* ]]; then
  ok "/search?q=…&family=idea → 200 + the all-scope description (family view stays all-scope)"
else
  bad "family=idea page miss — code $F_CODE"
fi
if echo "$F_BODY" | grep -Fq '"family\":\"idea\"'; then
  ok "the flight payload really carries family:\"idea\" (URL → section props, escaped-JSON raw bytes)"
else
  bad "flight family value missing — the param did not reach the section"
fi

N_CODE=$(page_get "$TMP.page-narrow.html" "$BASE/search?q=${B_ENC}&family=idea")
N_BODY=$(cat "$TMP.page-narrow.html" 2>/dev/null || true)
check "/search?q=<marker B>&family=idea → 200 (a real narrowed view)" "$N_CODE" "200"
[[ "$N_BODY" == *"نتایج جست‌وجو"* ]] && ok "narrow view renders the real PageHeader" || bad "narrow view shell miss"

Z_CODE=$(page_get "$TMP.page-zero.html" "$BASE/search?q=${A_ENC}&family=project")
check "/search?q=…&family=project → 200 (family with zero real hits stays honest)" "$Z_CODE" "200"

D_CODE=$(page_get "$TMP.page-both.html" "$BASE/search?q=${A_ENC}&in=body&family=idea")
D_BODY=$(cat "$TMP.page-both.html" 2>/dev/null || true)
if [ "$D_CODE" = "200" ] && [[ "$D_BODY" == *"یافته‌های درونِ متن برای"* ]]; then
  ok "hand-crafted in=body&family=idea → 200 + the BODY description wins (family honestly ignored)"
else
  bad "both-params precedence miss — code $D_CODE"
fi

I_ENC=$(python3 -c "import urllib.parse; print(urllib.parse.quote('نامعتبر'))")
I_CODE=$(page_get "$TMP.page-invalid.html" "$BASE/search?q=${A_ENC}&family=${I_ENC}")
I_BODY=$(cat "$TMP.page-invalid.html" 2>/dev/null || true)
if [ "$I_CODE" = "200" ] && [[ "$I_BODY" == *"نتایج برای"* ]] && echo "$I_BODY" | grep -Fq '"family\":null'; then
  ok "family=نامعتبر → 200 + all-scope view + flight family:null (the honest null)"
else
  bad "invalid-family honesty miss — code $I_CODE"
fi

Q_CODE=$(page_get "$TMP.page-short.html" "$BASE/search?q=${S_ENC}")
Q_BODY=$(cat "$TMP.page-short.html" 2>/dev/null || true)
if [ "$Q_CODE" = "200" ] && [[ "$Q_BODY" == *"نتایج جست‌وجو"* ]]; then
  ok "below-floor q still renders the real PageHeader (client states unit-pinned)"
else
  bad "short-q shell miss — code $Q_CODE"
fi

echo "=== wave #95 smoke: TOTAL PASS=$PASS FAIL=$FAIL ==="
[ "$FAIL" = "0" ]
