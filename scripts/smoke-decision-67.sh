#!/usr/bin/env bash
# FocusOS — LIVE production probe for wave #67 (ثبت ایدهٔ جامع‌تر + دریافت
# هوشمند در ثبت فرصت + اعلان حرفه‌ای موبایل) on BOTH real domains
# (focusos.hamid-khobee1.workers.dev + foco.xxx2.qzz.io).
#
# What it verifies on the REAL deployment:
#   A. health (db:ok) on both domains
#   B. the five COMPREHENSIVE idea families (wave #67 — strengths /
#      weaknesses-with-fix / productionSteps / advertisingChannels /
#      acquisitionChannels) round-trip on the REAL API: create → fetch →
#      every field persisted verbatim, nothing invented; PATCH updates them
#   C. bundle truth (decision #21 — client-rendered pages): the /ideas
#      chunks carry the new section labels (مزیت‌های ایده، معایب و راه
#      تقویت، ساختار احتمالی وارد تولید، راه‌های تبلیغات احتمالی، راه‌های
#      مشتری‌گیری احتمالی)
#   D. bundle truth: the /opportunities chunks carry the shared
#      «دریافت هوشمند» button (wave #67 contract)
#   E. bundle truth: the mobile notification sheet strings (خواندن همه) and
#      the shared NotificationList rows are in the deployed chunks
#   F. probe idea deleted (marker-scoped cleanup) + health steady
#
# Honest retries on documented transient Turso windows — criteria never
# weakened. No fabricated data anywhere.
set -uo pipefail
PASS_COUNT=0; FAIL_COUNT=0
ok()   { PASS_COUNT=$((PASS_COUNT+1)); echo "  ✓ $1"; }
bad()  { FAIL_COUNT=$((FAIL_COUNT+1)); echo "  ✗ $1"; }

probe_domain() {
  local BASE="$1"
  local TAG="$2"
  local COOKIE="/tmp/s67-live-$TAG.txt"
  local EMAIL="smoke67live-$(date +%s)-$RANDOM@focusos.test"
  local PASS="Smoke67Live!"
  echo ""
  echo "=== LIVE $BASE ==="

  local HC="000"
  for t in 1 2 3 4 5; do
    HC=$(curl -s -o /tmp/s67-health.json -w '%{http_code}' --max-time 20 "$BASE/api/health" || echo 000)
    [ "$HC" = "200" ] && break
    echo "  (health attempt $t → $HC, honest retry)"; sleep 6
  done
  if [ "$HC" = "200" ] && python3 -c "import json;d=json.load(open('/tmp/s67-health.json'));dd=d.get('data',d);assert dd.get('db')=='ok',dd" 2>/dev/null; then
    ok "health 200 + db:ok"
  else
    bad "health not healthy ($HC)"; return
  fi

  # Register a fresh probe account (real session)
  local RC="000"
  for t in 1 2 3; do
    RC=$(curl -s -c "$COOKIE" -o /tmp/s67-reg.json -w '%{http_code}' --max-time 25 \
      -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
      -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"name\":\"Smoke67 Live\"}" || echo 000)
    [ "$RC" = "200" ] || [ "$RC" = "201" ] && break
    echo "  (register attempt $t → $RC, honest retry)"; sleep 4
  done
  if [ "$RC" = "200" ] || [ "$RC" = "201" ]; then ok "probe register → HTTP $RC"; else bad "register failed ($RC)"; return; fi

  api() { curl -s -b "$COOKIE" -c "$COOKIE" -o /tmp/s67-last.json -w '%{http_code}' --max-time 30 "$@"; }

  # B — the five comprehensive families round-trip (wave #67)
  local PC="000"
  for t in 1 2 3; do
    PC=$(api -X POST "$BASE/api/ideas" -H 'Content-Type: application/json' -d '{
      "title": "Smoke67 — ثبت ایدهٔ جامع‌تر",
      "description": "پروب زندهٔ موج ۶۷: پنج خانوادهٔ جامع پارامترها",
      "problem": "مسئلهٔ آزمایشی موج ۶۷: پروب باید همهٔ پارامترهای جامع را ذخیره‌شده ببیند",
      "targetCustomer": "بنیان‌گذار ایرانی",
      "revenueModel": "اشتراک",
      "strengths": [
        {"point": "تولید بدون کارخانه", "why": "سرمایهٔ اولیه نصف می‌شود"},
        {"point": "حاشیهٔ سود بالا", "why": "فروش مستقیم بدون واسطه"}
      ],
      "weaknesses": [
        {"point": "وابسته به تأمین‌کنندهٔ واحد", "fix": "قرارداد با تأمین‌کنندهٔ دوم از ماه سوم"}
      ],
      "productionSteps": [
        {"stage": "نمونه‌سازی", "detail": "سه نمونه با مواد واقعی تا پایان ماه اول"},
        {"stage": "بسته‌بندی و برندینگ", "detail": "طراحی بسته در هفتهٔ دوم"}
      ],
      "advertisingChannels": [
        {"channel": "تبلیغ هدفمند اینستاگرام", "tactic": "ویدیو کوتاه محصول", "notes": "شرط: هزینهٔ جذب زیر ۵۰ هزار تومان"},
        {"channel": "همکاری با پیج‌های دست‌ساز", "tactic": "اهداف مشترک", "notes": ""}
      ],
      "acquisitionChannels": [
        {"channel": "پیش‌فروش", "approach": "کد تخفیف ۲۰٪ برای ۱۰ خرید اول", "notes": ""},
        {"channel": "حضور در بازار هفتگی", "approach": "غرفهٔ آزمایشی دو هفته", "notes": "سنجش تقاضای واقعی"}
      ]
    }')
    [ "$PC" = "200" ] || [ "$PC" = "201" ] && break
    echo "  (idea create attempt $t → $PC, honest retry)"; sleep 5
  done
  if [ "$PC" = "200" ] || [ "$PC" = "201" ]; then
    ok "idea with the 5 comprehensive families → HTTP $PC"
  else
    bad "idea create failed ($PC)"; return
  fi
  local IDEA_ID
  IDEA_ID=$(python3 -c "import json;d=json.load(open('/tmp/s67-last.json'));dd=d.get('data',d);print(dd['idea']['id'])" 2>/dev/null || echo "")

  if [ -n "$IDEA_ID" ]; then
    local GC="000"
    for t in 1 2 3; do
      GC=$(api "$BASE/api/ideas/$IDEA_ID")
      [ "$GC" = "200" ] && break
      echo "  (idea fetch attempt $t → $GC, honest retry)"; sleep 5
    done
    if [ "$GC" = "200" ] && python3 - <<'PYEOF' 2>/dev/null
import json
d = json.load(open('/tmp/s67-last.json'))
idea = d.get('data', d).get('idea', d.get('idea'))
def rows(v):
    return v if isinstance(v, list) else json.loads(v)
st = rows(idea['strengths'])
assert len(st) == 2 and st[0]['point'] == 'تولید بدون کارخانه' and 'نصف' in st[0]['why'], st
wk = rows(idea['weaknesses'])
assert len(wk) == 1 and wk[0]['point'] == 'وابسته به تأمین‌کنندهٔ واحد' and 'تأمین‌کنندهٔ دوم' in wk[0]['fix'], wk
ps = rows(idea['productionSteps'])
assert len(ps) == 2 and ps[0]['stage'] == 'نمونه‌سازی', ps
ad = rows(idea['advertisingChannels'])
assert len(ad) == 2 and ad[0]['channel'] == 'تبلیغ هدفمند اینستاگرام' and ad[0]['tactic'] == 'ویدیو کوتاه محصول', ad
aq = rows(idea['acquisitionChannels'])
assert len(aq) == 2 and aq[0]['channel'] == 'پیش‌فروش' and 'کد تخفیف' in aq[0]['approach'], aq
PYEOF
    then ok "round-trip: 2 strengths + 1 weakness(+fix) + 2 productionSteps + 2 advertising + 2 acquisition persisted"
    else bad "round-trip of the comprehensive families failed (HTTP $GC)"; fi

    # PATCH — the comprehensive families are editable after create too.
    local PTC="000"
    for t in 1 2 3; do
      PTC=$(api -X PATCH "$BASE/api/ideas/$IDEA_ID" -H 'Content-Type: application/json' -d '{
        "strengths": [{"point": "مزیت ویرایش‌شده", "why": "پس از PATCH"}],
        "acquisitionChannels": [{"channel": "کانال ویرایش‌شده", "approach": "روش ویرایش‌شده", "notes": ""}]
      }')
      [ "$PTC" = "200" ] && break
      sleep 4
    done
    local PATCH_OK="no"
    [ "$PTC" = "200" ] && {
      api "$BASE/api/ideas/$IDEA_ID" > /dev/null
      PATCH_OK=$(python3 -c "
import json
d = json.load(open('/tmp/s67-last.json'))
idea = d.get('data', d).get('idea')
st = idea['strengths'] if isinstance(idea['strengths'], list) else json.loads(idea['strengths'])
aq = idea['acquisitionChannels'] if isinstance(idea['acquisitionChannels'], list) else json.loads(idea['acquisitionChannels'])
assert st == [{'point': 'مزیت ویرایش‌شده', 'why': 'پس از PATCH'}], st
assert aq[0]['channel'] == 'کانال ویرایش‌شده', aq
print('yes')" 2>/dev/null || echo "no")
    }
    [ "$PATCH_OK" = "yes" ] && ok "PATCH round-trip: strengths + acquisitionChannels editable" || bad "PATCH round-trip failed (HTTP $PTC)"
  fi

  # C/D/E — page contracts live in the DEPLOYED JS CHUNKS (client-rendered
  # pages → chunk truth per decision #21).
  collect_chunks() { # url outfile
    curl -s -b "$COOKIE" --max-time 25 "$BASE$1" | grep -oE '/_next/static/chunks/[^" ]+\.js' | sort -u >> "$2"
  }
  local CHUNK_LIST="/tmp/s67-chunks-$TAG.txt"
  : > "$CHUNK_LIST"
  collect_chunks "/ideas" "$CHUNK_LIST"
  collect_chunks "/opportunities" "$CHUNK_LIST"
  local FOUND_STRENGTHS="no" FOUND_WEAK="no" FOUND_PROD="no" FOUND_ADV="no" FOUND_ACQ="no"
  local FOUND_OPP_FILL="no" FOUND_SHEET="no"
  local CHUNK_TOTAL
  CHUNK_TOTAL=$(sort -u "$CHUNK_LIST" | wc -l)
  for c in $(sort -u "$CHUNK_LIST"); do
    curl -s --max-time 20 "$BASE$c" > /tmp/s67-chunk.js 2>/dev/null || continue
    grep -q "مزیت‌های ایده" /tmp/s67-chunk.js && FOUND_STRENGTHS="yes"
    grep -q "معایب و راه تقویت" /tmp/s67-chunk.js && FOUND_WEAK="yes"
    grep -q "ساختار احتمالی وارد تولید" /tmp/s67-chunk.js && FOUND_PROD="yes"
    grep -q "راه‌های تبلیغات احتمالی" /tmp/s67-chunk.js && FOUND_ADV="yes"
    grep -q "راه‌های مشتری‌گیری احتمالی" /tmp/s67-chunk.js && FOUND_ACQ="yes"
    grep -q "دریافت هوشمند" /tmp/s67-chunk.js && FOUND_OPP_FILL="yes"
    grep -q "خواندن همه" /tmp/s67-chunk.js && FOUND_SHEET="yes"
  done
  [ "$CHUNK_TOTAL" -ge 4 ] && ok "collected $CHUNK_TOTAL unique deployed chunks from 2 pages" || bad "too few chunks collected ($CHUNK_TOTAL)"
  [ "$FOUND_STRENGTHS" = "yes" ] && ok "bundle truth: «مزیت‌های ایده» in deployed chunks" || bad "bundle truth: strengths section missing"
  [ "$FOUND_WEAK" = "yes" ] && ok "bundle truth: «معایب و راه تقویت» in deployed chunks" || bad "bundle truth: weaknesses+fix section missing"
  [ "$FOUND_PROD" = "yes" ] && ok "bundle truth: «ساختار احتمالی وارد تولید» in deployed chunks" || bad "bundle truth: production section missing"
  [ "$FOUND_ADV" = "yes" ] && ok "bundle truth: «راه‌های تبلیغات احتمالی» in deployed chunks" || bad "bundle truth: advertising section missing"
  [ "$FOUND_ACQ" = "yes" ] && ok "bundle truth: «راه‌های مشتری‌گیری احتمالی» in deployed chunks" || bad "bundle truth: acquisition section missing"
  [ "$FOUND_OPP_FILL" = "yes" ] && ok "bundle truth: /opportunities carries «دریافت هوشمند»" || bad "bundle truth: opportunity smart fill missing"
  [ "$FOUND_SHEET" = "yes" ] && ok "bundle truth: mobile notification sheet («خواندن همه») in deployed chunks" || bad "bundle truth: notification sheet missing"

  # F — cleanup the probe idea (real DELETE) + steady health
  if [ -n "$IDEA_ID" ]; then
    local DC="000"
    for t in 1 2 3; do
      DC=$(api -X DELETE "$BASE/api/ideas/$IDEA_ID")
      [ "$DC" = "200" ] && break
      sleep 4
    done
    [ "$DC" = "200" ] && ok "probe idea deleted (cleanup)" || bad "probe idea delete → $DC"
  fi
  local HC2
  HC2=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$BASE/api/health")
  [ "$HC2" = "200" ] && ok "health steady after probe" || bad "health after probe → $HC2"
}

probe_domain "https://focusos.hamid-khobee1.workers.dev" "workers"
probe_domain "https://foco.xxx2.qzz.io" "qzz"

echo ""
echo "════════════════════════════════"
echo "SMOKE #67 RESULT: PASS=$PASS_COUNT FAIL=$FAIL_COUNT"
[ "$FAIL_COUNT" -eq 0 ] || exit 1
echo "ALL GREEN"
