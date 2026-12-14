#!/usr/bin/env bash
# FocusOS — LIVE production probe for wave #66 («انتخاب گویندهٔ حرفه‌ای» +
# «نمایش در یک نگاه») on BOTH real domains (focusos.hamid-khobee1.workers.dev
# + foco.xxx2.qzz.io).
#
# What it verifies on the REAL deployment:
#   A. health (db:ok) on both domains
#   B. BOTH speaker packs + sample previews served as real MP3s (HTTP 200 +
#      MP3 magic bytes): guides/dashboard.mp3, guides-farid/dashboard.mp3,
#      voice-samples/dilara.mp3, voice-samples/farid.mp3
#   C. the five idea-parameter families (wave #57 contract — re-verified per
#      the owner's pending plan) round-trip on the REAL API: problem +
#      revenuePaths + features + competitors(with url=RESEARCHED / without)
#      → create → fetch → every field persisted, nothing invented
#   D. «دریافت هوشمند» really present on /weekly-review (wave #40 contract)
#   E. «نمایش در یک نگاه» really present on /ideas (wave #66)
#   F. «گویندهٔ راهنمای صوتی» really present on /settings (wave #66)
#   G. bundle truth: the deployed JS chunks carry the speaker pref key
#      (focusos.voiceSpeaker) and the farid pack directory (guides-farid)
#   H. probe idea deleted (marker-scoped cleanup) + health steady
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
  local COOKIE="/tmp/s66-live-$TAG.txt"
  local EMAIL="smoke66live-$(date +%s)-$RANDOM@focusos.test"
  local PASS="Smoke66Live!"
  echo ""
  echo "=== LIVE $BASE ==="

  local HC="000"
  for t in 1 2 3 4 5; do
    HC=$(curl -s -o /tmp/s66-health.json -w '%{http_code}' --max-time 20 "$BASE/api/health" || echo 000)
    [ "$HC" = "200" ] && break
    echo "  (health attempt $t → $HC, honest retry)"; sleep 6
  done
  if [ "$HC" = "200" ] && python3 -c "import json;d=json.load(open('/tmp/s66-health.json'));dd=d.get('data',d);assert dd.get('db')=='ok',dd" 2>/dev/null; then
    ok "health 200 + db:ok"
  else
    bad "health not healthy ($HC)"; return
  fi

  # B — both speaker packs + samples are real MP3s on the CDN path
  for f in "guides/dashboard.mp3" "guides-farid/dashboard.mp3" "voice-samples/dilara.mp3" "voice-samples/farid.mp3"; do
    local CODE="000"
    for t in 1 2 3; do
      CODE=$(curl -s -o /tmp/s66-audio.mp3 -w '%{http_code}' --max-time 20 "$BASE/audio/$f" || echo 000)
      [ "$CODE" = "200" ] && break
      echo "  (audio $f attempt $t → $CODE, honest retry)"; sleep 4
    done
    local MAGIC="no"
    [ "$CODE" = "200" ] && head -c 3 /tmp/s66-audio.mp3 | grep -q "ID3" && MAGIC="yes"
    if [ "$CODE" = "200" ] && [ "$MAGIC" = "no" ]; then
      # raw frame sync (no ID3 tag) is also a valid edge-tts MP3 header
      head -c 2 /tmp/s66-audio.mp3 | od -An -tx1 | grep -q "ff " && MAGIC="yes"
    fi
    if [ "$CODE" = "200" ] && [ "$MAGIC" = "yes" ]; then ok "audio $f → 200 + MP3 magic"; else bad "audio $f → $CODE (magic=$MAGIC)"; fi
  done

  # Register a fresh probe account (real session)
  local RC="000"
  for t in 1 2 3; do
    RC=$(curl -s -c "$COOKIE" -o /tmp/s66-reg.json -w '%{http_code}' --max-time 25 \
      -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
      -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"name\":\"Smoke66 Live\"}" || echo 000)
    [ "$RC" = "200" ] || [ "$RC" = "201" ] && break
    echo "  (register attempt $t → $RC, honest retry)"; sleep 4
  done
  if [ "$RC" = "200" ] || [ "$RC" = "201" ]; then ok "probe register → HTTP $RC"; else bad "register failed ($RC)"; return; fi

  api() { curl -s -b "$COOKIE" -c "$COOKIE" -o /tmp/s66-last.json -w '%{http_code}' --max-time 30 "$@"; }

  # C — the five parameter families round-trip (problem / revenuePaths /
  #     features / competitors incl. capabilities+pros+cons) — wave #57 live
  local PC="000"
  for t in 1 2 3; do
    PC=$(api -X POST "$BASE/api/ideas" -H 'Content-Type: application/json' -d '{
      "title": "Smoke66 — پنج پارامتر ایده",
      "description": "پروب زندهٔ موج ۶۶",
      "problem": "مسئلهٔ آزمایشی موج ۶۶: پروب باید همهٔ پارامترها را ذخیره‌شده ببیند",
      "targetCustomer": "بنیان‌گذار ایرانی",
      "revenueModel": "اشتراک",
      "revenuePaths": [
        {"model": "اشتراک ماهانه", "pricing": "۲۹۰ هزار تومان", "notes": "پس از ۳۰ کاربر فعال"},
        {"model": "نسخهٔ سازمانی", "pricing": "توافقی", "notes": ""}
      ],
      "features": [
        {"title": "داشبورد اقدام", "detail": "سه اقدام مهم امروز"},
        {"title": "جلالی سراسری", "detail": "همهٔ تاریخ‌ها شمسی"}
      ],
      "competitors": [
        {"name": "ValidatorAI", "url": "https://validatorai.com", "capabilities": "امتیازدهی خودکار ایده", "pros": "ساده", "cons": "بدون پژوهش وب واقعی"},
        {"name": "جایگزین دستی", "url": "", "capabilities": "مقایسهٔ ایده‌ها در کاغذ", "pros": "رایگان", "cons": "کند"}
      ]
    }')
    [ "$PC" = "200" ] || [ "$PC" = "201" ] && break
    echo "  (idea create attempt $t → $PC, honest retry)"; sleep 5
  done
  if [ "$PC" = "200" ] || [ "$PC" = "201" ]; then
    ok "idea with 5 parameter families → HTTP $PC"
  else
    bad "idea create failed ($PC)"; return
  fi
  local IDEA_ID
  IDEA_ID=$(python3 -c "import json;d=json.load(open('/tmp/s66-last.json'));dd=d.get('data',d);print(dd['idea']['id'])" 2>/dev/null || echo "")

  if [ -n "$IDEA_ID" ]; then
    local GC="000"
    for t in 1 2 3; do
      GC=$(api "$BASE/api/ideas/$IDEA_ID")
      [ "$GC" = "200" ] && break
      echo "  (idea fetch attempt $t → $GC, honest retry)"; sleep 5
    done
    if [ "$GC" = "200" ] && python3 - <<'PYEOF' 2>/dev/null
import json
d = json.load(open('/tmp/s66-last.json'))
idea = d.get('data', d).get('idea', d.get('idea'))
assert idea['problem'].startswith('مسئلهٔ آزمایشی موج ۶۶'), idea['problem']
rp = idea['revenuePaths'] if isinstance(idea['revenuePaths'], list) else json.loads(idea['revenuePaths'])
assert len(rp) == 2 and rp[0]['model'] == 'اشتراک ماهانه' and rp[0]['pricing'] == '۲۹۰ هزار تومان', rp
ft = idea['features'] if isinstance(idea['features'], list) else json.loads(idea['features'])
assert len(ft) == 2 and ft[0]['title'] == 'داشبورد اقدام', ft
cp = idea['competitors'] if isinstance(idea['competitors'], list) else json.loads(idea['competitors'])
assert len(cp) == 2, cp
assert cp[0]['url'] == 'https://validatorai.com' and cp[0]['pros'] == 'ساده' and cp[0]['cons'] == 'بدون پژوهش وب واقعی', cp[0]
assert cp[1]['url'] == '' and cp[1]['capabilities'] != '', cp[1]
PYEOF
    then ok "round-trip: problem + 2 revenuePaths + 2 features + 2 competitors (capabilities/pros/cons) persisted"
    else bad "round-trip of the 5 parameter families failed (HTTP $GC)"; fi
  fi

  # D/E/F/G — page contracts live in the DEPLOYED JS CHUNKS (the app shell
  # renders these pages client-side after hydration, so the SSR HTML only
  # carries skeletons — decision #21's «bundle truth» is the honest instrument).
  collect_chunks() { # url outfile
    curl -s -b "$COOKIE" --max-time 25 "$BASE$1" | grep -oE '/_next/static/chunks/[^" ]+\.js' | sort -u >> "$2"
  }
  local CHUNK_LIST="/tmp/s66-chunks-$TAG.txt"
  : > "$CHUNK_LIST"
  collect_chunks "/weekly-review" "$CHUNK_LIST"
  collect_chunks "/ideas" "$CHUNK_LIST"
  collect_chunks "/settings" "$CHUNK_LIST"
  local FOUND_WR="no" FOUND_GLANCE="no" FOUND_SPEAKER="no" FOUND_PREF="no" FOUND_PACK="no"
  local CHUNK_TOTAL
  CHUNK_TOTAL=$(sort -u "$CHUNK_LIST" | wc -l)
  for c in $(sort -u "$CHUNK_LIST"); do
    curl -s --max-time 20 "$BASE$c" > /tmp/s66-chunk.js 2>/dev/null || continue
    grep -q "دریافت هوشمند" /tmp/s66-chunk.js && FOUND_WR="yes"
    grep -q "نمایش در یک نگاه" /tmp/s66-chunk.js && FOUND_GLANCE="yes"
    grep -q "گویندهٔ راهنمای صوتی" /tmp/s66-chunk.js && FOUND_SPEAKER="yes"
    grep -q "focusos.voiceSpeaker" /tmp/s66-chunk.js && FOUND_PREF="yes"
    grep -q "guides-farid" /tmp/s66-chunk.js && FOUND_PACK="yes"
  done
  [ "$CHUNK_TOTAL" -ge 5 ] && ok "collected $CHUNK_TOTAL unique deployed chunks from 3 pages" || bad "too few chunks collected ($CHUNK_TOTAL)"
  [ "$FOUND_WR" = "yes" ] && ok "bundle truth: weekly-review «دریافت هوشمند» in deployed chunks" || bad "bundle truth: weekly-review smart button missing"
  [ "$FOUND_GLANCE" = "yes" ] && ok "bundle truth: «نمایش در یک نگاه» in deployed chunks" || bad "bundle truth: idea glance missing"
  [ "$FOUND_SPEAKER" = "yes" ] && ok "bundle truth: «گویندهٔ راهنمای صوتی» in deployed chunks" || bad "bundle truth: settings speaker card missing"
  [ "$FOUND_PREF" = "yes" ] && ok "bundle truth: focusos.voiceSpeaker in deployed chunks" || bad "bundle truth: focusos.voiceSpeaker NOT found"
  [ "$FOUND_PACK" = "yes" ] && ok "bundle truth: guides-farid pack path in deployed chunks" || bad "bundle truth: guides-farid NOT found"

  # H — cleanup the probe idea (real DELETE) + steady health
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
echo "SMOKE #66 RESULT: PASS=$PASS_COUNT FAIL=$FAIL_COUNT"
[ "$FAIL_COUNT" -eq 0 ] || exit 1
echo "ALL GREEN"
