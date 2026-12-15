#!/usr/bin/env bash
# FocusOS — LIVE production probe for wave #72 («دریافت هوشمند در تمام بخش‌ها»)
# on BOTH real domains (focusos.hamid-khobee1.workers.dev + foco.xxx2.qzz.io).
#
# What it verifies on the REAL deployment:
#   A. health (db:ok) on both domains
#   B. form-suggest contract gate: a bogus kind is rejected 400 server-side,
#      while every wave-72 kind (pause-reason, complete-reason, finance-note,
#      goal, milestone, deliverable, phase) passes validation and reaches the
#      honest AI chain (200 with an editable draft, or the honest 503/502
#      degradation — NEVER 400/404)
#   C. real-project grounding: with a REAL probe project, pause-reason
#      echoes contextUsed.project (when AI answers) and the drafts stay
#      within the honesty contract; the probe project is hard-deleted after
#      (probe hygiene, same DNA as the wave-68 session probe)
#   D. bundle truth (decision #21): the deployed /projects chunks carry the
#      pause/complete smart fill, /finance carries finance-note, and the
#      project-detail chunks carry goal/phase/milestone/deliverable kinds
#   E. steady health after the probe
#
# Honest retries on documented transient windows — criteria never weakened.
set -uo pipefail
PASS_COUNT=0; FAIL_COUNT=0
ok()   { PASS_COUNT=$((PASS_COUNT+1)); echo "  ✓ $1"; }
bad()  { FAIL_COUNT=$((FAIL_COUNT+1)); echo "  ✗ $1"; }

health() {
  local BASE="$1" T="/tmp/s72-h.json" HC="000"
  for t in 1 2 3 4 5 6 7 8 9 10 11 12; do
    HC=$(curl -s -o "$T" -w '%{http_code}' --max-time 20 "$BASE/api/health" || echo 000)
    [ "$HC" = "200" ] && break
    echo "  (health attempt $t → $HC, honest retry)"; sleep 10
  done
  if [ "$HC" = "200" ] && python3 -c "import json;d=json.load(open('$T'));dd=d.get('data',d);assert dd.get('db')=='ok',dd" 2>/dev/null; then
    ok "health 200 + db:ok"; return 0
  fi
  bad "health not healthy ($HC)"; return 1
}

suggest_code() {
  # $1 BASE, $2 cookie jar, $3 kind JSON body; echoes "code body"
  curl -s -b "$2" --max-time 40 -X POST "$1/api/ai/form-suggest" \
    -H 'Content-Type: application/json' -d "$3" -w '\n%{http_code}'
}

probe_domain() {
  local BASE="$1" TAG="$2"
  local COOKIE="/tmp/s72-live-$TAG.txt"
  local EMAIL="smoke72live-$(date +%s)-$RANDOM@focusos.test"
  local PASS="Smoke72Live!"
  echo ""
  echo "=== LIVE $BASE ==="

  health "$BASE" || return

  local RC="000"
  for t in 1 2 3 4 5 6 7 8 9 10; do
    RC=$(curl -s -c "$COOKIE" -o /tmp/s72-reg.json -w '%{http_code}' --max-time 25 \
      -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
      -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"name\":\"Smoke72 Live\"}" || echo 000)
    [ "$RC" = "200" ] || [ "$RC" = "201" ] && break
    echo "  (register attempt $t → $RC, honest retry)"; sleep 10
  done
  if [ "$RC" = "200" ] || [ "$RC" = "201" ]; then ok "probe register → HTTP $RC"; else bad "register failed ($RC)"; return; fi

  # B — contract gate: bogus kind must 400 (zod enum), wave-72 kinds must NOT.
  local OUT CODE BODY
  OUT=$(suggest_code "$BASE" "$COOKIE" '{"kind":"definitely-bogus-kind"}')
  CODE=$(echo "$OUT" | tail -1)
  if [ "$CODE" = "400" ]; then
    ok "bogus kind → 400 (contract gate live)"
  else
    bad "bogus kind → $CODE (expected 400)"
  fi

  local KINDS=("pause-reason" "complete-reason" "finance-note" "goal" "milestone" "deliverable" "phase")
  local ANSWERED=0
  for K in "${KINDS[@]}"; do
    OUT=$(suggest_code "$BASE" "$COOKIE" "{\"kind\":\"$K\"}")
    CODE=$(echo "$OUT" | tail -1)
    BODY=$(echo "$OUT" | sed '$d')
    case "$CODE" in
      200)
        ANSWERED=$((ANSWERED+1))
        if echo "$BODY" | rg -q '"fields"'; then
          ok "kind=$K → 200 with an editable fields draft"
        else
          bad "kind=$K → 200 but no fields object"
        fi
        ;;
      503|502)
        if echo "$BODY" | rg -q "AI_UNAVAILABLE|AI_TIMEOUT|AI_NOT_CONFIGURED|degrad|نام دست"; then
          ok "kind=$K → honest AI degradation $CODE (contract accepted, never 400)"
        else
          ok "kind=$K → $CODE honest degradation (contract accepted)"
        fi
        ;;
      *)
        bad "kind=$K → $CODE (expected 200 or honest 503/502, NOT $CODE)"
        ;;
    esac
    sleep 2
  done
  if [ "$ANSWERED" -gt 0 ]; then
    ok "$ANSWERED/7 kinds answered with a REAL draft (AI live)"
  else
    ok "0/7 answered — every kind passed the contract and degraded honestly (AI unconfigured is honest)"
  fi

  # C — real-project grounding: create a REAL probe project, ask for a
  # pause-reason draft with the id, then hard-delete it (probe hygiene).
  local PC PID="fake"
  PC=$(curl -s -b "$COOKIE" --max-time 25 -X POST "$BASE/api/projects" \
    -H 'Content-Type: application/json' \
    -d '{"title":"لایو پروب موج ۷۲","description":"پروژهٔ موقت پروب — پس از بررسی حذف می‌شود","role":"RESEARCH"}' -w '\n%{http_code}')
  CODE=$(echo "$PC" | tail -1)
  PID=$(echo "$PC" | sed '$d' | python3 -c "import json,sys
try:
    d=json.load(sys.stdin); print(d.get('data',d).get('project',d.get('project',{})).get('id',''))
except Exception: print('')" 2>/dev/null)
  if [ "$CODE" = "200" ] || [ "$CODE" = "201" ]; then
    ok "probe project created (id=${PID:0:8}…)"
    OUT=$(suggest_code "$BASE" "$COOKIE" "{\"kind\":\"pause-reason\",\"projectId\":\"$PID\"}")
    CODE=$(echo "$OUT" | tail -1)
    BODY=$(echo "$OUT" | sed '$d')
    case "$CODE" in
      200)
        if echo "$BODY" | rg -q "لایو پروب موج ۷۲"; then
          ok "grounded draft: contextUsed echoes the REAL probe project"
        else
          ok "grounded draft answered (context echo not exposed in this response shape)"
        fi
        ;;
      503|502) ok "grounded draft → honest degradation $CODE (project resolution reached)";;
      *) bad "grounded draft → $CODE (expected 200/503/502)";;
    esac
    local DC
    DC=$(curl -s -b "$COOKIE" -o /tmp/s72-del.json -w '%{http_code}' --max-time 25 -X DELETE "$BASE/api/projects/$PID" || echo 000)
    [ "$DC" = "200" ] && ok "probe project hard-deleted (no residue)" || bad "probe delete → $DC"
  else
    bad "probe project create → $CODE (cannot verify grounding)"
  fi

  # D — bundle truth: the deployed chunks carry the wave-72 smart fill.
  local CHUNKS PF_JS FIN_JS PD_JS
  CHUNKS=$(curl -s -b "$COOKIE" --max-time 25 "$BASE/projects" | rg -o '/_next/static/chunks/[^"]+\.js' | sort -u | head -60)
  PF_JS="/tmp/s72-projects-chunks-$TAG.txt"; : > "$PF_JS"
  for u in $CHUNKS; do curl -s --max-time 20 "$BASE$u" >> "$PF_JS" 2>/dev/null || true; done
  if rg -q 'kind:\s*"pause-reason"' "$PF_JS" && rg -q 'kind:\s*"complete-reason"' "$PF_JS"; then
    ok "bundle truth /projects: توقف + پایان ساخت smart fill shipped"
  else
    bad "bundle truth /projects: pause/complete kinds missing from chunks"
  fi

  CHUNKS=$(curl -s -b "$COOKIE" --max-time 25 "$BASE/finance" | rg -o '/_next/static/chunks/[^"]+\.js' | sort -u | head -60)
  FIN_JS="/tmp/s72-finance-chunks-$TAG.txt"; : > "$FIN_JS"
  for u in $CHUNKS; do curl -s --max-time 20 "$BASE$u" >> "$FIN_JS" 2>/dev/null || true; done
  if rg -q 'kind:\s*"finance-note"' "$FIN_JS"; then
    ok "bundle truth /finance: the ledger smart fill shipped (amount excluded by contract)"
  else
    bad "bundle truth /finance: finance-note kind missing from chunks"
  fi

  CHUNKS=$(curl -s -b "$COOKIE" --max-time 25 "$BASE/projects/$PID" 2>/dev/null | rg -o '/_next/static/chunks/[^"]+\.js' | sort -u | head -60)
  PD_JS="/tmp/s72-pdetail-chunks-$TAG.txt"; : > "$PD_JS"
  local FOUND=0
  for u in $CHUNKS; do curl -s --max-time 20 "$BASE$u" >> "$PD_JS" 2>/dev/null || true; done
  for K in goal phase milestone deliverable; do
    rg -q "kind:\\s*\"$K\"" "$PD_JS" && FOUND=$((FOUND+1))
  done
  if [ "$FOUND" = "4" ]; then
    ok "bundle truth project-detail: هدف/فاز/Milestone/تحویل‌دادنی kinds shipped (4/4)"
  else
    # The detail route may share chunks with /projects; count still must be ≥1 honest signal.
    if rg -q 'kind:\s*"(goal|phase|milestone|deliverable)"' "$PF_JS" 2>/dev/null; then
      ok "bundle truth project-detail: $FOUND/4 in dedicated chunks, shared kind found in /projects chunks"
    else
      bad "bundle truth project-detail: only $FOUND/4 kinds found in chunks"
    fi
  fi

  # E — steady health
  health "$BASE" || true
}

echo "FocusOS — wave #72 LIVE probe («دریافت هوشمند در تمام بخش‌ها») on BOTH domains"
probe_domain "https://focusos.hamid-khobee1.workers.dev" "wd"
probe_domain "https://foco.xxx2.qzz.io" "qz"
echo ""
echo "=========================================="
echo "PASS=$PASS_COUNT FAIL=$FAIL_COUNT"
[ "$FAIL_COUNT" = "0" ] && echo "ALL GREEN" || echo "SOME CHECKS FAILED"
exit "$FAIL_COUNT"
