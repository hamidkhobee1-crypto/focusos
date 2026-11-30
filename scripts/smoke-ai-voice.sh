#!/usr/bin/env bash
# FocusOS public smoke test for the AI-autofill + voice-guide release (d8f3d70):
# register fresh user -> voice MP3s served -> idea autofill (real AI JSON) ->
# score suggestion on a real idea -> task suggestion on a real project ->
# 401 guards for all three new endpoints -> help page voice section.
set -u
BASE="https://focusos.hamid-khobee1.workers.dev"
JAR="/tmp/fos-smoke-ai-cookies.txt"
ORIGIN="$BASE"
STAMP="$(date +%s)"
EMAIL="smoke-ai-${STAMP}@example.com"
PASS="Sm0ke-Test-1404!"

echo "== 1) register fresh user =="
r=$(curl -s -c "$JAR" -X POST "$BASE/api/auth/register" \
  -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d "{\"name\":\"Smoke AI\",\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" \
  -w '\nHTTP=%{http_code}')
echo "$r" | tail -1

echo "== 2) voice guides served as static assets =="
for clip in dashboard help ideas-form; do
  out=$(curl -s -b "$JAR" -o "/tmp/fos-voice-$clip.mp3" -w '%{http_code} %{content_type} %{size_download}' "$BASE/audio/guides/$clip.mp3")
  echo "  /audio/guides/$clip.mp3 -> $out"
done

echo "== 3) idea autofill: real AI completion from a title =="
a=$(curl -s -b "$JAR" -X POST "$BASE/api/ideas/autofill" \
  -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d '{"title":"فروشگاه آنلاین کیف دست‌دوز"}' \
  -w '\nHTTP=%{http_code}')
echo "$a" | tail -1
python3 - "$a" <<'PY'
import json, sys
body = sys.argv[1]
payload = body.rsplit("\nHTTP=", 1)[0]
try:
    d = json.loads(payload)
    inner = d.get("data", d)
    f = inner.get("fields", {})
    print("  source model:", inner.get("source"))
    for k in ["description","problem","targetCustomer","revenueModel","capitalNotes","difficultyNotes","riskNotes","category","tags"]:
        v = f.get(k)
        ok = "OK" if v else "MISSING"
        preview = (v[:60] + "…") if isinstance(v, str) and len(v) > 60 else v
        print(f"  {ok:8s} {k}: {preview}")
    print("  ALL_FIELDS_PRESENT:", all(f.get(k) for k in ["description","problem","targetCustomer","revenueModel","capitalNotes","difficultyNotes","riskNotes","category","tags"]))
except Exception as e:
    print("  PARSE FAIL:", e, payload[:300])
PY

echo "== 4) create real idea -> score suggestion =="
i=$(curl -s -b "$JAR" -X POST "$BASE/api/ideas" \
  -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d '{"title":"فروشگاه آنلاین کیف دست‌دوز","description":"فروش کیف دست‌دوز با طراحی محدود","problem":"دسترسی به کیف دست‌دوز اصل سخت است","targetCustomer":"خانم‌های ۲۵ تا ۴۵ سال","revenueModel":"فروش مستقیم آنلاین","capitalNotes":"۱۵ میلیون تومان","difficultyNotes":"تأمین پایدار","riskNotes":"نوسان قیمت مواد","category":"فروشگاه آنلاین","tags":["کیف","دست‌دوز"]}' \
  -w '\nHTTP=%{http_code}')
IDEA_ID=$(echo "$i" | head -n -1 | python3 -c "import json,sys; print(json.load(sys.stdin).get('data',{}).get('idea',{}).get('id',''))" 2>/dev/null || true)
echo "  create idea HTTP=$(echo "$i" | tail -1) ideaId=${IDEA_ID:-none}"
if [ -n "${IDEA_ID:-}" ]; then
  s=$(curl -s -b "$JAR" -X POST "$BASE/api/ideas/suggest-scores" \
    -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
    -d "{\"ideaId\":\"$IDEA_ID\"}" -w '\nHTTP=%{http_code}')
  echo "$s" | tail -1
  python3 - "$s" <<'PY'
import json, sys
body = sys.argv[1]
payload = body.rsplit("\nHTTP=", 1)[0]
try:
    inner = json.loads(payload)
    inner = inner.get("data", inner)
    sug = inner.get("suggestion", {})
    keys = ["revenue","feasibility","capital","automation","customerReach","speed"]
    scores = {k: sug.get(k, {}).get("score") for k in keys}
    print("  source model:", inner.get("source"))
    print("  scores:", scores)
    snapped = all(v is not None and 0 <= v <= 100 and v % 5 == 0 for v in scores.values())
    print("  rationale:", (sug.get("rationale") or "")[:120])
    print("  ALL_SIX_SCORES_ON_GRID:", snapped and bool(sug.get("rationale")))
except Exception as e:
    print("  PARSE FAIL:", e, payload[:300])
PY
fi

echo "== 5) create project -> task suggestion =="
p=$(curl -s -b "$JAR" -X POST "$BASE/api/projects" \
  -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d '{"title":"راه‌اندازی فروشگاه کیف دست‌دوز","description":"از ایده تا اولین ۱۰ فروش","targetMetric":"اولین ۱۰ فروش"}' \
  -w '\nHTTP=%{http_code}')
PROJ_ID=$(echo "$p" | head -n -1 | python3 -c "import json,sys; print(json.load(sys.stdin).get('data',{}).get('project',{}).get('id',''))" 2>/dev/null || true)
echo "  create project HTTP=$(echo "$p" | tail -1) projectId=${PROJ_ID:-none}"
if [ -n "${PROJ_ID:-}" ]; then
  t=$(curl -s -b "$JAR" -X POST "$BASE/api/tasks/suggest" \
    -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
    -d "{\"projectId\":\"$PROJ_ID\"}" -w '\nHTTP=%{http_code}')
  echo "$t" | tail -1
  python3 - "$t" <<'PY'
import json, sys
body = sys.argv[1]
payload = body.rsplit("\nHTTP=", 1)[0]
try:
    inner = json.loads(payload)
    inner = inner.get("data", inner)
    tasks = inner.get("suggestions", [])
    print("  source model:", inner.get("source"))
    print("  note:", (inner.get("note") or "")[:100])
    for t in tasks[:5]:
        print(f"   - [{t.get('priority')}] {t.get('title')} ({t.get('estimatedMinutes')}min)")
    ok = 2 <= len(tasks) <= 6 and all(t.get("estimatedMinutes") and t.get("priority") in ("LOW","MEDIUM","HIGH","CRITICAL") for t in tasks)
    print("  TASKS_VALID:", ok)
except Exception as e:
    print("  PARSE FAIL:", e, payload[:300])
PY
fi

echo "== 6) 401 guards on the three new endpoints (no cookie) =="
for ep in "api/ideas/autofill" "api/ideas/suggest-scores" "api/tasks/suggest"; do
  code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/$ep" \
    -H "Content-Type: application/json" -H "Origin: $ORIGIN" -d '{}')
  echo "  POST /$ep (unauthenticated) -> $code"
done

echo "== 7) /help still serves voice-guide section =="
curl -s -b "$JAR" -o /tmp/fos-help2.html "$BASE/help"
for marker in "راهنمای صوتی فارسی" "نورال فارسی" "تکمیل خودکار"; do
  if rg -q "$marker" /tmp/fos-help2.html; then echo "  marker OK: $marker"; else echo "  marker MISSING: $marker"; fi
done

echo "== DONE =="
