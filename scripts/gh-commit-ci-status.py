#!/usr/bin/env python3
"""FocusOS — per-commit CI status via the GitHub REST API.

Reads GITHUB_TOKEN from env (never hardcoded, never printed). For a given
commit SHA prints every Actions workflow run (name/status/conclusion/event)
and every check run (the per-gate lint/typecheck/test/build verdicts).
An API rejection prints the status code verbatim — never a guess.

Usage:
  GITHUB_TOKEN=<token> python3 scripts/gh-commit-ci-status.py <sha> [<sha>...]
No credentials are ever printed.
"""
import json
import os
import sys
import urllib.request

REPO = "hamidkhobee1-crypto/focusos"
BASE = f"https://api.github.com/repos/{REPO}"


def api(path, token):
    req = urllib.request.Request(
        BASE + path,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "focusos-ci-status-probe",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r), None
    except urllib.error.HTTPError as e:
        return None, f"HTTP {e.code}: {e.read().decode()[:200]}"


def commit_label(token, sha):
    res, err = api(f"/commits/{sha}", token)
    if err or not res:
        return sha[:7], (err or "unknown error")
    msg = (res.get("commit") or {}).get("message") or ""
    first = msg.splitlines()[0][:90] if msg else "(no message)"
    return f"{sha[:7]} ({first})", None


def runs_for(token, sha):
    res, err = api(f"/actions/runs?head_sha={sha}&per_page=30", token)
    if err or not res:
        return None, err
    return (res.get("workflow_runs") or []), None


def checks_for(token, sha):
    res, err = api(f"/commits/{sha}/check-runs?per_page=50", token)
    if err or not res:
        return None, err
    return (res.get("check_runs") or []), None


def main():
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if not token:
        sys.exit("GITHUB_TOKEN env var required (never hardcode)")
    if len(sys.argv) < 2:
        sys.exit("usage: gh-commit-ci-status.py <sha> [<sha>...]")
    for sha in sys.argv[1:]:
        label, err = commit_label(token, sha)
        print(f"\n===== COMMIT {label}" + (f" | LABEL ERR {err}" if err else "") + " =====")
        runs, err = runs_for(token, sha)
        if err:
            print(f"  RUNS QUERY ERROR: {err}")
        elif runs is not None:
            print(f"  workflow runs: {len(runs)}")
            for r in runs:
                print(
                    f"    run {r.get('id')} | {r.get('name')} | {r.get('status')}"
                    f" | conclusion={r.get('conclusion')} | event={r.get('event')}"
                    f" | {r.get('created_at')}"
                )
        checks, err = checks_for(token, sha)
        if err:
            print(f"  CHECK-RUNS QUERY ERROR: {err}")
        elif checks is not None:
            print(f"  check runs: {len(checks)}")
            for c in checks:
                out = c.get("output") or {}
                print(
                    f"    check {c.get('id')} | {c.get('name')} | {c.get('status')}"
                    f" | conclusion={c.get('conclusion')}"
                    + (f" | {str(out.get('summary'))[:80]}" if out.get("summary") else "")
                )


if __name__ == "__main__":
    main()
