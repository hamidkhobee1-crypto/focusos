#!/usr/bin/env bash
# Wave #78 probe — answer the owner's question with REAL production evidence:
#   «چرا استفاده از دیتا در زمان استفاده هوش مصنوعی خطا می دهد؟»
#
# Method (all read-only after one probe registration per domain):
#   1. health on both domains (honest bounded polling);
#   2. register a probe account (public API, same as every smoke wave);
#   3. GET /api/ai/status with the probe session — the AIRequest ledger is the
#      honest telemetry the app itself records: lastError (endpoint+model+
#      classification+detail), lastSuccess, and the 24h window aggregate.
#
# The ledger carries NO payload text and NO secrets (capDetail + redact at the
# source), so printing it here is safe and honest.
set -euo pipefail

DOMAINS=(
  "https://focusos.hamid-khobee1.workers.dev"
  "https://foco.xxx2.qzz.io"
)
STAMP=$(date +%s)
EMAIL="probe78-${STAMP}@probe.focusos.local"
PASS="probe78-pass-${STAMP}a9"

for BASE in "${DOMAINS[@]}"; do
  echo "=== $BASE ==="

  H_OK=0
  for i in 1 2 3 4 5; do
    H=$(curl -sS --max-time 20 "$BASE/api/health" || true)
    if [[ "$H" == *'"db":"ok"'* ]]; then H_OK=1; break; fi
    echo "  ...health retry $i (documented transient window)"; sleep 5
  done
  echo "  health: $H"

  REG=$(curl -sS --max-time 25 -c /tmp/probe78.cookies -o /tmp/probe78.reg.json -w '%{http_code}' \
    -X POST "$BASE/api/auth/register" \
    -H 'content-type: application/json' \
    -d "{\"name\":\"Probe 78\",\"email\":\"${EMAIL}\",\"password\":\"${PASS}\"}")
  echo "  register: $REG $(head -c 200 /tmp/probe78.reg.json)"

  STATUS=$(curl -sS --max-time 25 -b /tmp/probe78.cookies -o /tmp/probe78.ai-status.json -w '%{http_code}' \
    "$BASE/api/ai/status")
  echo "  ai/status: $STATUS"
  node -e '
    const fs = require("fs");
    try {
      const body = JSON.parse(fs.readFileSync("/tmp/probe78.ai-status.json", "utf8"));
      const s = body.data ?? body;
      console.log("  providers:", JSON.stringify(s.providers));
      console.log("  lastError:", JSON.stringify(s.lastError));
      console.log("  lastSuccess:", JSON.stringify(s.lastSuccess));
      console.log("  window24h:", JSON.stringify(s.window24h));
    } catch (e) { console.log("  (unparseable)", e.message); }
  '
done
echo "=== probe-78 done ==="
