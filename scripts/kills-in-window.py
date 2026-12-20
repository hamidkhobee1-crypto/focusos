#!/usr/bin/env python3
"""FocusOS — windowed outcome probe from Workers Logs (read-only).

Companion to cpu-by-path.py for the free-plan kill-lottery accounting:
answers «how many exceededCpu runtime kills happened in THIS window?»
with the same dynamic cpuTime locating and honest nulls, plus a per-event
verbatim listing for the kills (time + path) and a top-paths table for ok.

Usage:
  CLOUDFLARE_API_TOKEN=<token> python3 scripts/kills-in-window.py <from-ISO-UTC> [to-ISO-UTC]
  e.g. python3 scripts/kills-in-window.py 2026-12-20T19:20:00Z
No credentials are ever printed.
"""
import collections
import datetime
import json
import os
import sys
import urllib.request

BASE = "https://api.cloudflare.com/client/v4"
SERVICE = "focusos"


def api(path, token, payload=None):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(payload).encode() if payload is not None else None,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        method="POST" if payload is not None else "GET",
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def parse_iso(s):
    return int(datetime.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp() * 1000)


def path_of(url):
    if not url or url == "?":
        return "?"
    tail = url.split("qzz.io")[-1].split("workers.dev")[-1]
    return tail.split("?")[0] or "/"


def query(acc, token, from_ms, to_ms, outcome):
    body = {
        "queryId": f"focusos-kills-{outcome}-{to_ms}",
        "view": "events",
        "limit": 300,
        "dry": False,
        "timeframe": {"from": from_ms, "to": to_ms},
        "parameters": {
            "datasets": ["cloudflare-workers"],
            "filters": [
                {"key": "$metadata.service", "operation": "eq", "type": "string", "value": SERVICE},
                {"key": "$workers.outcome", "operation": "eq", "type": "string", "value": outcome},
            ],
        },
    }
    return api(f"/accounts/{acc}/workers/observability/telemetry/query", token, body)


def events_of(res):
    return (((res.get("result") or {}).get("events") or {}).get("events")) or []


def event_path(e):
    w = e.get("$workers") or {}
    url = (w.get("event") or {}).get("request", {}).get("url", "?") if isinstance(w.get("event"), dict) else "?"
    return path_of(url)


def event_time(e):
    m = e.get("$metadata") or {}
    ts = m.get("errorEventTimeMs") or m.get("eventTimeMs")
    if not ts:
        return "?"
    return datetime.datetime.fromtimestamp(ts / 1000, datetime.timezone.utc).strftime("%H:%M:%S")


def main():
    token = os.environ.get("CLOUDFLARE_API_TOKEN")
    if not token:
        raise SystemExit("CLOUDFLARE_API_TOKEN env required (never printed)")
    if len(sys.argv) < 2:
        raise SystemExit("usage: kills-in-window.py <from-ISO-UTC> [to-ISO-UTC]")
    from_ms = parse_iso(sys.argv[1])
    to_ms = parse_iso(sys.argv[2]) if len(sys.argv) > 2 else int(datetime.datetime.now(datetime.timezone.utc).timestamp() * 1000)
    acc = api("/accounts?per_page=5", token)["result"][0]["id"]
    print(f"window {sys.argv[1]} → {datetime.datetime.fromtimestamp(to_ms/1000, datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}")

    total_ok = 0
    total_kills = 0
    for outcome in ("ok", "exceededCpu"):
        res = query(acc, token, from_ms, to_ms, outcome)
        if not res.get("success"):
            print(f"{outcome}: QUERY ERROR {json.dumps(res.get('errors'))[:200]}")
            continue
        events = events_of(res)
        print(f"outcome={outcome}: {len(events)} events")
        if outcome == "ok":
            total_ok = len(events)
            agg = collections.Counter(event_path(e) for e in events)
            for p, n in agg.most_common(10):
                print(f"    {n:4d}  {p}")
        else:
            total_kills = len(events)
            for e in events[:25]:
                print(f"    {event_time(e)}  kill  {event_path(e)}")
    print(f"\nVERDICT: {total_ok} ok / {total_kills} exceededCpu kills in window")


if __name__ == "__main__":
    main()
