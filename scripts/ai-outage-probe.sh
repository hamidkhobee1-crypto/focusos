#!/usr/bin/env bash
# پروب فاصله‌دار سلامت زنجیرهٔ AI روی production — تشخیص گذرایی یا پایداریِ
# قطعی AI_UNAVAILABLE. چهار نوبت با فاصلهٔ ۹۰ ثانیه؛ دو مسیر مستقل:
#   a) suggest-scores (زنجیرهٔ JSON کامل: binding × مدل‌ها × ۲ تلاش + provider)
#   b) assistant (مسیر متنیِ دستیار شناور، همان پاها)
set -u
BASE="https://focusos.hamid-khobee1.workers.dev"
JAR="/tmp/fos-smoke-2428-cookies.txt"
ORIGIN="$BASE"
IDEA_ID=$(python3 -c "
import re
log = open('/tmp/smoke-run.log', encoding='utf-8').read()
m = re.search(r'idea id: (\S+)', log)
print(m.group(1) if m else '')
")
for i in 1 2 3 4; do
  ts=$(date +%H:%M:%S)
  s1=$(curl -s -m 150 -o /tmp/probe-sugg.json -w '%{http_code} %{time_total}' -b "$JAR" \
    -X POST "$BASE/api/ideas/suggest-scores" -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
    -d "{\"ideaId\":\"$IDEA_ID\"}")
  s2=$(curl -s -m 90 -o /tmp/probe-assist.json -w '%{http_code} %{time_total}' -b "$JAR" \
    -X POST "$BASE/api/assistant" -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
    -d '{"messages":[{"role":"user","content":"سلام"}]}')
  c1=$(python3 -c "
import json
try:
    d = json.load(open('/tmp/probe-sugg.json'))
    print(d.get('error', {}).get('code', 'OK') if not d.get('ok') else 'OK')
except Exception as e:
    print('parse-fail')
")
  c2=$(python3 -c "
import json
try:
    d = json.load(open('/tmp/probe-assist.json'))
    print(d.get('error', {}).get('code', 'OK') if not d.get('ok') else 'OK')
except Exception:
    print('parse-fail')
")
  echo "[$ts] suggest-scores: $s1 ($c1) | assistant: $s2 ($c2)"
  [ "$i" != "4" ] && sleep 90
done
