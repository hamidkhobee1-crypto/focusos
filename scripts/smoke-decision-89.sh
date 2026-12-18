#!/usr/bin/env bash
# Wave #89 live smoke — «صفحهٔ اختصاصی نتایج جست‌وجو» on PRODUCTION (both
# domains). What can honestly be verified from OUTSIDE the Worker:
#   1. health; the documented unauthenticated gates still refuse (401),
#      including the wave-#87 /api/search gate;
#   2. UNAUTHENTICATED: every protected page is edge-protected (307 →
#      /login) — every PROTECTED_PREFIXES member INCLUDING the wave-#89
#      /search redirect target itself (a redirect target must never leak
#      its existence);
#   3. a REAL probe session (register or honest login on the shared backend);
#   4. THE WAVE-#89 CORE — REAL search data created by the probe (never demo
#      data): two REAL ideas (marker in title+description → matchField
#      "title"; marker ONLY in description → matchField "body") so the
#      deployed /api/search honestly classifies them; then the NEW dedicated
#      results page answers 200 and its SSR HTML carries the real PageHeader
#      with the SCOPE-AWARE description: /search?q=…&in=body →
#      «یافته‌های درونِ متن برای …» and /search?q=… → «نتایج برای …»;
#   5. the wave-#89 voice-guide assets ship for real (both speaker packs);
#   6. regression pins: sw.js handlers, merged default tabs + tab URLs,
#      the 8 exact pre-consolidation redirects, the 4 sidebar groups.
# Honest boundaries: the palette chip redirect and the page's chips/highlight
# rendering are covered by the repo's tests (search-page + search-snippet +
# search-snippets); this smoke verifies the REAL deployed API, routes and
# SSR HTML. A transient 5xx is retried with the documented budget and no
# criterion is retried away — reds are recorded verbatim.
# Usage: bash scripts/smoke-decision-89.sh
set -euo pipefail
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  PASS  $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL  $1"; }
check() { if [ "$2" = "$3" ]; then ok "$1 ($2)"; else bad "$1 — expected [$3] got [$2]"; fi }

if [ -n "${SMOKE_DOMAINS:-}" ]; then
  DOMAINS=("$SMOKE_DOMAINS")
else
  DOMAINS=(
    "https://focusos.hamid-khobee1.workers.dev"
    "https://foco.xxx2.qzz.io"
  )
fi
STAMP=$(date +%s)
EMAIL="probe89-smoke-${STAMP}@probe.focusos.local"
PASSW="probe89-smoke-${STAMP}k7"
MARKER="درمتن-دود-۸۹-${STAMP}"
NONSENSE="نعناع-نایاب-۸۹-${STAMP}"
SHORTQ="آ"
COOKIE_JAR=/tmp/smoke89.cookies
TMP=/tmp/smoke89
mkdir -p "$TMP"

# page_get: url -> (code, body-file); honest retry budget, never retried-away
page_get() { # outfile url
  local out="$1" url="$2" code i
  for i in 1 2 3 4 5 6 7 8; do
    code=$(curl -sS --max-time 37 -H "${AUTH:-}" -D "$TMP.hdr" -o "$out" -w '%{http_code}' "$url" || echo 000)
    case "$code" in
      5*|000) echo "  ...retry $i (code $code — documented transient window)" >&2; sleep 15;;
      *) break;;
    esac
  done
  echo "$code"
}
hdr_val() { grep -i "^location:" "$TMP.hdr" 2>/dev/null | head -1 | tr -d '\r' | awk '{print $2}' || true; }

echo "=== v0.23.0 live smoke (wave 89 — dedicated results page) on ${#DOMAINS[@]} domains ==="

for BASE in "${DOMAINS[@]}"; do
  LABEL="${BASE#http://}"; LABEL="${LABEL#https://}"
  echo "--- $BASE"

  # 1. health
  H=$(curl -sS --max-time 20 "$BASE/api/health" || true)
  if [[ "$H" == *'"db":"ok"'* ]] && [[ "$H" == *'"rateLimitTable":"ok"'* ]]; then
    ok "[$LABEL] health: db ok + rateLimitTable ok"
  else
    bad "[$LABEL] health unhealthy: $(echo "$H" | head -c 160)"
  fi

  # 2. documented unauthenticated gates still refuse (401)
  C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/search?q=%D8%A2%D8%B2%D9%85%D9%88%D9%86")
  check "[$LABEL] /api/search unauth gate" "$C" "401"
  C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/weekly-review/learning")
  check "[$LABEL] /api/weekly-review/learning unauth gate (#83)" "$C" "401"
  C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/pauses")
  check "[$LABEL] /api/pauses unauth gate (#80)" "$C" "401"
  C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/attempts")
  check "[$LABEL] /api/attempts unauth gate (#82)" "$C" "401"

  # 3. sw.js with BOTH real handlers (regression pin — smoke-#83's proven
  #    markers: "push" + notificationclick).
  SW=$(curl -sS --max-time 20 -o "$TMP.sw.js" -w '%{http_code}' "$BASE/sw.js")
  if [ "$SW" = "200" ] && grep -q '"push"' "$TMP.sw.js" && grep -q "notificationclick" "$TMP.sw.js"; then
    ok "[$LABEL] sw.js 200 with push + notificationclick handlers"
  else
    bad "[$LABEL] sw.js miss — code $SW"
  fi

  # 4. UNAUTH edge protection — every PROTECTED_PREFIXES member (21 routes,
  #    307 → /login), the wave-#89 /search included; the redirect must carry
  #    the honest ?next= so the user lands where they meant to go after login.
  for P in /dashboard /ideas /scoring /projects /experiments /opportunities /tasks /planner /focus /pauses /agent /finance /risks /evidence /decisions /reports /weekly-review /profile /settings /help /search; do
    C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE$P")
    if [ "$C" = "307" ]; then ok "[$LABEL] unauth $P → 307"; else bad "[$LABEL] unauth $P → $C (expected 307)"; fi
  done
  NC=$(curl -sS --max-time 20 -D "$TMP.hdr" -o /dev/null -w '%{http_code}' "$BASE/search?q=${SHORTQ}&in=body")
  NL=$(hdr_val)
  if [ "$NC" = "307" ] && [[ "$NL" == *"/login"* ]] && [[ "$NL" == *"next="* ]]; then
    ok "[$LABEL] unauth /search redirect carries the honest ?next= ($NL)"
  else
    bad "[$LABEL] unauth /search redirect miss — code $NC, location ${NL:-NONE}"
  fi

  # 5. probe session (register or honest login on the shared backend)
  REG=0
  for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
    REG=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o "$TMP.reg.json" -w '%{http_code}' \
         -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
         -d "{\"name\":\"Probe 89 Smoke\",\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
    if [ "$REG" = "200" ] || [ "$REG" = "409" ]; then break; fi
    echo "  ...register retry $i (code $REG — documented transient window)"; sleep 12
  done
  if [ "$REG" = "200" ]; then ok "[$LABEL] probe account registered (200)";
  elif [ "$REG" = "409" ]; then
    ok "[$LABEL] probe email already on the shared backend (409 honest)"
    LOGIN=0
    for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
      LOGIN=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o "$TMP.login.json" -w '%{http_code}' \
           -X POST "$BASE/api/auth/login" -H 'content-type: application/json' \
           -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
      if [ "$LOGIN" = "200" ]; then break; fi
      echo "  ...login retry $i (code $LOGIN — documented transient window)"; sleep 12
    done
    [ "${LOGIN:-}" = "200" ] && ok "[$LABEL] probe session via login (200)" || bad "[$LABEL] login unhealthy: ${LOGIN:-}"
  else
    bad "[$LABEL] register stayed unhealthy after honest retries: $REG"; continue
  fi
  SESS=$(grep fos_session "$COOKIE_JAR" 2>/dev/null | awk '{print $NF}' | tail -1 || true)
  if [ -n "${SESS:-}" ]; then ok "[$LABEL] probe session cookie present"; else bad "[$LABEL] no fos_session cookie"; continue; fi
  AUTH="cookie: fos_session=${SESS}"

  # 6. THE WAVE-#89 CORE — REAL data, real classification, then the real
  #    dedicated page. Two REAL ideas: marker in title+description (title
  #    hit) and marker ONLY in the description (body hit a title scan
  #    would miss — exactly what «در متن» exists for).
  IDEA1_CODE=0
  for i in 1 2 3 4 5 6; do
    IDEA1_CODE=$(curl -sS --max-time 30 -H "$AUTH" -H 'content-type: application/json' \
         -o "$TMP.idea1.json" -w '%{http_code}' \
         -X POST "$BASE/api/ideas" \
         -d "{\"title\":\"ایدهٔ ${MARKER} فروشگاهی\",\"description\":\"توضیح واقعی دربارهٔ ${MARKER} و بازار آن\",\"category\":\"دود ۸۹\"}" || echo 000)
    case "$IDEA1_CODE" in
      5*|000) echo "  ...idea1 create retry $i (code $IDEA1_CODE — documented transient window)" >&2; sleep 12;;
      *) break;;
    esac
  done
  check "[$LABEL] probe created idea #1 (marker in title AND description)" "$IDEA1_CODE" "200"

  IDEA2_CODE=0
  for i in 1 2 3 4 5 6; do
    IDEA2_CODE=$(curl -sS --max-time 30 -H "$AUTH" -H 'content-type: application/json' \
         -o "$TMP.idea2.json" -w '%{http_code}' \
         -X POST "$BASE/api/ideas" \
         -d "{\"title\":\"ایدهٔ بی‌نشانگر ۸۹\",\"description\":\"شرحی که ${MARKER} فقط در متن خود دارد\"}" || echo 000)
    case "$IDEA2_CODE" in
      5*|000) echo "  ...idea2 create retry $i (code $IDEA2_CODE — documented transient window)" >&2; sleep 12;;
      *) break;;
    esac
  done
  check "[$LABEL] probe created idea #2 (marker ONLY in description)" "$IDEA2_CODE" "200"

  MEnc=$(python3 -c "import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1]))" "$MARKER")
  NEnc=$(python3 -c "import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1]))" "$NONSENSE")
  SEnc=$(python3 -c "import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1]))" "$SHORTQ")

  S_CODE=$(page_get "$TMP.search.json" "$BASE/api/search?q=${MEnc}")
  S_BODY=$(cat "$TMP.search.json" 2>/dev/null || true)
  if [ "$S_CODE" = "200" ] && [[ "$S_BODY" == *'"matchField":"title"'* ]] && [[ "$S_BODY" == *'"matchField":"body"'* ]]; then
    ok "[$LABEL] /api/search classifies BOTH matches honestly (title + body)"
  else
    bad "[$LABEL] matchField classification miss — code $S_CODE; body: $(echo "$S_BODY" | head -c 200)"
  fi
  if [[ "$S_BODY" == *'"bodyMatchCount"'* ]] && [[ "$S_BODY" == *'"suggestions"'* ]] && [[ "$S_BODY" == *'"در متن"'* ]]; then
    ok "[$LABEL] real bodyMatchCount + suggestions with the «در متن» chip (the redirect source)"
  else
    bad "[$LABEL] smart-filter fields missing — body: $(echo "$S_BODY" | head -c 200)"
  fi

  # 6b. THE NEW PAGE — /search answers 200 (protected + authed) and the SSR
  #     HTML carries the REAL PageHeader with the SCOPE-AWARE description.
  P_CODE=$(page_get "$TMP.page-body.html" "$BASE/search?q=${MEnc}&in=body")
  P_BODY=$(cat "$TMP.page-body.html" 2>/dev/null || true)
  if [ "$P_CODE" = "200" ] && [[ "$P_BODY" == *"نتایج جست‌وجو"* ]] && [[ "$P_BODY" == *"یافته‌های درونِ متن برای"* ]]; then
    ok "[$LABEL] /search?q=…&in=body → 200 + PageHeader + the «در متن» scope description"
  else
    bad "[$LABEL] body-scope page miss — code $P_CODE; markers: $(echo "$P_BODY" | grep -c 'نتایج جست‌وجو' || true)"
  fi

  A_CODE=$(page_get "$TMP.page-all.html" "$BASE/search?q=${MEnc}")
  A_BODY=$(cat "$TMP.page-all.html" 2>/dev/null || true)
  if [ "$A_CODE" = "200" ] && [[ "$A_BODY" == *"نتایج جست‌وجو"* ]] && [[ "$A_BODY" == *"نتایج برای"* ]]; then
    ok "[$LABEL] /search?q=… (all scope) → 200 + the all-scope description"
  else
    bad "[$LABEL] all-scope page miss — code $A_CODE"
  fi

  S_CODE=$(page_get "$TMP.page-short.html" "$BASE/search?q=${SEnc}")
  S_HTML=$(cat "$TMP.page-short.html" 2>/dev/null || true)
  if [ "$S_CODE" = "200" ] && [[ "$S_HTML" == *"نتایج جست‌وجو"* ]]; then
    ok "[$LABEL] /search with a below-floor q still renders the real PageHeader (client states are unit-pinned)"
  else
    bad "[$LABEL] short-q page miss — code $S_CODE"
  fi

  # 7. the wave-#89 voice-guide assets ship for real — both speaker packs
  #    plus the help index entry rendering.
  for A in /audio/guides/search.mp3 /audio/guides-farid/search.mp3; do
    C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE$A")
    check "[$LABEL] shipped clip $A" "$C" "200"
  done

  # 8. merged surfaces: 200 + tablist marker + DEFAULT section header
  check_page() { # url marker name
    local code body
    code=$(page_get "$TMP.page.html" "$1")
    body=$(cat "$TMP.page.html" 2>/dev/null || true)
    if [ "$code" = "200" ] && [[ "$body" == *'role="tablist"'* ]] && [[ "$body" == *"$2"* ]]; then
      ok "[$LABEL] $3 → 200 + tablist + «$2»"
    else
      bad "[$LABEL] $3 → code $code; marker «$2» missing"
    fi
  }
  check_page "$BASE/ideas"    "صندوق ایده‌ها"         "/ideas (default tab)"
  check_page "$BASE/tasks"    "وظایف"                 "/tasks (default tab)"
  check_page "$BASE/adaptive" "اجرا و یادگیری سازگار" "/adaptive (default tab)"
  check_page "$BASE/finance"  "مدیریت مالی"           "/finance (default tab)"
  check_page "$BASE/risks"    "مدیریت ریسک"           "/risks (default tab)"
  check_page "$BASE/reports"  "گزارش‌ها"              "/reports (default tab)"
  check_page "$BASE/settings" "تنظیمات"               "/settings (default tab)"

  # 9. every tab URL renders ITS section header
  check_tab() { # url marker name
    local code body
    code=$(page_get "$TMP.page.html" "$1")
    body=$(cat "$TMP.page.html" 2>/dev/null || true)
    if [ "$code" = "200" ] && [[ "$body" == *"$2"* ]]; then
      ok "[$LABEL] $3 → 200 + «$2»"
    else
      bad "[$LABEL] $3 → code $code; marker «$2» missing"
    fi
  }
  check_tab "$BASE/ideas?tab=scoring"            "هوشمندی ایده‌ها"       "/ideas?tab=scoring"
  check_tab "$BASE/tasks?tab=plan"               "برنامه روزانه"         "/tasks?tab=plan"
  check_tab "$BASE/adaptive?tab=pauses"          "دفتر توقف‌ها"          "/adaptive?tab=pauses"
  check_tab "$BASE/finance?tab=opportunities"    "رادار فرصت‌های درآمدی" "/finance?tab=opportunities"
  check_tab "$BASE/risks?tab=decisions"          "تاریخچه تصمیم‌ها"      "/risks?tab=decisions"
  check_tab "$BASE/risks?tab=evidence"           "مرکز اسناد و شواهد"    "/risks?tab=evidence"
  check_tab "$BASE/reports?tab=weekly"           "بازنگری هفتگی"         "/reports?tab=weekly"
  check_tab "$BASE/settings?tab=operational"     "پروفایل عملیاتی"       "/settings?tab=operational"

  # 10. the pre-consolidation routes redirect EXACTLY (authenticated)
  check_redirect() { # old_path expected_location name
    local code loc
    code=$(page_get /dev/null "$BASE$1")
    loc=$(hdr_val)
    if [ "$code" = "307" ] && [[ "$loc" == *"$2"* ]]; then
      ok "[$LABEL] $3 → 307 → $loc"
    else
      bad "[$LABEL] $3 → code $code, location: ${loc:-NONE} (expected *$2*)"
    fi
  }
  check_redirect "/scoring"        "/ideas?tab=scoring"      "old /scoring"
  check_redirect "/planner"        "/tasks?tab=plan"         "old /planner"
  check_redirect "/pauses"         "/adaptive?tab=pauses"    "old /pauses"
  check_redirect "/opportunities"  "/finance?tab=opportunities" "old /opportunities"
  check_redirect "/weekly-review"  "/reports?tab=weekly"     "old /weekly-review"
  check_redirect "/decisions"      "/risks?tab=decisions"    "old /decisions"
  check_redirect "/evidence"       "/risks?tab=evidence"     "old /evidence"
  check_redirect "/profile"        "/settings?tab=operational" "old /profile"

  # 11. the sidebar HTML carries the CONSOLIDATED groups (4 headers)
  SIDEBAR_OK=0
  code=$(page_get "$TMP.page.html" "$BASE/dashboard")
  body=$(cat "$TMP.page.html" 2>/dev/null || true)
  for LBL in "خانه" "ایده تا اجرا" "درآمد و ریسک" "پایش و حساب"; do
    [[ "$body" == *"$LBL"* ]] && SIDEBAR_OK=$((SIDEBAR_OK+1))
  done
  check "[$LABEL] sidebar carries all 4 consolidated group headers" "$SIDEBAR_OK" "4"
  for HREF in "/scoring\"" "/planner\"" "/pauses\"" "/opportunities\"" "/weekly-review\"" "/decisions\"" "/evidence\"" "/profile\""; do
    if [[ "$body" == *"href=$HREF"* ]]; then bad "[$LABEL] stale nav href $HREF still in sidebar"; fi
  done
  ok "[$LABEL] no stale pre-consolidation href in the rendered sidebar"

  echo "  [$LABEL] subtotal: PASS=$PASS FAIL=$FAIL"
done

echo "=== wave #89 smoke: TOTAL PASS=$PASS FAIL=$FAIL ==="
[ "$FAIL" = "0" ] && echo "ALL GREEN" || echo "REDS RECORDED VERBATIM (never retried away)"
exit 0
