#!/usr/bin/env python3
"""FocusOS ops — /api/search real-user usage probe (read-only, honest).

The ops(94) deferral said further search investment waits until /api/search
real-user usage meets the roadmap's own condition; the measured baseline was
"33 calls/12h, mostly probe traffic". This probe replaces that estimate with
a per-hour measurement that cannot inflate itself:

  - the window is sliced into 1-hour buckets, each queried SEPARATELY with
    the server-side /api/search URL filter, so the 50-event return cap can
    never hide totals (a bucket whose matched count equals the cap is
    reported as a LOWER BOUND with a >= marker, never a guessed number);
  - every matched event is classified by what it IS:
      invocation — carries $workers.outcome (ok/exceededCpu/exception/…)
      log line   — the app's own emitted message that merely MENTIONS the
                   path (request logs, rate-limit fallbacks, db timeouts)
    so the usage verdict counts real invocations only;
  - probe-era separation: the last known production probe traffic ended
    2026-12-20T19:35:00Z (ops(93) run 5, both-domain smoke; CI never runs
    e2e against production, and feat(95)'s smoke ran on a local standalone
    build). Buckets entirely after that instant are REAL-ERA; the bucket
    containing it and everything before are PROBE-ERA.

Read-only (telemetry queries only), no credentials printed — the token is
read from CLOUDFLARE_API_TOKEN and never echoed.

Usage:
  CLOUDFLARE_API_TOKEN=<token> python3 scripts/search-usage-probe.py [hours=24] [probe_end_iso]

  probe_end_iso (optional): the instant the LAST documented production probe
  finished, as "YYYY-MM-DDTHH:MM:SSZ". The built-in default is ops(93) run 5's
  end (2026-12-20T19:35:00Z). When a FUTURE documented smoke hits production
  again, that run's end instant becomes the new boundary — pass it here (the
  nightly workflow exposes it as a dispatch input) so the REAL-era verdict
  stays honest instead of counting the new smoke as user traffic. The used
  boundary is always printed verbatim in the header.
"""
import collections
import datetime
import json
import os
import sys
import time
import urllib.request

BASE = "https://api.cloudflare.com/client/v4"
SERVICE = "focusos"
SEARCH_PATH_SUB = "/api/search"
PROBE_END_UTC = datetime.datetime(2026, 12, 20, 19, 35, 0, tzinfo=datetime.timezone.utc)  # ops(93) run 5 finish
CAP = 50  # the telemetry query return limit — matched counts equal to it are lower bounds


def api(path, token, payload=None):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(payload).encode() if payload is not None else None,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        method="POST" if payload is not None else "GET",
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def bucket_query(acc, token, from_ms, to_ms):
    params = {
        "datasets": ["cloudflare-workers"],
        "filters": [
            {"key": "$metadata.service", "operation": "eq", "type": "string", "value": SERVICE},
            {"key": "$metadata.url", "operation": "includes", "type": "string", "value": SEARCH_PATH_SUB},
        ],
    }
    body = {
        "queryId": f"focusos-search-usage-{from_ms}",
        "view": "events",
        "limit": CAP,
        "dry": False,
        "timeframe": {"from": from_ms, "to": to_ms},
        "parameters": params,
    }
    return api(f"/accounts/{acc}/workers/observability/telemetry/query", token, body)


def classify(events):
    invocations, log_lines = [], []
    for e in events:
        w = e.get("$workers") or {}
        oc = w.get("outcome")
        if oc:
            invocations.append(oc)
        else:
            src = e.get("source") or {}
            msg = src.get("exception") or (src.get("message") if isinstance(src.get("message"), str) else "")
            log_lines.append(str(msg)[:120])
    return invocations, log_lines


def z(dt):
    """A datetime -> clean 'YYYY-MM-DDTHH:MM:SSZ' string (aware or naive, always UTC)."""
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def main():
    token = os.environ.get("CLOUDFLARE_API_TOKEN")
    if not token:
        raise SystemExit("CLOUDFLARE_API_TOKEN env required (never printed)")
    hours = int(sys.argv[1]) if len(sys.argv) > 1 else 24
    probe_end = PROBE_END_UTC
    if len(sys.argv) > 2:
        raw = sys.argv[2].strip()
        probe_end = datetime.datetime.strptime(raw, "%Y-%m-%dT%H:%M:%SZ").replace(
            tzinfo=datetime.timezone.utc
        )
    acc = api("/accounts?per_page=5", token)["result"][0]["id"]

    now = datetime.datetime.now(datetime.timezone.utc).replace(second=0, microsecond=0)
    # hour-aligned buckets, oldest first
    start = now - datetime.timedelta(hours=hours)
    buckets = []
    b = start
    while b < now:
        nxt = b + datetime.timedelta(hours=1)
        buckets.append((b, min(nxt, now)))
        b = nxt

    probe_era_inv = collections.Counter()
    real_era_inv = collections.Counter()
    probe_era_logs = real_era_logs = 0
    capped_buckets = 0
    errors = 0

    print(f"window: {z(start)} -> {z(now)} ({hours}h, 1h buckets)")
    print(f"probe-era boundary: {z(probe_end)} (last documented production probe end)")
    print(f"{'bucket (UTC)':17s} {'era':9s} {'matched':>8s} {'inv':>4s} {'ok':>4s} {'kill':>4s} {'logs':>4s} note")
    for b_from, b_to in buckets:
        res = bucket_query(acc, token, int(b_from.timestamp() * 1000), int(b_to.timestamp() * 1000))
        era = "REAL" if b_from >= probe_end else "PROBE"
        if not res.get("success"):
            errors += 1
            print(f"{b_from.strftime('%m-%d %H:%M'):17s} {era:9s} {'QUERY-ERR':>8s} — recorded honestly, never guessed")
            continue
        ev = (res.get("result") or {}).get("events") or {}
        matched = ev.get("count") or 0
        events = ev.get("events") or []
        invocations, log_lines = classify(events)
        note = ""
        if matched >= CAP and len(events) >= CAP:
            note = f">= LOWER BOUND (cap {CAP} returned)"
            capped_buckets += 1
        if era == "REAL":
            real_era_logs += len(log_lines)
            for oc in invocations:
                real_era_inv[oc] += 1
        else:
            probe_era_logs += len(log_lines)
            for oc in invocations:
                probe_era_inv[oc] += 1
        print(f"{b_from.strftime('%m-%d %H:%M'):17s} {era:9s} {matched:>8d} {len(invocations):>4d} "
              f"{invocations.count('ok'):>4d} {sum(1 for o in invocations if o not in ('ok',)):>4d} "
              f"{len(log_lines):>4d} {note}")

    tot_probe = sum(probe_era_inv.values())
    tot_real = sum(real_era_inv.values())
    print("\n== verdict inputs (invocations only — app log lines never counted as usage) ==")
    print(f"PROBE-era invocations: {tot_probe} {dict(probe_era_inv)} (+{probe_era_logs} log lines mentioning the path)")
    print(f"REAL-era  invocations: {tot_real} {dict(real_era_inv)} (+{real_era_logs} log lines mentioning the path)")
    if capped_buckets:
        print(f"LOWER BOUNDS: {capped_buckets} bucket(s) hit the {CAP}-event return cap — their matched counts are minimums")
    if errors:
        print(f"QUERY ERRORS: {errors} bucket(s) — printed verbatim above, nothing filled in")
    print("read-only probe: telemetry queries only; no credentials printed")


if __name__ == "__main__":
    main()
