#!/usr/bin/env bash
# FocusOS — pre-push behavioral smoke for wave #62 (voice re-mastering +
# narration refresh) on the LOCAL production build (the #54/#56/#59/#60/#61
# pattern: standalone server + local throwaway AUTH_SECRET + local file DB).
# This is NOT production evidence.
#
# Owner feedback under test:
#   «صوت ان را حرفه ای ترو زیباتر و روان تر کن» → every clip re-rendered
#   through the sentence-segmented pipeline (trimmed silences, calibrated
#   pauses, one EBU R128 pass): 24kHz mono MP3, -16 LUFS ±3, ≥25s.
#   «راهنمای صوتی را بروز رسانی کن» → narrations now describe waves #52-#61
#   honestly: scoring engine v2 (EIGHT criteria), the deep idea profile,
#   the market-research radar with research history, two registration
#   paths, 22 themes in two families, the six sidebar nav groups.
#
# Checks:
#   V1 asset truth: all 34 clips served HTTP 200 + audio/* + ≥300KB
#   V2 codec truth (ffprobe on disk): every clip 24kHz mono MP3, ≥25s
#   V3 mastering proof: EBU R128 loudness within [-19,-14] LUFS on 3 clips
#   M1 scoring page: page voice button plays; the caption bar shows the
#      UPDATED v2 narration («هشت معیار»); a guide button is really pressed
#   M2 the caption «توقف» stops playback and closes the bar
#   M3 ideas page: caption shows the two-registration-paths narration
#      («دریافت هوشمند ایده»)
#   M4 help voice index: the ideas-form row plays the deep-profile narration
#      («راه‌های درآمدی»)
#   M5 opportunities page: caption shows the market-research narration
#      («تاریخچه‌ی پژوهش»)
#   M6 one-voice rule: starting the dashboard guide replaces the playing
#      opportunities guide — the caption switches and exactly ONE guide
#      button stays pressed
#   E1 zero browser console errors
# Output: per-check verdict + final PASS/FAIL. This script never mutates code.
set -uo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-3122}"
BASE="${BASE:-http://127.0.0.1:${PORT}}"
SKIP_SERVER="${SKIP_SERVER:-0}"
DB_PATH="/home/z/my-project/db/smoke-62.db"
EMAIL="smoke62-$(date +%s)-$RANDOM@focusos.test"
PASS="Smoke62Pass!"
PASS_COUNT=0; FAIL_COUNT=0

command -v agent-browser >/dev/null 2>&1 || { echo "✗ agent-browser CLI missing — cannot run a real browser smoke"; exit 2; }
command -v ffprobe >/dev/null 2>&1 || { echo "✗ ffprobe missing — cannot verify the mastering"; exit 2; }

ok()   { PASS_COUNT=$((PASS_COUNT+1)); echo "  ✓ $1"; }
bad()  { FAIL_COUNT=$((FAIL_COUNT+1)); echo "  ✗ $1"; }

waitfor() { # $1 = JS expression returning YES/NO, $2 = max seconds
  local EXPR="$1" MAX="${2:-25}" GOT="NO"
  for T in $(seq 1 "$MAX"); do
    GOT="$(agent-browser eval "$EXPR" 2>/dev/null | tail -1 | tr -d '"')"
    [ "$GOT" = "YES" ] && return 0
    sleep 1
  done
  return 1
}

# Caption probe: the global caption bar (role=status) contains the needle.
caption_has() { # $1 = needle (unique phrase of the clip transcript)
  agent-browser eval "(function(){ var bar = document.querySelector('[role=\"status\"]'); return (bar && bar.textContent && bar.textContent.indexOf('$1') >= 0) ? 'YES' : 'NO'; })()" 2>/dev/null | tail -1 | tr -d '"'
}

# Playing probe: a voice-guide button that is currently playing carries
# aria-pressed=true AND the aria-label «توقف راهنمای صوتی».
playing_count() {
  agent-browser eval "document.querySelectorAll('button[aria-pressed=true][aria-label=\"توقف راهنمای صوتی\"]').length" 2>/dev/null | tail -1 | tr -d '"'
}

CLICK_FIRST_VG="button[aria-label='پخش راهنمای صوتی']"
STOP_BTN="button[aria-label='توقف راهنمای صوتی']"

click_first_voice() {
  agent-browser find first "$CLICK_FIRST_VG" click >/dev/null 2>&1
}
click_stop() {
  agent-browser find first "$STOP_BTN" click >/dev/null 2>&1
}

# --- V2/V3: codec + mastering truth on the shipped files ---------------------
echo "== V2/V3: codec + mastering truth on public/audio/guides =="
CODEC_BAD=0; DUR_BAD=0
for f in public/audio/guides/*.mp3; do
  d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f" 2>/dev/null || echo 0)
  short=$(awk -v x="$d" 'BEGIN{print (x>=25)?1:0}')
  [ "$short" = "1" ] || { bad "  $(basename "$f") too short (${d}s)"; DUR_BAD=$((DUR_BAD+1)); }
  sr=$(ffprobe -v error -select_streams a:0 -show_entries stream=codec_name,sample_rate,channels -of csv=p=0 "$f" 2>/dev/null || echo "?")
  [ "$sr" = "mp3,24000,1" ] || { bad "  $(basename "$f") codec unexpected: $sr"; CODEC_BAD=$((CODEC_BAD+1)); }
done
[ "$DUR_BAD" = "0" ] && ok "V2a all 34 clips ≥25s"
[ "$CODEC_BAD" = "0" ] && ok "V2b all 34 clips are 24kHz mono MP3"
for clip in focus dashboard scoring; do
  f="public/audio/guides/$clip.mp3"
  lufs=$(ffmpeg -hide_banner -nostats -i "$f" -filter_complex ebur128=framelog=quiet -f null - 2>&1 | rg -o 'I:\s+(-?[0-9.]+)' -r '$1' | head -1)
  in_range=$(python3 -c "print(1 if -19 <= float('${lufs:-0}') <= -14 else 0)")
  [ "$in_range" = "1" ] && ok "V3 $clip loudness ${lufs} LUFS (podcast range)" || bad "V3 $clip loudness ${lufs} LUFS outside [-19,-14]"
done

if [ "$SKIP_SERVER" != "1" ]; then
  echo "== S62: fresh local DB + migrate deploy =="
  rm -f "$DB_PATH" "$DB_PATH-journal" "$DB_PATH-wal" "$DB_PATH-shm"
  mkdir -p db
  if DATABASE_URL="file:${DB_PATH}" bunx prisma migrate deploy >/tmp/s62-migrate.log 2>&1; then
    echo "  ✓ migrations applied"
  else
    echo "  ✗ migrate deploy failed:"; tail -5 /tmp/s62-migrate.log; exit 1
  fi

  echo "== S62: standalone production server on :${PORT} =="
  # Fresh `next build` does NOT copy static assets into the standalone output.
  rm -rf .next/standalone/.next/static .next/standalone/public
  cp -r .next/static .next/standalone/.next/static
  cp -r public .next/standalone/public
  DATABASE_URL="file:${DB_PATH}" AUTH_SECRET="smoke-62-local-throwaway-secret" \
    NODE_ENV=production PORT="$PORT" node .next/standalone/server.js >/tmp/s62-server.log 2>&1 &
  SERVER_PID=$!
  trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
fi

HEALTH="000"
for T in $(seq 1 30); do
  HEALTH=$(curl -s -o /tmp/s62-health.json -w '%{http_code}' --max-time 8 "$BASE/api/health" || echo 000)
  [ "$HEALTH" = "200" ] && break
  sleep 1
done
if [ "$HEALTH" = "200" ]; then echo "  ✓ health 200"; else echo "  ✗ health=$HEALTH"; [ "$SKIP_SERVER" = "1" ] || tail -8 /tmp/s62-server.log; exit 1; fi

# --- V1: every clip served as a real asset -----------------------------------
echo "== V1: all 34 voice clips served over HTTP =="
ASSET_BAD=0
CLIPS=(dashboard ideas ideas-form scoring projects projects-form project-detail project-detail-form tasks tasks-form planner planner-form focus reports weekly-review experiments experiments-form decisions decisions-form evidence evidence-form finance finance-form opportunities opportunities-form profile risks risks-form assistant settings ai-status help login register)
for clip in "${CLIPS[@]}"; do
  meta=$(curl -s -o /dev/null -w '%{http_code} %{content_type} %{size_download}' "$BASE/audio/guides/$clip.mp3")
  code=$(echo "$meta" | cut -d' ' -f1); ctype=$(echo "$meta" | cut -d' ' -f2); size=$(echo "$meta" | cut -d' ' -f3)
  { [ "$code" = "200" ] && echo "$ctype" | rg -q 'audio' && [ "${size:-0}" -ge 300000 ]; } || { bad "  $clip.mp3 → $meta"; ASSET_BAD=$((ASSET_BAD+1)); }
done
[ "$ASSET_BAD" = "0" ] && ok "V1 all ${#CLIPS[@]} clips: 200 + audio/* + ≥300KB" || bad "V1 $ASSET_BAD clips failed asset truth"

echo "== S62: register + seed =="
REG_CODE="000"
for T in 1 2 3 4 5; do
  REG_CODE=$(curl -s -c /tmp/s62.txt -o /tmp/s62-reg.json -w '%{http_code}' \
    -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"name\":\"Smoke 62\"}")
  [ "$REG_CODE" = "200" ] && break
  echo "  · register attempt $T → HTTP $REG_CODE (waiting for the healthy window)"
  sleep 10
done
[ "$REG_CODE" = "200" ] || { echo "  ✗ register HTTP $REG_CODE"; cat /tmp/s62-reg.json; exit 1; }
echo "  ✓ registered $EMAIL"
SEED_CODE="000"
for T in 1 2 3; do
  SEED_CODE=$(curl -s -b /tmp/s62.txt -o /tmp/s62-seed.json -w '%{http_code}' -X POST "$BASE/api/demo/seed")
  { [ "$SEED_CODE" = "200" ] || [ "$SEED_CODE" = "409" ]; } && break
  echo "  · seed attempt $T → HTTP $SEED_CODE"
  sleep 10
done
{ [ "$SEED_CODE" = "200" ] || [ "$SEED_CODE" = "409" ]; } && echo "  ✓ demo workspace seeded (HTTP $SEED_CODE)" || { echo "  ✗ seed HTTP $SEED_CODE"; exit 1; }

echo "== S62: browser login =="
sleep 3
agent-browser set viewport 1440 900 >/dev/null 2>&1 || true
agent-browser cookies clear >/dev/null 2>&1 || true
agent-browser storage local clear >/dev/null 2>&1 || true
agent-browser open "$BASE/login" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1; sleep 1.5
LOGIN_OK=0
for T in 1 2 3 4 5; do
  agent-browser find label "ایمیل" fill "$EMAIL" >/dev/null 2>&1
  agent-browser find label "گذرواژه" fill "$PASS" >/dev/null 2>&1
  agent-browser find role button click --name "ورود" >/dev/null 2>&1
  agent-browser wait --url "/dashboard" --timeout 30000 >/dev/null 2>&1
  [ "$(agent-browser get url 2>/dev/null)" = "$BASE/dashboard" ] && { LOGIN_OK=1; break; }
  echo "  · login attempt $T failed — retrying in the healthy window"
  sleep 5
  agent-browser open "$BASE/login" >/dev/null 2>&1
  agent-browser wait --load networkidle >/dev/null 2>&1; sleep 2
done
[ "$LOGIN_OK" = "1" ] || { echo "  ✗ browser login failed"; exit 1; }
echo "  ✓ logged in"

waitfor "document.querySelector('nav[aria-label=\"ناوبری اصلی\"] a')?'YES':'NO'" 30 || true
sleep 1

echo "== M1: scoring page — updated v2 narration + real playback =="
agent-browser open "$BASE/scoring" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
waitfor "Array.prototype.some.call(document.querySelectorAll('button[aria-label=\"پخش راهنمای صوتی\"]'), function(x){return x.offsetParent})?'YES':'NO'" 20 || true
click_first_voice
sleep 2.5
M1a=$(caption_has "هشت معیار")
M1b=$(playing_count)
{ [ "$M1a" = "YES" ] && [ "${M1b:-0}" -ge 1 ]; } && ok "M1 caption shows the updated v2 narration («هشت معیار»), guide pressed" || bad "M1 caption=$M1a pressed=$M1b"

echo "== M2: caption «توقف» stops playback =="
click_stop
sleep 1.5
M2a=$(playing_count)
M2b=$(agent-browser eval "document.querySelector('[role=\"status\"]') ? 'YES' : 'NO'" 2>/dev/null | tail -1 | tr -d '"')
{ [ "${M2a:-9}" = "0" ] && [ "$M2b" = "NO" ]; } && ok "M2 stop button halts playback + closes the caption bar" || bad "M2 pressed=$M2a caption-exists=$M2b"

echo "== M3: ideas page — two registration paths narration =="
agent-browser open "$BASE/ideas" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
waitfor "Array.prototype.some.call(document.querySelectorAll('button[aria-label=\"پخش راهنمای صوتی\"]'), function(x){return x.offsetParent})?'YES':'NO'" 20 || true
click_first_voice
sleep 2
M3=$(caption_has "دریافت هوشمند ایده")
[ "$M3" = "YES" ] && ok "M3 caption shows the two-paths narration" || bad "M3 caption text wrong ($M3)"
click_stop
sleep 1

echo "== M4: help voice index — deep-profile narration =="
agent-browser open "$BASE/help" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
waitfor "document.body.textContent.indexOf('فرم ثبت ایده') >= 0 ? 'YES' : 'NO'" 20 || true
# The ideas-form row of the in-app voice index: compute its button index
# (the page-header guide is index 0, table rows follow), then a TRUSTED
# find-nth click — untrusted JS clicks cannot start audio in a fresh document.
VG_IDX=$(agent-browser eval '(() => { var all = Array.prototype.slice.call(document.querySelectorAll("button[aria-label=\"پخش راهنمای صوتی\"]")); var row = all.map(function(b,i){ return [b,i]; }).filter(function(p){ var el = p[0]; while (el && el.tagName !== "TR" && el.tagName !== "LI") el = el.parentElement; return el && el.textContent && el.textContent.indexOf("فرم ثبت ایده") >= 0; })[0]; return row ? String(row[1]) : "-1"; })()' 2>/dev/null | tail -1 | tr -d '"')
if [ "${VG_IDX:- -1}" -ge 0 ] 2>/dev/null; then
  agent-browser find nth "$VG_IDX" "$CLICK_FIRST_VG" click >/dev/null 2>&1
  sleep 2
  M4=$(caption_has "راه‌های درآمدی")
else
  M4="NOROW"
fi
[ "$M4" = "YES" ] && ok "M4 help index plays the deep-profile ideas-form narration" || bad "M4 deep-profile narration not reachable ($M4 idx=$VG_IDX)"
click_stop
sleep 1

echo "== M5: opportunities — market-research narration =="
agent-browser open "$BASE/opportunities" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
waitfor "Array.prototype.some.call(document.querySelectorAll('button[aria-label=\"پخش راهنمای صوتی\"]'), function(x){return x.offsetParent})?'YES':'NO'" 20 || true
click_first_voice
sleep 2
M5=$(caption_has "تاریخچه‌ی پژوهش")
[ "$M5" = "YES" ] && ok "M5 caption shows the market-research narration" || bad "M5 caption text wrong ($M5)"

echo "== M6: one voice at a time — dashboard guide replaces it =="
agent-browser open "$BASE/dashboard" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
waitfor "Array.prototype.some.call(document.querySelectorAll('button[aria-label=\"پخش راهنمای صوتی\"]'), function(x){return x.offsetParent})?'YES':'NO'" 20 || true
click_first_voice
sleep 2
M6a=$(caption_has "سه اقدام مهم امروز")
M6b=$(playing_count)
{ [ "$M6a" = "YES" ] && [ "${M6b:-9}" = "1" ]; } && ok "M6 caption switched to the dashboard narration, exactly ONE guide pressed" || bad "M6 caption=$M6a pressed=$M6b (the opportunities guide must be replaced, not overlapped)"
click_stop

echo "== E1: console errors =="
ERR_N="$(agent-browser errors 2>/dev/null | wc -l | tr -d ' ')"
if [ "${ERR_N:-9}" = "0" ]; then ok "E1 zero console errors"; else bad "E1 console error lines=$ERR_N"; agent-browser errors 2>/dev/null | head -5; fi

agent-browser close >/dev/null 2>&1 || true

echo ""
echo "== S62 SUMMARY: PASS=$PASS_COUNT FAIL=$FAIL_COUNT =="
if [ "$FAIL_COUNT" = "0" ]; then echo "S62: ALL GREEN"; exit 0; else echo "S62: RED — see above"; exit 1; fi
