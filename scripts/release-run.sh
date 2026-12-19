#!/usr/bin/env bash
# FocusOS — one-command release chain for v0.24.0 (waves 88+89+90).
# Contract (documented since v0.19.0/v0.21.0): push main → push the tag (tag
# must equal package.json — the release.yml honesty gate) → CI checks on the
# head SHA → official Release workflow on the tag → Deploy dispatched on the
# TAG ref (never main — the released artifact is the tag) → dual-domain live
# smoke (scripts/smoke-decision-90.sh, REAL probe data, never demo data).
# Credentials: GITHUB_TOKEN env var only (repo + workflow scopes) — consumed
# here as an inline credential helper / header, never written to disk, never
# printed. Every red is printed verbatim and stops the chain — nothing is
# retried away.
# Usage: GITHUB_TOKEN=<PAT> bash scripts/release-run.sh vX.Y.Z
# The live verifier for the wipe path is scripts/smoke-decision-90.sh —
# wave #91 reruns it unchanged (its wipe criteria ARE the live proof).
set -euo pipefail

REPO="hamidkhobee1-crypto/focusos"
API="https://api.github.com/repos/${REPO}"
TAG="${1:?usage: bash scripts/release-run.sh vX.Y.Z}"
SHA="$(git rev-parse HEAD)"
PKG_VERSION="$(node -p "require('./package.json').version")"

: "${GITHUB_TOKEN:?GITHUB_TOKEN env var required (PAT: repo contents read/write + workflow dispatch) — never hardcode it}"
AUTH=("Authorization: Bearer ${GITHUB_TOKEN}" "Accept: application/vnd.github+json")
ghapi() { curl -sS -H "${AUTH[0]}" -H "${AUTH[1]}" "$@"; }

echo "== 0. local coherence (tag=version AT the tag, tag inside HEAD's history, tree clean) =="
TAG_SHA="$(git rev-parse "${TAG}^{commit}")"
TAG_PKG="$(git show "${TAG}:package.json" | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).version")"
[ "$TAG_PKG" = "${TAG#v}" ] || { echo "FATAL: package.json at ${TAG} is ${TAG_PKG}, expected ${TAG#v}"; exit 1; }
[ "$PKG_VERSION" = "${TAG#v}" ] || { echo "FATAL: package.json at HEAD is ${PKG_VERSION}, expected ${TAG#v}"; exit 1; }
git merge-base --is-ancestor "${TAG_SHA}" "${SHA}" || { echo "FATAL: tag ${TAG} (${TAG_SHA}) is not inside HEAD's history (${SHA})"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "FATAL: dirty tree"; exit 1; }
echo "coherent: ${TAG} → ${TAG_SHA} inside main (${SHA}); package.json ${PKG_VERSION} at both; tree clean"

echo "== 1. push main + tag (fast-forward only, never forced) =="
push_out=$(git -c credential.helper='!f() { echo "username=x-access-token"; echo "password=${GITHUB_TOKEN}"; }; f' \
  push origin "HEAD:main" 2>&1) || { echo "FATAL: push main failed, verbatim:"; echo "$push_out"; exit 1; }
echo "$push_out" | grep -v "^remote:" || true
push_out=$(git -c credential.helper='!f() { echo "username=x-access-token"; echo "password=${GITHUB_TOKEN}"; }; f' \
  push origin "$TAG" 2>&1) || { echo "FATAL: push ${TAG} failed, verbatim:"; echo "$push_out"; exit 1; }
echo "$push_out" | grep -v "^remote:" || true
echo "pushed main (${SHA}) + ${TAG}"
GIT_AUTH=(-c 'credential.helper=!f() { echo "username=x-access-token"; echo "password=${GITHUB_TOKEN}"; }; f')
REMOTE_MAIN="$(git "${GIT_AUTH[@]}" ls-remote origin refs/heads/main | cut -f1)"
[ "$REMOTE_MAIN" = "$SHA" ] || { echo "FATAL: remote main is ${REMOTE_MAIN}, expected ${SHA}"; exit 1; }
[ "$(git "${GIT_AUTH[@]}" ls-remote origin "refs/tags/${TAG}" | cut -f1)" = "$TAG_SHA" ] || { echo "FATAL: remote tag ${TAG} does not match ${TAG_SHA}"; exit 1; }
echo "remote verified: main=${REMOTE_MAIN}, tag ${TAG} present"

wait_run() { # workflow_name_filter event expected_sha -> prints run id; polls until it appears
  local filter="$1" event="$2" expect="$3" run_id="" i
  for i in $(seq 1 30); do
    sleep 10
    run_id=$(ghapi "${API}/actions/runs?per_page=15" | jq -r --arg n "$filter" --arg e "$event" --arg s "$expect" '[.workflow_runs[] | select((.name|contains($n)) and .head_sha==$s and .event==$e)][0].id // empty')
    [ -n "$run_id" ] && break
  done
  [ -n "$run_id" ] || { echo "FATAL: no ${filter} run appeared for sha ${expect}"; exit 1; }
  echo "$run_id"
}

poll_run() { # run_id label -> waits completed; exits nonzero on failure
  local run_id="$1" label="$2" i st cc
  for i in $(seq 1 90); do
    sleep 20
    read -r st cc <<<"$(ghapi "${API}/actions/runs/${run_id}" | jq -r '.status + " " + (.conclusion // "-")')"
    echo "  [${label}] poll $i: status=$st conclusion=$cc"
    [ "$st" = "completed" ] && break
  done
  if [ "$cc" != "success" ]; then
    echo "FATAL: ${label} finished with conclusion=${cc} — recording verbatim, not hiding:"
    ghapi "${API}/actions/runs/${run_id}/jobs" | jq -r '.jobs[] | "job: \(.name) → \(.conclusion)", (.steps[] | select((.conclusion != "success") and (.conclusion != "skipped")) | "  step: \(.name) → \(.conclusion)")'
    exit 1
  fi
  echo "  ${label}: SUCCESS"
}

echo "== 2. CI (quality + supply-chain) on ${SHA} =="
CI_RUN=$(wait_run "CI" "push" "$SHA")
poll_run "$CI_RUN" "ci-push"

echo "== 3. official Release on ${TAG} (sha ${TAG_SHA}) =="
REL_RUN=$(wait_run "Release" "push" "$TAG_SHA")
poll_run "$REL_RUN" "release"

echo "== 4. dispatch Deploy on ref=${TAG} =="
code=$(curl -sS -o /dev/null -w '%{http_code}' -X POST \
  -H "${AUTH[0]}" -H "${AUTH[1]}" \
  "${API}/actions/workflows/deploy.yml/dispatches" \
  -d "{\"ref\":\"${TAG}\"}")
[ "$code" = "204" ] || { echo "FATAL: dispatch rejected (HTTP $code)"; exit 1; }
echo "dispatch accepted (HTTP 204)"
DEP_RUN=$(wait_run "Deploy" "workflow_dispatch" "$TAG_SHA")
echo "deploy run: ${DEP_RUN}"
poll_run "$DEP_RUN" "deploy"

echo "== 5. dual-domain live smoke (REAL probe, both domains) =="
unset GITHUB_TOKEN
bash scripts/smoke-decision-90.sh
echo "== RELEASE CHAIN COMPLETE: ${TAG} deployed and smoked on both domains =="
