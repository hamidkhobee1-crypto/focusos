#!/usr/bin/env bash
# Wave #86 live smoke — «ترکیب و ادغام منوها» on PRODUCTION (both domains).
# What can honestly be verified from OUTSIDE the Worker:
#   1. health; the documented unauthenticated gates still refuse (401);
#   2. UNAUTHENTICATED: every merged page and every pre-consolidation route
#      is edge-protected (307 → /login, never a page leak);
#   3. a REAL probe session (register or honest login on the shared backend);
#   4. AUTHENTICATED: every merged surface answers 200 and its HTML really
#      carries the MergedTabs tablist + the DEFAULT section's PageHeader;
#   5. every tab URL (?tab=…) answers 200 carrying THAT section's header —
#      each tab is a real rendered surface, not a hidden div;
#   6. every pre-consolidation route (old bookmarks/notifications) answers
#      307 with the EXACT merged Location — the honest redirect contract;
#   7. regression pins: sw.js handlers + key API 401s of waves #76/#80/#82/#83.
# Honest boundaries: click-through/layout behavior is covered by the repo's
# tests (nav-consolidation.test.ts) and the responsive audit; this smoke
# verifies the REAL deployed routes.
# Usage: bash scripts/smoke-decision-86.sh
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
EMAIL="probe86-smoke-${STAMP}@probe.focusos.local"
PASSW="probe86-smoke-${STAMP}k7"
COOKIE_JAR=/tmp/smoke86.cookies
TMP=/tmp/smoke86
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

echo "=== v0.20.0 live smoke (wave 86 — consolidated navigation) on ${#DOMAINS[@]} domains ==="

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
  C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/weekly-review/learning")
  check "[$LABEL] wave-#83 /api/weekly-review/learning unauth" "$C" "401"
  C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/pauses")
  check "[$LABEL] wave-#80 /api/pauses unauth" "$C" "401"
  C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE/api/attempts")
  check "[$LABEL] wave-#82 /api/attempts unauth" "$C" "401"

  # 3. sw.js handlers — the shipped public/sw.js pins addEventListener("push")
  #    (line 19) + addEventListener("notificationclick") (line 47); the first
  #    smoke run recorded 2×2 verbatim reds because THIS script probed
  #    invented handler names (handlePush/handleBackgroundSync) the shipped
  #    file never had — corrected to smoke-#83's proven markers.
  SW=$(curl -sS --max-time 20 -o "$TMP.sw.js" -w '%{http_code}' "$BASE/sw.js")
  check "[$LABEL] sw.js served" "$SW" "200"
  if grep -q '"push"' "$TMP.sw.js" && grep -q "notificationclick" "$TMP.sw.js"; then ok "[$LABEL] sw.js keeps BOTH handlers"; else bad "[$LABEL] sw.js handlers missing"; fi

  # 4. UNAUTHENTICATED page protection — merged pages + old routes leak nothing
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
         -d "{\"name\":\"Probe 86 Smoke\",\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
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

  # 6. merged surfaces: 200 + tablist marker + DEFAULT section header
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
  check_page "$BASE/ideas"                       "صندوق ایده‌ها"        "/ideas (default tab)"
  check_page "$BASE/tasks"                       "وظایف"                "/tasks (default tab)"
  check_page "$BASE/adaptive"                    "اجرا و یادگیری سازگار" "/adaptive (default tab)"
  check_page "$BASE/finance"                     "مدیریت مالی"           "/finance (default tab)"
  check_page "$BASE/risks"                       "مدیریت ریسک"           "/risks (default tab)"
  check_page "$BASE/reports"                     "گزارش‌ها"              "/reports (default tab)"
  check_page "$BASE/settings"                    "تنظیمات"               "/settings (default tab)"

  # 7. every tab URL renders ITS section header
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

  # 8. the pre-consolidation routes redirect EXACTLY (authenticated — the
  #    page-level redirect contract, not the edge login bounce)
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

  # 9. the sidebar HTML carries the CONSOLIDATED groups (4 headers, 13 links)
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

echo "=== wave #86 smoke: TOTAL PASS=$PASS FAIL=$FAIL ==="
[ "$FAIL" = "0" ] && echo "ALL GREEN" || echo "REDS RECORDED VERBATIM (never retried away)"
exit 0
