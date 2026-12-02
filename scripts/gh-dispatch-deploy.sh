#!/usr/bin/env bash
# FocusOS — trigger deploy.yml (workflow_dispatch) and follow it to completion.
# Credentials: GITHUB_TOKEN env var only (never persisted). Prints secret
# NAMES only, never values. Output: run status + per-step conclusions +
# migration/deploy log excerpts (secrets are masked server-side by GitHub).
set -euo pipefail
REPO="hamidkhobee1-crypto/focusos"
API="https://api.github.com/repos/${REPO}"
AUTH=("Authorization: Bearer ${GITHUB_TOKEN}" "Accept: application/vnd.github+json")

gh() { curl -sS -H "${AUTH[0]}" -H "${AUTH[1]}" "$@"; }

echo "== 1. repo secrets (names + dates only) =="
gh "${API}/actions/secrets" | bun -e '
  const d = await Bun.stdin.text(); const j = JSON.parse(d);
  console.log(j.secrets.map(s => `${s.name} (updated ${s.updated_at.slice(0,10)})`).join("\n"));
'
echo "== 2. repo variables =="
gh "${API}/actions/variables" | bun -e '
  const d = await Bun.stdin.text(); const j = JSON.parse(d);
  console.log(j.variables.map(v => `${v.name}=${v.value}`).join("\n"));
'

echo "== 3. dispatch deploy.yml @ main =="
if [ "${SKIP_DISPATCH:-0}" != "1" ]; then
  code=$(curl -sS -o /dev/null -w '%{http_code}' -X POST \
    -H "${AUTH[0]}" -H "${AUTH[1]}" \
    "${API}/actions/workflows/deploy.yml/dispatches" \
    -d '{"ref":"main"}')
  case "$code" in
    204) echo "dispatch accepted (HTTP 204)";;
    *)   echo "dispatch FAILED (HTTP $code)"; exit 1;;
  esac
else
  echo "SKIP_DISPATCH=1 — following the most recent deploy.yml run"
fi

echo "== 4. waiting for run to appear =="
export EXPECT_SHA="$(git rev-parse HEAD)"
run_id=""
for i in $(seq 1 12); do
  sleep 5
  run_id=$(gh "${API}/actions/runs?event=workflow_dispatch&per_page=3" | bun -e '
    const d = await Bun.stdin.text(); const j = JSON.parse(d);
    for (const r of j.workflow_runs || []) {
      if (r.head_sha === process.env.EXPECT_SHA && r.name.includes("Deploy")) { console.log(r.id); break; }
    }
  ')
  [ -n "$run_id" ] && break
done
if [ -z "$run_id" ]; then
  echo "no run matched HEAD — falling back to newest deploy run"
  run_id=$(gh "${API}/actions/runs?event=workflow_dispatch&per_page=1" | bun -e '
    const d = await Bun.stdin.text(); const j = JSON.parse(d);
    const r = j.workflow_runs && j.workflow_runs[0];
    if (r) { console.error("fallback run:", r.id, r.head_sha, "created:", r.created_at); console.log(r.id); }
  ')
fi
if [ -z "$run_id" ]; then echo "no matching run found for HEAD"; exit 1; fi
echo "run_id=$run_id"

echo "== 5. polling run (timeout 20 min) =="
for i in $(seq 1 60); do
  sleep 20
  status=$(gh "${API}/actions/runs/${run_id}" | bun -e '
    const d = await Bun.stdin.text(); const j = JSON.parse(d);
    console.log(j.status + "|" + (j.conclusion || "-"));
  ')
  st=${status%%|*}; cc=${status##*|}
  echo "poll $i: status=$st conclusion=$cc"
  [ "$st" = "completed" ] && break
done

echo "== 6. step conclusions =="
gh "${API}/actions/runs/${run_id}/jobs" | bun -e '
  const d = await Bun.stdin.text(); const j = JSON.parse(d);
  for (const job of j.jobs) {
    console.log("job:", job.name, "→", job.conclusion);
    for (const s of job.steps) console.log(`  step: ${s.name} → ${s.conclusion}`);
  }
'

echo "== 7. log excerpts (migration + deploy) =="
log_url=$(gh "${API}/actions/runs/${run_id}" | bun -e '
  const d = await Bun.stdin.text(); const j = JSON.parse(d);
  process.stdout.write(j.logs_url || "");
')
if [ -n "$log_url" ]; then
  tmplog=$(mktemp)
  curl -sSL -H "${AUTH[0]}" -H "${AUTH[1]}" "$log_url" -o "$tmplog"
  rg -i "migrations found|skip \(already applied\)|applied:|migration: OK|tables:|Uploaded|Deployed|Current Version|Worker .+ (uploaded|deployed)|error|failed" "$tmplog" | head -40 || true
  rm -f "$tmplog"
else
  echo "(logs_url unavailable — check step conclusions above)"
fi
