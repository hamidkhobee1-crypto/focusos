#!/usr/bin/env bash
# FocusOS public smoke test: register fresh user -> verify /help v1.1 content
# -> ask the AI assistant a real Persian question -> print honest evidence.
set -u
BASE="https://focusos.hamid-khobee1.workers.dev"
JAR="/tmp/fos-smoke-cookies.txt"
ORIGIN="https://focusos.hamid-khobee1.workers.dev"
STAMP="$(date +%s)"
EMAIL="smoke-assist-${STAMP}@example.com"
PASS="Sm0ke-Test-1404!"

echo "== 1) homepage =="
h=$(curl -s -o /tmp/fos-home.html -w '%{http_code}' "$BASE/")
echo "GET / -> $h"

echo "== 2) register fresh user =="
r=$(curl -s -c "$JAR" -X POST "$BASE/api/auth/register" \
  -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d "{\"name\":\"Smoke Assistant\",\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" \
  -w '\nHTTP=%{http_code}')
echo "$r" | tail -1
echo "$r" | head -c 200; echo

echo "== 3) /help must contain v1.1 markers =="
hc=$(curl -s -b "$JAR" -o /tmp/fos-help.html -w '%{http_code}' "$BASE/help")
echo "GET /help -> $hc"
for marker in "دستیار هوشمند" "مثال واقعی" "کیف دست" "هر سن" "۷۰ ساله" "۱۷ ساله"; do
  if rg -q "$marker" /tmp/fos-help.html; then echo "  marker OK: $marker"; else echo "  marker MISSING: $marker"; fi
done

echo "== 4) assistant: real Persian question =="
a=$(curl -s -b "$JAR" -X POST "$BASE/api/assistant" \
  -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d '{"messages":[{"role":"user","content":"سلام! من تازه‌کارم؛ از کجا شروع کنم؟"}]}' \
  -w '\nHTTP=%{http_code}')
echo "$a" | tail -1
echo "$a" | head -c 1200; echo

echo "== 5) assistant: scoring question (fallback-check) =="
a2=$(curl -s -b "$JAR" -X POST "$BASE/api/assistant" \
  -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d '{"messages":[{"role":"user","content":"وزن معیارهای امتیازدهی چطور محاسبه می‌شود؟"}]}' \
  -w '\nHTTP=%{http_code}')
echo "$a2" | tail -1
echo "$a2" | head -c 1200; echo

echo "== 6) unauthenticated assistant must be 401 =="
a3=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/assistant" \
  -H "Content-Type: application/json" -H "Origin: $ORIGIN" \
  -d '{"messages":[{"role":"user","content":"test"}]}')
echo "POST /api/assistant (no cookie) -> $a3"
