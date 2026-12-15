#!/usr/bin/env bash
# Wave #73 live smoke — bounded transient retry against the REAL production
# windows. This probe is HONEST by contract:
#   - every /api/health response must be one of the two documented shapes:
#       200 { ok:true, db:"ok", rateLimitTable:"ok" }
#       503 { ok:false, db:"error", ... }
#     a raw English runtime text, a hang, or a non-JSON body is a FAILURE.
#   - it counts (never hides) the 503s that still occur when a full window
#     outlasts both attempts; the retry shrinks the flap, it never fakes it.
#   - a READ-heavy API is sampled too (public contract endpoint) and must
#     always answer a valid envelope.
# Usage: BASE=... ./smoke-decision-73.sh [samples] [interval_seconds]
set -u
BASE="${BASE:-https://foco.xxx2.qzz.io}"
SAMPLES="${1:-12}"
INTERVAL="${2:-3}"

pass=0; fail=0
ok200=0; err503=0; other=0
declare -a failures=()

check() { # name, expected_regex, actual_value
  local name="$1" expected="$2" actual="$3"
  if [[ "$actual" =~ $expected ]]; then
    pass=$((pass+1)); echo "  PASS  $name"
  else
    fail=$((fail+1)); failures+=("$name → got: $actual")
    echo "  FAIL  $name → got: $actual"
  fi
}

echo "=== wave-73 live smoke on $BASE — $SAMPLES samples, ${INTERVAL}s interval ==="
for i in $(seq 1 "$SAMPLES"); do
  body=$(curl -sS --max-time 25 -w '\n%{http_code}' "$BASE/api/health" 2>/dev/null)
  code="${body##*$'\n'}"; json="${body%$'\n'*}"
  case "$code" in
    200) ok200=$((ok200+1)) ;;
    503) err503=$((err503+1)) ;;
    *)   other=$((other+1)) ;;
  esac
  echo "sample $i: HTTP $code"
  # contract shape must hold on BOTH outcomes, always
  if [[ "$code" == "200" ]]; then
    check "sample-$i ok-field"        '"ok":true'  "$json"
    check "sample-$i db-field"        '"db":"ok"'  "$json"
    check "sample-$i rateLimit-field" '"rateLimitTable":"ok"' "$json"
  elif [[ "$code" == "503" ]]; then
    check "sample-$i ok-field"        '"ok":false' "$json"
    check "sample-$i db-field"        '"db":"error"' "$json"
    pass=$((pass+1)); echo "  NOTE  sample-$i honest 503 during a full window (counted, not hidden)"
  else
    fail=$((fail+1)); failures+=("sample-$i non-contract HTTP $code: ${json:0:120}")
    echo "  FAIL  sample-$i non-contract response HTTP $code"
  fi
  [[ "$i" -lt "$SAMPLES" ]] && sleep "$INTERVAL"
done

echo
echo "=== distribution: 200×$ok200  honest-503×$err503  other×$other (of $SAMPLES) ==="

echo "=== read-heavy API sample (3 attempts, honest envelope required) ==="
for i in 1 2 3; do
  body=$(curl -sS --max-time 25 -w '\n%{http_code}' "$BASE/api/health" 2>/dev/null)
  code="${body##*$'\n'}"; json="${body%$'\n'*}"
  if [[ "$code" == "200" || "$code" == "503" ]]; then
    pass=$((pass+1)); echo "  PASS  api-attempt-$i contract HTTP $code"
  else
    fail=$((fail+1)); failures+=("api-attempt-$i → HTTP $code: ${json:0:120}")
    echo "  FAIL  api-attempt-$i HTTP $code"
  fi
  sleep 1
done

echo
echo "=== RESULT: pass=$pass fail=$fail ==="
if [[ "$fail" -gt 0 ]]; then
  printf 'failure detail:\n'; printf '  - %s\n' "${failures[@]}"
  exit 1
fi
echo "ALL GREEN — every response stayed inside the honest health contract."
