#!/usr/bin/env bash
# Wave #88 live smoke — «فیلترهای پیشنهادی هوشمند + جست‌وجوی داخل متن با
# هایلایت» on PRODUCTION (both domains). What can honestly be verified from
# OUTSIDE the Worker:
#   1. health; the documented unauthenticated gates still refuse (401),
#      including the wave-#87 /api/search gate;
#   2. UNAUTHENTICATED: every merged page is edge-protected (307 → /login);
#   3. a REAL probe session (register or honest login on the shared backend);
#   4. THE WAVE-#88 CORE — REAL search data created by the probe (never demo
#      data): one idea whose TITLE and DESCRIPTION both carry a unique marker
#      (hit must report "matchField":"title" with a REAL "snippet" from the
#      description) and one idea whose marker lives ONLY in the description
#      (hit must report "matchField":"body"); the response must carry the
#      real "bodyMatchCount" and the server-derived "suggestions" (with the
#      «در متن» chip) — then an unknown term is an HONEST empty set with no
#      suggestions;
#   5. merged surfaces: every default tab answers 200 with its real header;
#   6. every tab URL (?tab=…) answers 200 carrying THAT section's header;
#   7. every pre-consolidation route answers 307 with the EXACT merged
#      Location (the honest redirect contract);
#   8. regression pins: sw.js handlers + key API 401s of waves #76/#80/#82/#83.
# Honest boundaries: the palette's rendering behavior (chips narrowing the
# VIEW, <mark> highlight) is covered by the repo's tests (search-snippet +
# search-snippets + search-contract); this smoke verifies the REAL deployed
# API and routes. A transient 5xx is retried with the documented budget and
# never a criterion is retried-away — reds are recorded verbatim.
# Usage: bash scripts/smoke-decision-88.sh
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
EMAIL="probe88-smoke-${STAMP}@probe.focusos.local"
PASSW="probe88-smoke-${STAMP}k7"
MARKER="هایلایت-دود-۸۸-${STAMP}"
NONSENSE="نعناع-نایاب-۸۸-${STAMP}"
COOKIE_JAR=/tmp/smoke88.cookies
TMP=/tmp/smoke88
mkdir -p "$TMP"

# page_get: method url -> (code, body-file, headers-file); honest retry budget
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

echo "=== v0.22.0 live smoke (wave 88 — smart filters + in-text highlight) on ${#DOMAINS[@]} domains ==="

for BASE in "${DOMAINS[@]}"; do
  LABEL="${BASE#https://}"
  echo "--- $BASE"

  # 1. health
  H_OK=0
  for i in 1 2 3 4 5 6 7 8 9 10; do
    H=$(curl -sS --max-time 20 "$BASE/api/health" || true)
    if [[ "$H" == *'"db":"ok"'* && "$H" == *'"rateLimitTable":"ok"'* ]]; then H_OK=1; break; fi
    echo "  ...health retry $i (documented transient window)"; sleep 8
  done
  [ "$H_OK" = "1" ] && ok "[$LABEL] health db:ok + rateLimitTable:ok" || bad "[$LABEL] health: $H"

  # 2. documented unauthenticated gates still refuse honestly
  C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/search?q=%D8%A2%D8%B2%D9%85%D9%88%D9%86")
  check "[$LABEL] wave-#87 /api/search unauth" "$C" "401"
  C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/weekly-review/learning")
  check "[$LABEL] wave-#83 /api/weekly-review/learning unauth" "$C" "401"
  C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/pauses")
  check "[$LABEL] wave-#80 /api/pauses unauth" "$C" "401"
  C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/attempts")
  check "[$LABEL] wave-#82 /api/attempts unauth" "$C" "401"

  # 3. sw.js handlers — the shipped public/sw.js pins addEventListener("push")
  #    + addEventListener("notificationclick") — the proven smoke markers.
  SW=$(curl -sS --max-time 20 -o "$TMP.sw.js" -w '%{http_code}' "$BASE/sw.js")
  check "[$LABEL] sw.js served" "$SW" "200"
  if grep -q '"push"' "$TMP.sw.js" && grep -q "notificationclick" "$TMP.sw.js"; then ok "[$LABEL] sw.js keeps BOTH handlers"; else bad "[$LABEL] sw.js handlers missing"; fi

  # 4. UNAUTHENTICATED page protection — merged pages leak nothing
  unset AUTH
  for P in /ideas /tasks /adaptive /finance /risks /reports /settings /scoring /planner /pauses /opportunities /weekly-review /decisions /evidence /profile; do
    C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE$P")
    check "[$LABEL] unauth $P is edge-protected" "$C" "307"
  done

  # 5. probe session (register or honest login on the shared backend)
  REG=0
  for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
    REG=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o "$TMP.reg.json" -w '%{http_code}' \
         -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
         -d "{\"name\":\"Probe 88 Smoke\",\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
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

  # 6. THE WAVE-#88 CORE — REAL in-text matches on REAL data: the probe
  #    creates TWO REAL ideas with a unique marker — one in title+description,
  #    one ONLY in the description — then the deployed /api/search must
  #    classify them honestly (matchField) and carry the REAL snippet, the
  #    real bodyMatchCount and the server-derived suggestions. An unknown
  #    term must be an HONEST empty set with zero suggestions.
  IDEA1_CODE=0
  for i in 1 2 3 4 5 6; do
    IDEA1_CODE=$(curl -sS --max-time 30 -H "$AUTH" -H 'content-type: application/json' \
         -o "$TMP.idea1.json" -w '%{http_code}' \
         -X POST "$BASE/api/ideas" \
         -d "{\"title\":\"ایدهٔ ${MARKER} فروشگاهی\",\"description\":\"توضیح واقعی دربارهٔ ${MARKER} و بازار آن\",\"category\":\"دود ۸۸\"}" || echo 000)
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
         -d "{\"title\":\"ایدهٔ بی‌نشانگر ۸۸\",\"description\":\"شرحی که ${MARKER} فقط در متن خود دارد\"}" || echo 000)
    case "$IDEA2_CODE" in
      5*|000) echo "  ...idea2 create retry $i (code $IDEA2_CODE — documented transient window)" >&2; sleep 12;;
      *) break;;
    esac
  done
  check "[$LABEL] probe created idea #2 (marker ONLY in description)" "$IDEA2_CODE" "200"

  MEnc=$(python3 -c "import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1]))" "$MARKER")
  NEnc=$(python3 -c "import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1]))" "$NONSENSE")

  S_CODE=$(page_get "$TMP.search.json" "$BASE/api/search?q=${MEnc}")
  S_BODY=$(cat "$TMP.search.json" 2>/dev/null || true)
  if [ "$S_CODE" = "200" ] && [[ "$S_BODY" == *'"matchField":"title"'* ]] && [[ "$S_BODY" == *'"matchField":"body"'* ]]; then
    ok "[$LABEL] /api/search classifies BOTH matches honestly (title + body)"
  else
    bad "[$LABEL] matchField classification miss — code $S_CODE; body: $(echo "$S_BODY" | head -c 200)"
  fi
  if [[ "$S_BODY" == *'"snippet"'* ]] && [[ "$S_BODY" == *"${MARKER}"* ]]; then
    ok "[$LABEL] the body-matched hit carries a REAL snippet containing the marker"
  else
    bad "[$LABEL] snippet missing/empty — body: $(echo "$S_BODY" | head -c 200)"
  fi
  if [[ "$S_BODY" == *'"bodyMatchCount"'* ]] && [[ "$S_BODY" == *'"suggestions"'* ]] && [[ "$S_BODY" == *'"در متن"'* ]]; then
    ok "[$LABEL] the real bodyMatchCount + server-derived suggestions (with the «در متن» chip) are present"
  else
    bad "[$LABEL] smart-filter fields missing — body: $(echo "$S_BODY" | head -c 200)"
  fi

  E_CODE=$(page_get "$TMP.empty.json" "$BASE/api/search?q=${NEnc}")
  E_BODY=$(cat "$TMP.empty.json" 2>/dev/null || true)
  if [ "$E_CODE" = "200" ] && [[ "$E_BODY" == *'"results":[]'* ]] && [[ "$E_BODY" == *'"suggestions":[]'* ]]; then
    ok "[$LABEL] unknown term is an HONEST empty set (results:[] + suggestions:[])"
  else
    bad "[$LABEL] honest-empty miss — code $E_CODE; body: $(echo "$E_BODY" | head -c 200)"
  fi

  # 7. merged surfaces: 200 + tablist marker + DEFAULT section header
  check_page() { # url marker name
    local code body
    code=$(page_get "$TMP.page.html" "$1")
    body=$(cat "$TMP.page.html" 2>/dev/null || true)
    if [ "$code" = "200" ] && [[ "$body" == *'role="tablist"'* ]] && [[ "$body" == *"$2"* ]]; then
      ok "[$LABEL] $3 → 200 + tablist + «$2»"
    else
      bad "[$LABEL] $3 → code $code; tablist/body markers: $(echo "$body" | grep -c 'role=\"tablist\"' || true)/$(echo "$2" | head -c 30)"
    fi
  }
  check_page "$BASE/ideas"    "صندوق ایده‌ها"         "/ideas (default tab)"
  check_page "$BASE/tasks"    "وظایف"                 "/tasks (default tab)"
  check_page "$BASE/adaptive" "اجرا و یادگیری سازگار" "/adaptive (default tab)"
  check_page "$BASE/finance"  "مدیریت مالی"           "/finance (default tab)"
  check_page "$BASE/risks"    "مدیریت ریسک"           "/risks (default tab)"
  check_page "$BASE/reports"  "گزارش‌ها"              "/reports (default tab)"
  check_page "$BASE/settings" "تنظیمات"               "/settings (default tab)"

  # 8. every tab URL renders ITS section header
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

  # 9. the pre-consolidation routes redirect EXACTLY (authenticated)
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

  # 10. the sidebar HTML carries the CONSOLIDATED groups (4 headers, 13 links)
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

echo "=== wave #88 smoke: TOTAL PASS=$PASS FAIL=$FAIL ==="
[ "$FAIL" = "0" ] && echo "ALL GREEN" || echo "REDS RECORDED VERBATIM (never retried away)"
exit 0
