#!/usr/bin/env bash
# FocusOS — LIVE production probe for wave #70 («گویش‌های دیگر» — پاسخ
# صادقانه + سرعت پخش واقعی) on BOTH real domains
# (focusos.hamid-khobee1.workers.dev + foco.xxx2.qzz.io).
#
# What it verifies on the REAL deployment:
#   A. health (db:ok) on both domains
#   B. voice contract intact: the guide MP3s and both speaker samples are
#      still real audio served with 200 (the wave adds a speed KNOB, it
#      must never touch the MP3 packs)
#   C. bundle truth (decision #21 — client-rendered pages): the /settings
#      chunks WITH the probe cookie carry the speed card («سرعت پخش
#      راهنمای صوتی», the four rate options ۰٫۷۵×..۱٫۵×) AND the honest
#      «گویش‌های دیگر» boundary (the provider has exactly two real Persian
#      voices; no fabricated accents) AND the device-local storage key
#      (focusos.voiceSpeed) AND the player wiring (playbackRate)
#   D. honest probe-account hygiene: nothing server-side is mutated by this
#      wave (all prefs are device-local), so the account is registered,
#      used for authenticated page fetches, and left clean; steady health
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
  local COOKIE="/tmp/s70-live-$TAG.txt"
  local EMAIL="smoke70live-$(date +%s)-$RANDOM@focusos.test"
  local PASS="Smoke70Live!"
  echo ""
  echo "=== LIVE $BASE ==="

  local HC="000"
  for t in 1 2 3 4 5; do
    HC=$(curl -s -o /tmp/s70-health.json -w '%{http_code}' --max-time 20 "$BASE/api/health" || echo 000)
    [ "$HC" = "200" ] && break
    echo "  (health attempt $t → $HC, honest retry)"; sleep 6
  done
  if [ "$HC" = "200" ] && python3 -c "import json;d=json.load(open('/tmp/s70-health.json'));dd=d.get('data',d);assert dd.get('db')=='ok',dd" 2>/dev/null; then
    ok "health 200 + db:ok"
  else
    bad "health not healthy ($HC)"; return
  fi

  # B — the voice contract must be intact: real MP3s still served (guides
  # + both speaker samples). Byte truth: 200 + audio/mpeg + non-trivial size.
  local AUDIO_OK=1
  for clip in "audio/guides/dashboard.mp3" "audio/voice-samples/dilara.mp3" "audio/voice-samples/farid.mp3"; do
    local AC
    AC=$(curl -s -o /tmp/s70-audio.bin -w '%{http_code} %{content_type} %{size_download}' --max-time 25 "$BASE/$clip" || echo "000")
    local CODE TYPE SIZE
    CODE=$(echo "$AC" | cut -d' ' -f1)
    TYPE=$(echo "$AC" | cut -d' ' -f2)
    SIZE=$(echo "$AC" | cut -d' ' -f3)
    if [ "$CODE" = "200" ] && [[ "$TYPE" == audio/* ]] && [ "${SIZE:-0}" -gt 20000 ]; then
      ok "voice asset intact: /$clip → $CODE $TYPE ${SIZE}B"
    else
      bad "voice asset broken: /$clip → $AC"
      AUDIO_OK=0
    fi
  done
  [ "$AUDIO_OK" = "1" ] || bad "voice contract damaged by wave 70"

  # Register a fresh probe account (real session) for authenticated pages
  local RC="000"
  for t in 1 2 3; do
    RC=$(curl -s -c "$COOKIE" -o /tmp/s70-reg.json -w '%{http_code}' --max-time 25 \
      -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
      -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"name\":\"Smoke70 Live\"}" || echo 000)
    [ "$RC" = "200" ] || [ "$RC" = "201" ] && break
    echo "  (register attempt $t → $RC, honest retry)"; sleep 4
  done
  if [ "$RC" = "200" ] || [ "$RC" = "201" ]; then ok "probe register → HTTP $RC"; else bad "register failed ($RC)"; return; fi

  # C — bundle truth (decision #21: client-rendered pages → chunk truth).
  # Fetch WITH the probe cookie: unauthenticated requests 307 to /login.
  local C1
  C1=$(curl -s -b "$COOKIE" --max-time 25 "$BASE/settings" | rg -o '/_next/static/chunks/[^"]+\.js' | sort -u | head -40)
  local SET_JS="/tmp/s70-set-chunks-$TAG.txt"
  : > "$SET_JS"
  for u in $C1; do curl -s --max-time 20 "$BASE$u" >> "$SET_JS" 2>/dev/null || true; done

  if rg -q "سرعت پخش راهنمای صوتی" "$SET_JS" && rg -q "settings-voice-speed" "$SET_JS"; then
    ok "bundle truth /settings: the speed card shipped (title + control id)"
  else
    bad "bundle truth /settings: speed card missing"
  fi

  if rg -q "۰٫۷۵" "$SET_JS" && rg -q "۱٫۲۵" "$SET_JS" && rg -q "۱٫۵" "$SET_JS" && rg -q "ریتم استودیویی" "$SET_JS"; then
    ok "bundle truth /settings: all four honest rate options (0.75/1/1.25/1.5) present"
  else
    bad "bundle truth /settings: the four rate options are incomplete"
  fi

  if rg -q "دو صدای واقعی فارسی" "$SET_JS" && rg -q "گویش جعلی بسازیم" "$SET_JS"; then
    ok "bundle truth /settings: the honest «گویش‌های دیگر» boundary shipped verbatim"
  else
    bad "bundle truth /settings: the honest dialect boundary is missing or weakened"
  fi

  if rg -q "focusos\.voiceSpeed" "$SET_JS" && rg -q "playbackRate" "$SET_JS"; then
    ok "bundle truth /settings: device-local pref key + player playbackRate wiring live"
  else
    bad "bundle truth /settings: pref key or player wiring missing from the deployed bundle"
  fi

  # D — steady health
  HC=$(curl -s -o /tmp/s70-health2.json -w '%{http_code}' --max-time 20 "$BASE/api/health" || echo 000)
  if [ "$HC" = "200" ] && python3 -c "import json;d=json.load(open('/tmp/s70-health2.json'));dd=d.get('data',d);assert dd.get('db')=='ok',dd" 2>/dev/null; then
    ok "steady health after probe"
  else
    bad "steady health check failed ($HC)"
  fi
}

echo "FocusOS — wave #70 LIVE probe (honest dialects + playback speed) on BOTH domains"
probe_domain "https://focusos.hamid-khobee1.workers.dev" "wd"
probe_domain "https://foco.xxx2.qzz.io" "qz"
echo ""
echo "=========================================="
echo "PASS=$PASS_COUNT FAIL=$FAIL_COUNT"
[ "$FAIL_COUNT" = "0" ] && echo "ALL GREEN" || echo "SOME CHECKS FAILED"
exit "$FAIL_COUNT"
