#!/usr/bin/env bash
# Wave #90 live smoke — «ادغام ایده تا اجرا + پاک‌سازی همهٔ داده‌ها + نوتیفیکیشن
# و ربات موبایل» on PRODUCTION (both domains). What can honestly be verified
# from OUTSIDE the Worker:
#   1. health; the documented unauthenticated gates still refuse (401),
#      including the NEW wave-#90 /api/settings/wipe-all-data gate (a
#      destructive endpoint must never answer to a stranger);
#   2. UNAUTHENTICATED: every protected page is edge-protected (307 → /login)
#      — all 21 PROTECTED_PREFIXES members including /focus and /experiments
#      which are redirect stubs now;
#   3. a REAL probe session (register or honest login on the shared backend);
#   4. THE WAVE-#90 CORE — REAL data created by the probe (never demo data):
#      an idea, a project, a task under it and a real financial transaction;
#      then ONE POST /api/settings/wipe-all-data deletes EVERY business family
#      and reports the real per-model counts; the probe then proves the data
#      is REALLY gone (the search for the marker is the honest empty set);
#      a second wipe is the honest zero; a third is the live 429 (the
#      destructive ceiling is 2 wipes/hour PER USER, derived from the audit
#      trail itself — pinned on production, not just in CI);
#   5. the menu consolidation: /experiments → /ideas?tab=experiments and
#      /focus → /tasks?tab=focus redirect EXACTLY (and /focus forwards the
#      deep-link ?taskId=…), every tab URL renders ITS section header, the
#      sidebar carries the 4 groups and NO stale href (wave #90 adds
#      /focus and /experiments to the stale list);
#   6. regression pins: sw.js handlers, merged default tabs, the voice clips
#      of the two demoted pages still ship as tab assets.
# Honest boundaries: the bell trigger fix and the assistant-widget mobile
# offset are client-side behaviors covered by repo tests and manual live
# checks — this smoke verifies the REAL deployed API, routes and SSR HTML.
# A transient 5xx is retried with the documented budget and no criterion is
# retried away — reds are recorded verbatim.
# Usage: bash scripts/smoke-decision-90.sh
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
STAMP_BASE=$(date +%s)
DIX=0
SHORTQ="آ"
TMP=/tmp/smoke90
mkdir -p "$TMP"
# Wave-#91 fixture repair: the probe identity is PER-DOMAIN. The two domains
# share ONE backend database, so a single shared user made domain 2's wipe
# steps hit the SAME user's per-user ceiling that domain 1 had legitimately
# consumed minutes earlier (run 2: domain 2's wipe 429'd with «سقف این
# عملیات ۲ بار در ساعت» while the ceiling itself behaved perfectly). Each
# domain now registers its own probe (distinct stamp + suffix) and exercises
# its own honest ceiling; the per-domain cookie jar prevents session bleed.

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

# gate_code: the unauth-gate probes ride the SAME honest retry budget as
# page_get (ops(92)): the free-plan runtime kills are probabilistic
# (exceededCpu at ~10ms soft line vs ~25-70ms real cost) and the smoke's own
# documented per-criterion retry budget demonstrably absorbs exactly such
# short dips. A REAL regression still lands on its final code and is checked
# verbatim below — nothing is retried away.
gate_code() { # method url
  local method="$1" url="$2" code i
  for i in 1 2 3 4 5 6 7 8; do
    code=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' -X "$method" "$url" || echo 000)
    case "$code" in
      5*|000) echo "  ...retry $i (code $code — documented transient window)" >&2; sleep 15;;
      *) break;;
    esac
  done
  echo "$code"
}

echo "=== v0.24.0 live smoke (wave 90 — menu merge + wipe-all + mobile fixes) on ${#DOMAINS[@]} domains ==="

for BASE in "${DOMAINS[@]}"; do
  LABEL="${BASE#http://}"; LABEL="${LABEL#https://}"
  DIX=$((DIX+1))
  STAMP="${STAMP_BASE}${DIX}"
  EMAIL="probe90-smoke-${STAMP}@probe.focusos.local"
  PASSW="probe90-smoke-${STAMP}k7"
  MARKER="پاک-دود-۹۰-${STAMP}"
  COOKIE_JAR="/tmp/smoke90-d${DIX}.cookies"
  echo "--- $BASE"

  # 1. health — same honest retry budget (ops(92)): a real outage exhausts
  #    all attempts and goes red verbatim; a short kill window is absorbed.
  H=""
  for i in 1 2 3 4 5 6 7 8; do
    H=$(curl -sS --max-time 20 "$BASE/api/health" || true)
    if [[ "$H" == *'"db":"ok"'* ]] && [[ "$H" == *'"rateLimitTable":"ok"'* ]]; then
      break
    fi
    echo "  ...retry $i (health not ok yet — documented transient window)" >&2
    sleep 15
  done
  if [[ "$H" == *'"db":"ok"'* ]] && [[ "$H" == *'"rateLimitTable":"ok"'* ]]; then
    ok "[$LABEL] health: db ok + rateLimitTable ok"
  else
    bad "[$LABEL] health unhealthy: $(echo "$H" | head -c 160)"
  fi

  # 2. documented unauthenticated gates still refuse (401) — the wave-#90
  #    destructive endpoint first: it must NEVER answer to a stranger.
  C=$(gate_code POST "$BASE/api/settings/wipe-all-data")
  check "[$LABEL] /api/settings/wipe-all-data unauth gate (wave 90)" "$C" "401"
  C=$(gate_code GET "$BASE/api/search?q=%D8%A2%D8%B2%D9%85%D9%88%D9%86")
  check "[$LABEL] /api/search unauth gate (#87)" "$C" "401"
  C=$(gate_code GET "$BASE/api/weekly-review/learning")
  check "[$LABEL] /api/weekly-review/learning unauth gate (#83)" "$C" "401"
  C=$(gate_code GET "$BASE/api/pauses")
  check "[$LABEL] /api/pauses unauth gate (#80)" "$C" "401"
  C=$(gate_code GET "$BASE/api/attempts")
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
  #    307 → /login), /focus and /experiments included (they are redirect
  #    stubs now — still protected, never leaking).
  for P in /dashboard /ideas /scoring /projects /experiments /opportunities /tasks /planner /focus /pauses /agent /finance /risks /evidence /decisions /reports /weekly-review /profile /settings /help /search; do
    C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE$P")
    if [ "$C" = "307" ]; then ok "[$LABEL] unauth $P → 307"; else bad "[$LABEL] unauth $P → $C (expected 307)"; fi
  done

  # 5. probe session (register or honest login on the shared backend)
  REG=0
  for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
    REG=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o "$TMP.reg.json" -w '%{http_code}' \
         -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
         -d "{\"name\":\"Probe 90 Smoke\",\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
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

  # 6. THE WAVE-#90 CORE — REAL business data created by the probe, then ONE
  #    click (one POST) wipes it ALL, with the real per-model counts.
  API_POST() { # outfile url json
    local out="$1" url="$2" data="$3" code i
    for i in 1 2 3 4 5 6; do
      code=$(curl -sS --max-time 30 -H "$AUTH" -H 'content-type: application/json' \
           -o "$out" -w '%{http_code}' -X POST "$url" -d "$data" || echo 000)
      case "$code" in
        5*|000) echo "  ...retry $i (code $code — documented transient window)" >&2; sleep 12;;
        *) break;;
      esac
    done
    echo "$code"
  }
  IDEA_CODE=$(API_POST "$TMP.idea.json" "$BASE/api/ideas" \
    "{\"title\":\"ایدهٔ ${MARKER}\",\"description\":\"توضیح واقعی دربارهٔ ${MARKER}\",\"category\":\"دود ۹۰\"}")
  check "[$LABEL] probe created a REAL idea" "$IDEA_CODE" "200"
  PROJ_CODE=$(API_POST "$TMP.proj.json" "$BASE/api/projects" \
    "{\"title\":\"پروژهٔ ${MARKER}\",\"description\":\"پروژهٔ واقعی موج ۹۰\"}")
  check "[$LABEL] probe created a REAL project" "$PROJ_CODE" "200"
  PROJ_ID=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['data']['project']['id'])" "$TMP.proj.json" 2>/dev/null || true)
  TASK_CODE=000
  if [ -n "${PROJ_ID:-}" ]; then
    TASK_CODE=$(API_POST "$TMP.task.json" "$BASE/api/tasks" \
      "{\"title\":\"وظیفهٔ ${MARKER}\",\"projectId\":\"${PROJ_ID}\",\"estimatedMinutes\":25}")
    check "[$LABEL] probe created a REAL task under the project" "$TASK_CODE" "200"
  else
    bad "[$LABEL] project id unreadable — task creation skipped"
  fi
  FIN_CODE=$(API_POST "$TMP.fin.json" "$BASE/api/finance" \
    "{\"type\":\"INCOME\",\"amount\":250000,\"description\":\"تراکنش ${MARKER}\",\"occurredAt\":\"$(date +%Y-%m-%d)\"}")
  check "[$LABEL] probe created a REAL financial transaction" "$FIN_CODE" "200"

  MEnc=$(python3 -c "import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1]))" "$MARKER")

  # The data really exists before the wipe (the search finds the marker).
  S_CODE=$(page_get "$TMP.search-pre.json" "$BASE/api/search?q=${MEnc}")
  S_PRE=$(cat "$TMP.search-pre.json" 2>/dev/null || true)
  if [ "$S_CODE" = "200" ] && python3 -c "
import json,sys
r=json.load(open(sys.argv[1])).get('data',{}).get('results')
sys.exit(0 if isinstance(r,list) and len(r) > 0 else 1)" "$TMP.search-pre.json"; then
    ok "[$LABEL] pre-wipe /api/search finds the REAL marker across families"
  else
    bad "[$LABEL] pre-wipe search found nothing — data missing: $(echo "$S_PRE" | head -c 200)"
  fi

  # ONE wipe call deletes EVERY family, with the REAL counts in the answer.
  WIPE_CODE=$(API_POST "$TMP.wipe.json" "$BASE/api/settings/wipe-all-data" '{}')
  WIPE_BODY=$(cat "$TMP.wipe.json" 2>/dev/null || true)
  if [ "$WIPE_CODE" = "200" ] && [[ "$WIPE_BODY" == *"پاک‌سازی کامل شد"* ]] && python3 -c "
import json,sys
c=json.load(open(sys.argv[1]))['data']['counts']
sys.exit(0 if (c.get('ideas',0) >= 1 and c.get('projects',0) >= 1 and c.get('tasks',0) >= 1 and c.get('financialTransactions',0) >= 1) else 1)" "$TMP.wipe.json"; then
    ok "[$LABEL] wipe-all → 200 + honest message + REAL counts (idea/project/task/finance wiped)"
  else
    bad "[$LABEL] wipe-all miss — code $WIPE_CODE; body: $(echo "$WIPE_BODY" | head -c 240)"
  fi

  # The wipe is REALLY complete: the marker search is the honest empty set.
  E_CODE=$(page_get "$TMP.search-post.json" "$BASE/api/search?q=${MEnc}")
  E_BODY=$(cat "$TMP.search-post.json" 2>/dev/null || true)
  if [ "$E_CODE" = "200" ] && python3 -c "
import json,sys
r=json.load(open(sys.argv[1])).get('data',{}).get('results')
sys.exit(0 if isinstance(r,list) and len(r) == 0 else 1)" "$TMP.search-post.json"; then
    ok "[$LABEL] post-wipe /api/search is the honest empty set"
  else
    bad "[$LABEL] post-wipe search still finds the marker — data survived: $(echo "$E_BODY" | head -c 200)"
  fi

  # A second wipe on the EMPTY workspace is the honest zero (2nd of the 2/hr).
  W2_CODE=$(API_POST "$TMP.wipe2.json" "$BASE/api/settings/wipe-all-data" '{}')
  W2_BODY=$(cat "$TMP.wipe2.json" 2>/dev/null || true)
  if [ "$W2_CODE" = "200" ] && [[ "$W2_BODY" == *"هیچ داده‌ای برای پاک‌سازی وجود نداشت"* ]]; then
    ok "[$LABEL] second wipe is the honest zero (nothing invented)"
  else
    bad "[$LABEL] honest-zero miss — code $W2_CODE; body: $(echo "$W2_BODY" | head -c 200)"
  fi

  # The destructive ceiling is LIVE on production: 2 wipes/hour PER USER
  # (the audit trail is the counter) → the 3rd call is a 429, and the
  # message names the ceiling honestly.
  W3_CODE=$(API_POST "$TMP.wipe3.json" "$BASE/api/settings/wipe-all-data" '{}')
  check "[$LABEL] third wipe inside the hour is rate-limited (429)" "$W3_CODE" "429"

  # 7. THE MENU CONSOLIDATION — the two new redirects are EXACT and the
  #    /focus stub forwards deep-link params (?taskId=…).
  check_page() { # url marker name
    local code body
    code=$(page_get "$TMP.page.html" "$1")
    body=$(cat "$TMP.page.html" 2>/dev/null || true)
    if [ "$code" = "200" ] && [[ "$body" == *"$2"* ]]; then
      ok "[$LABEL] $3 → 200 + «$2»"
    else
      bad "[$LABEL] $3 → code $code; marker «$2» missing"
    fi
  }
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
  check_redirect "/experiments" "/ideas?tab=experiments" "old /experiments (wave 90)"
  check_redirect "/focus"       "/tasks?tab=focus"       "old /focus (wave 90)"
  check_redirect "/focus?taskId=smoke-90" "taskId=smoke-90" "/focus forwards the deep-link ?taskId (wave 90)"
  check_redirect "/scoring"        "/ideas?tab=scoring"      "old /scoring"
  check_redirect "/planner"        "/tasks?tab=plan"         "old /planner"
  check_redirect "/pauses"         "/adaptive?tab=pauses"    "old /pauses"
  check_redirect "/opportunities"  "/finance?tab=opportunities" "old /opportunities"
  check_redirect "/weekly-review"  "/reports?tab=weekly"     "old /weekly-review"
  check_redirect "/decisions"      "/risks?tab=decisions"    "old /decisions"
  check_redirect "/evidence"       "/risks?tab=evidence"     "old /evidence"
  check_redirect "/profile"        "/settings?tab=operational" "old /profile"

  # 8. merged surfaces: 200 + DEFAULT section header (7 pages)
  check_page "$BASE/ideas"    "صندوق ایده‌ها"         "/ideas (default tab)"
  check_page "$BASE/tasks"    "وظایف"                 "/tasks (default tab)"
  check_page "$BASE/adaptive" "اجرا و یادگیری سازگار" "/adaptive (default tab)"
  check_page "$BASE/finance"  "مدیریت مالی"           "/finance (default tab)"
  check_page "$BASE/risks"    "مدیریت ریسک"           "/risks (default tab)"
  check_page "$BASE/reports"  "گزارش‌ها"              "/reports (default tab)"
  check_page "$BASE/settings" "تنظیمات"               "/settings (default tab)"

  # 9. every tab URL renders ITS section header — 10 URLs now (wave #90 adds
  #    /ideas?tab=experiments and /tasks?tab=focus).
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
  check_tab "$BASE/ideas?tab=experiments"        "اعتبارسنجی بازار"      "/ideas?tab=experiments (wave 90)"
  check_tab "$BASE/tasks?tab=plan"               "برنامه روزانه"         "/tasks?tab=plan"
  check_tab "$BASE/tasks?tab=focus"              "تمرکز"                 "/tasks?tab=focus (wave 90)"
  check_tab "$BASE/adaptive?tab=pauses"          "دفتر توقف‌ها"          "/adaptive?tab=pauses"
  check_tab "$BASE/finance?tab=opportunities"    "رادار فرصت‌های درآمدی" "/finance?tab=opportunities"
  check_tab "$BASE/risks?tab=decisions"          "تاریخچه تصمیم‌ها"      "/risks?tab=decisions"
  check_tab "$BASE/risks?tab=evidence"           "مرکز اسناد و شواهد"    "/risks?tab=evidence"
  check_tab "$BASE/reports?tab=weekly"           "بازنگری هفتگی"         "/reports?tab=weekly"
  check_tab "$BASE/settings?tab=operational"     "پروفایل عملیاتی"       "/settings?tab=operational"

  # 10. the demoted pages' voice clips still ship as TAB assets (both packs).
  for A in /audio/guides/experiments.mp3 /audio/guides-farid/experiments.mp3 \
           /audio/guides/focus.mp3 /audio/guides-farid/focus.mp3; do
    C=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$BASE$A")
    check "[$LABEL] shipped clip $A" "$C" "200"
  done

  # 11. the sidebar HTML carries the CONSOLIDATED groups (4 headers) and NO
  #     stale href — wave #90 adds /focus and /experiments to the stale list.
  SIDEBAR_OK=0
  code=$(page_get "$TMP.page.html" "$BASE/dashboard")
  body=$(cat "$TMP.page.html" 2>/dev/null || true)
  for LBL in "خانه" "ایده تا اجرا" "درآمد و ریسک" "پایش و حساب"; do
    [[ "$body" == *"$LBL"* ]] && SIDEBAR_OK=$((SIDEBAR_OK+1))
  done
  check "[$LABEL] sidebar carries all 4 consolidated group headers" "$SIDEBAR_OK" "4"
  for HREF in "/scoring\"" "/planner\"" "/pauses\"" "/opportunities\"" "/weekly-review\"" "/decisions\"" "/evidence\"" "/profile\"" "/focus\"" "/experiments\""; do
    if [[ "$body" == *"href=$HREF"* ]]; then bad "[$LABEL] stale nav href $HREF still in sidebar"; fi
  done
  ok "[$LABEL] no stale pre-consolidation href in the rendered sidebar (wave-90 list)"

  echo "  [$LABEL] subtotal: PASS=$PASS FAIL=$FAIL"
done

echo "=== wave #90 smoke: TOTAL PASS=$PASS FAIL=$FAIL ==="
[ "$FAIL" = "0" ] && echo "ALL GREEN" || echo "REDS RECORDED VERBATIM (never retried away)"
[ "$FAIL" = "0" ] && exit 0 || exit 1
