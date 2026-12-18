#!/usr/bin/env bash
# Wave #85 live smoke — «ارز را ریال نگذار تومان باشد» + «پروفایل کاربر …
# حرفه‌ای‌تر باشد و ذخیره گردد» on PRODUCTION (both domains). What can
# honestly be verified from OUTSIDE the Worker:
#   1. health; the settings route refuses unauthenticated calls (401) and
#      the factory reset refuses unauthenticated calls (401);
#   2. a REAL probe session: a FRESH account's settings row reads currency
#      TOMAN — the new schema default is live on the real database;
#   3. a REAL transaction lands with currency TOMAN (the new ledger
#      default) — amount 250000 stays 250000 (no conversion on new rows);
#   4. the currency preference is REALLY tunable (PATCH USD → read USD →
#      PATCH TOMAN → read TOMAN) — never a fake constant;
#   5. the profile save path is REALLY persistent (PATCH with
#      markProfileComplete → skills + budgetCap + profileCompletedAt read
#      back verbatim from the database);
#   6. factory reset returns currency to TOMAN (the new factory default),
#      wipes the profile fields honestly, and the REAL business row (the
#      transaction) SURVIVES — no delete call exists (pinned in tests,
#      witnessed here live);
#   7. SSR page checks: /settings carries the unified profile section and
#      /help carries the wave-#84 journey map (regression).
# Honest boundaries: the exact conversion arithmetic is covered by the
# integration suite (tests/integration/currency-toman.test.ts) running the
# shipped migration SQL; this smoke witnesses the LIVE defaults and gates.
# Usage: bash scripts/smoke-decision-85.sh
set -uo pipefail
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
EMAIL="probe85-smoke-${STAMP}@probe.focusos.local"
PASSW="probe85-smoke-${STAMP}k7"
COOKIE_JAR=/tmp/smoke85.cookies
TMP=/tmp/smoke85
mkdir -p "$TMP"

api_retry() { # outfile method url [data]
  local out="$1" method="$2" url="$3" data="${4:-}"
  local code i
  local args=(-sS --max-time 37 -H "${AUTH:-}" -H 'content-type: application/json' -o "$out" -w '%{http_code}' -X "$method" "$url")
  if [ -n "$data" ]; then args+=(-d "$data"); fi
  for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
    code=$(curl "${args[@]}" || echo 000)
    case "$code" in
      5*|000) echo "  ...retry $i (code $code — documented transient window)" >&2; sleep 15;;
      *) break;;
    esac
  done
  echo "$code"
}

json_val() { node -e "
  const v = JSON.parse(require('fs').readFileSync('$1','utf8'));
  const s = v.data ?? v;
  const path = '$2'.split('.');
  let cur = s;
  for (const p of path) { cur = cur?.[Array.isArray(cur) ? Number(p) : p]; }
  if (cur === undefined) { console.log('UNDEFINED'); }
  else if (typeof cur === 'object') { console.log(JSON.stringify(cur)); }
  else { console.log(String(cur)); }
" 2>/dev/null || echo "JSON_ERR"; }

echo "=== v0.19.0 live smoke (wave 85: Toman + profile) on ${#DOMAINS[@]} domains ==="

for BASE in "${DOMAINS[@]}"; do
  LABEL="${BASE#https://}"
  echo "--- $BASE"

  # 1. health — the contract never fakes green
  H_OK=0
  for i in 1 2 3 4 5 6 7 8 9 10; do
    H=$(curl -sS --max-time 20 "$BASE/api/health" || true)
    if [[ "$H" == *'"db":"ok"'* && "$H" == *'"rateLimitTable":"ok"'* ]]; then H_OK=1; break; fi
    echo "  ...health retry $i (documented transient window)"; sleep 8
  done
  [ "$H_OK" = "1" ] && ok "[$LABEL] health db:ok + rateLimitTable:ok" || bad "[$LABEL] health: $H"

  # 2. honest unauth gates
  C1=$(curl -sS --max-time 20 -o "$TMP.s401.json" -w '%{http_code}' "$BASE/api/settings")
  check "[$LABEL] GET /api/settings unauthenticated" "$C1" "401"
  [[ "$(cat "$TMP.s401.json")" == *"وارد سیستم"* ]] && ok "[$LABEL] settings 401 carries the honest Persian message" || bad "[$LABEL] settings 401 body: $(head -c 120 "$TMP.s401.json")"
  C2=$(curl -sS --max-time 20 -o "$TMP.f401.json" -w '%{http_code}' -X POST "$BASE/api/settings/factory-reset" -H 'content-type: application/json')
  check "[$LABEL] POST /api/settings/factory-reset unauthenticated" "$C2" "401"

  # 3. probe session (register or honest login on the shared backend)
  REG=0
  for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
    REG=$(curl -sS --max-time 25 -c "$COOKIE_JAR" -o "$TMP.reg.json" -w '%{http_code}' \
         -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
         -d "{\"name\":\"Probe 85 Smoke\",\"email\":\"${EMAIL}\",\"password\":\"${PASSW}\"}" || true)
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

  # 4. a FRESH account's settings read TOMAN — the new schema default is LIVE
  C4=$(api_retry "$TMP.settings.json" GET "$BASE/api/settings")
  check "[$LABEL] GET /api/settings authed" "$C4" "200"
  CUR_DEFAULT=$(json_val "$TMP.settings.json" "settings.currency")
  check "[$LABEL] fresh probe settings.currency" "$CUR_DEFAULT" "TOMAN"

  # 5. a REAL transaction lands TOMAN with the amount untouched
  C5=$(api_retry "$TMP.tx.json" POST "$BASE/api/finance" '{"type":"EXPENSE","kind":"ACTUAL","status":"COMPLETED","amount":250000,"category":"زیرساخت","description":"دود موج ۸۵ — ثبت واقعی","occurredAt":"'$(date +%F)'"}')
  check "[$LABEL] transaction created" "$C5" "200"
  TX_CUR=$(json_val "$TMP.tx.json" "transaction.currency")
  TX_AMT=$(json_val "$TMP.tx.json" "transaction.amount")
  check "[$LABEL] fresh transaction currency" "$TX_CUR" "TOMAN"
  check "[$LABEL] fresh transaction amount untouched" "$TX_AMT" "250000"

  # 6. the currency preference is REALLY tunable — USD then back to TOMAN
  C6=$(api_retry "$TMP.patch.json" PATCH "$BASE/api/settings" '{"currency":"USD"}')
  check "[$LABEL] PATCH currency USD" "$C6" "200"
  CUR_USD=$(json_val "$TMP.patch.json" "settings.currency")
  check "[$LABEL] currency read back after USD PATCH" "$CUR_USD" "USD"
  C6b=$(api_retry "$TMP.patch2.json" PATCH "$BASE/api/settings" '{"currency":"TOMAN"}')
  check "[$LABEL] PATCH currency TOMAN" "$C6b" "200"
  CUR_TOMAN=$(json_val "$TMP.patch2.json" "settings.currency")
  check "[$LABEL] currency read back after TOMAN PATCH" "$CUR_TOMAN" "TOMAN"

  # 7. the profile save path is REALLY persistent (the second directive)
  C7=$(api_retry "$TMP.prof.json" PATCH "$BASE/api/settings" '{"skills":["برنامه‌نویسی","فروش"],"weeklyFreeHours":12,"budgetCap":5000000,"experienceLevel":"INTERMEDIATE","markProfileComplete":true}')
  check "[$LABEL] PATCH operating profile + markProfileComplete" "$C7" "200"
  PC_AT=$(json_val "$TMP.prof.json" "settings.profileCompletedAt")
  [ "$PC_AT" != "UNDEFINED" ] && [ "$PC_AT" != "null" ] && ok "[$LABEL] profileCompletedAt stamped on save" || bad "[$LABEL] profileCompletedAt: $PC_AT"
  BC=$(json_val "$TMP.prof.json" "settings.budgetCap")
  check "[$LABEL] budgetCap persisted verbatim" "$BC" "5000000"
  SK=$(json_val "$TMP.prof.json" "settings.skills")
  [[ "$SK" == *"برنامه‌نویسی"* ]] && ok "[$LABEL] skills persisted (JSON array)" || bad "[$LABEL] skills: $SK"

  # 8. factory reset — currency lands TOMAN, profile honestly wiped, business row SURVIVES
  C8=$(api_retry "$TMP.reset.json" POST "$BASE/api/settings/factory-reset" '{}')
  check "[$LABEL] POST factory-reset authed" "$C8" "200"
  CUR_AFTER=$(json_val "$TMP.reset.json" "settings.currency")
  check "[$LABEL] factory currency is TOMAN" "$CUR_AFTER" "TOMAN"
  BC_AFTER=$(json_val "$TMP.reset.json" "settings.budgetCap")
  check "[$LABEL] factory wipes budgetCap" "$BC_AFTER" "0"
  PC_AFTER=$(json_val "$TMP.reset.json" "settings.profileCompletedAt")
  if [ "$PC_AFTER" = "null" ] || [ "$PC_AFTER" = "UNDEFINED" ]; then ok "[$LABEL] factory wipes profileCompletedAt ($PC_AFTER)"; else bad "[$LABEL] factory reset left profileCompletedAt: $PC_AFTER"; fi
  C8b=$(api_retry "$TMP.list.json" GET "$BASE/api/finance")
  TX_AFTER=$(json_val "$TMP.list.json" "transactions.0.currency")
  check "[$LABEL] the REAL transaction survives the reset (currency)" "$TX_AFTER" "TOMAN"
  AMT_AFTER=$(json_val "$TMP.list.json" "transactions.0.amount")
  check "[$LABEL] the REAL transaction survives the reset (amount)" "$AMT_AFTER" "250000"

  # 9. deployed-bundle checks — the /settings page SSRs its loading
  #    skeleton (useSettings resolves client-side), so the honest outside
  #    instrument is the DEPLOYED JS chunk carrying the unified profile
  #    section: «پروفایل کاربر», the dynamic budget unit and the operating
  #    profile card — plus the /help journey map (wave-#84 regression).
  PAGE=$(curl -sS --max-time 25 -H "$AUTH" "$BASE/settings" || true)
  BUNDLE_HIT=0; UNIT_HIT=0; CARD_HIT=0
  for c in $(echo "$PAGE" | grep -o '/_next/static/chunks/[^"]*\.js' | sort -u | head -40); do
    BODY=$(curl -sS --max-time 25 "${BASE}${c}" || true)
    [[ "$BODY" == *"پروفایل کاربر"* ]] && BUNDLE_HIT=1
    [[ "$BODY" == *"سقف سرمایه ("* ]] && UNIT_HIT=1
    [[ "$BODY" == *"پروفایل عملیاتی شخصی"* ]] && CARD_HIT=1
  done
  [ "$BUNDLE_HIT" = "1" ] && ok "[$LABEL] deployed bundle carries «پروفایل کاربر»" || bad "[$LABEL] profile identity card NOT in the deployed bundle"
  [ "$UNIT_HIT" = "1" ] && ok "[$LABEL] deployed bundle carries the dynamic budget unit («سقف سرمایه (»)" || bad "[$LABEL] dynamic budget unit NOT in the deployed bundle"
  [ "$CARD_HIT" = "1" ] && ok "[$LABEL] deployed bundle carries «پروفایل عملیاتی شخصی»" || bad "[$LABEL] operating profile card NOT in the deployed bundle"
  HELP=$(curl -sS --max-time 25 -H "$AUTH" "$BASE/help" || true)
  [[ "$HELP" == *"از صفر تا صد"* ]] && ok "[$LABEL] /help SSR carries the 0-to-100 journey map (wave #84 regression)" || bad "[$LABEL] /help missing the journey map"

done

echo ""
echo "=== wave-85 smoke summary: $PASS passed, $FAIL failed ==="
if [ "$FAIL" -gt 0 ]; then exit 1; fi
exit 0
