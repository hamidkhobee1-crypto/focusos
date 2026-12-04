#!/usr/bin/env python3
"""FocusOS — RCA telemetry tool for Issue #1 (unknown-host exceptions).

Reads CLOUDFLARE_API_TOKEN from env (never hardcoded). Reuses the verified
telemetry request shape (view/limit top-level next to queryId; events at
result.events.events) — same shape as scripts/monitor-worker.py.

Modes:
  urls <minutes>            — aggregate 24h-window events by HOST+path and outcome
  around <iso_start> <iso_end> — every event (ok + exception) in a narrow window,
                              compact one-line form
  raw                       — full JSON of the first exception event in the 24h window
  exceptions                — 24h exception hunt, one line per event

Honesty rules: prints what the dataset returns as-is; missing fields are shown
as "-" instead of being guessed. No credentials are ever printed.
"""
import json
import os
import sys
import time
import urllib.request
from datetime import datetime, timezone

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


def account_id(token):
    res = api("/accounts?per_page=5", token)
    return res["result"][0]["id"]


def query(acc, token, from_ms, to_ms, exceptions_only=False, limit=50):
    params = {"datasets": ["cloudflare-workers"]}
    filters = [{"key": "$metadata.service", "operation": "eq", "type": "string", "value": SERVICE}]
    if exceptions_only:
        filters.append({"key": "$workers.outcome", "operation": "eq", "type": "string", "value": "exception"})
    params["filters"] = filters
    body = {
        "queryId": f"focusos-rca-{int(time.time() * 1000)}",
        "view": "events",
        "limit": limit,
        "dry": False,
        "timeframe": {"from": from_ms, "to": to_ms},
        "parameters": params,
    }
    return api(f"/accounts/{acc}/workers/observability/telemetry/query", token, body)


def iso_ms(iso):
    dt = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return int(dt.timestamp() * 1000)


def ts_iso(ms):
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).strftime("%m-%dT%H:%M:%S.%f")[:-3]


def host_of(url):
    try:
        return url.split("://", 1)[1].split("/", 1)[0] if "://" in url else url.split("/")[0]
    except Exception:
        return "?"


def path_of(url):
    try:
        return "/" + url.split("://", 1)[1].split("/", 1)[1].split("?")[0] if "://" in url else url.split("?")[0]
    except Exception:
        return "?"


def get_events(res):
    if not res.get("success"):
        print("QUERY ERROR:", json.dumps(res.get("errors"))[:400])
        return None, 0
    r = res.get("result") or {}
    ev = r.get("events") or {}
    return ev.get("events") or [], ev.get("count") or 0


def exc_of(e):
    src = e.get("source") or {}
    return src.get("exception") or (src.get("message") if isinstance(src.get("message"), str) else None)


def compact(e):
    w = e.get("$workers") or {}
    m = e.get("$metadata") or {}
    url = m.get("url") or w.get("url") or "-"
    exc = exc_of(e)
    line = "%s | %-9s | %s | %s" % (
        ts_iso(e.get("timestamp") or 0), w.get("outcome") or m.get("outcome") or "?",
        w.get("responseStatus") if w.get("responseStatus") is not None else "-",
        (host_of(url) + path_of(url))[:70])
    if exc:
        line += "\n      EXC: " + str(exc)[:220]
    return line


def main():
    token = os.environ.get("CLOUDFLARE_API_TOKEN")
    if not token:
        sys.exit("CLOUDFLARE_API_TOKEN env var required (never hardcode)")
    mode = sys.argv[1] if len(sys.argv) > 1 else "urls"
    acc = account_id(token)
    now_ms = int(time.time() * 1000)

    if mode == "urls":
        minutes = int(sys.argv[2]) if len(sys.argv) > 2 else 1440
        events, count = get_events(query(acc, token, now_ms - minutes * 60_000, now_ms))
        agg = {}
        for e in events:
            w = e.get("$workers") or {}
            m = e.get("$metadata") or {}
            url = m.get("url") or w.get("url") or "-"
            key = (host_of(url), path_of(url), str(w.get("outcome") or m.get("outcome") or "?"))
            agg[key] = agg.get(key, 0) + 1
        print(f"matched={count} returned={len(events)} window=last {minutes}m")
        for (h, p, o), c in sorted(agg.items(), key=lambda x: (-x[1], x[0])):
            print(f"  {c:4d}  {o:9s}  {h}{p}")

    elif mode == "around":
        a, b = iso_ms(sys.argv[2]), iso_ms(sys.argv[3])
        events, count = get_events(query(acc, token, a, b, limit=100))
        print(f"matched={count} returned={len(events)} window=[{sys.argv[2]} .. {sys.argv[3]}]")
        for e in sorted(events, key=lambda x: x.get("timestamp") or 0):
            print(" ", compact(e))

    elif mode == "raw":
        events, count = get_events(query(acc, token, now_ms - 24 * 3600_000, now_ms, exceptions_only=True))
        print(f"matched={count} returned={len(events)}")
        if events:
            print(json.dumps(events[0], indent=1, ensure_ascii=False)[:3500])

    elif mode == "exceptions":
        events, count = get_events(query(acc, token, now_ms - 24 * 3600_000, now_ms, exceptions_only=True))
        print(f"matched={count} returned={len(events)} window=last 24h")
        for e in sorted(events, key=lambda x: x.get("timestamp") or 0):
            print(" ", compact(e))

    elif mode == "around-raw":
        a, b = iso_ms(sys.argv[2]), iso_ms(sys.argv[3])
        events, count = get_events(query(acc, token, a, b, limit=100))
        print(f"matched={count} returned={len(events)} window=[{sys.argv[2]} .. {sys.argv[3]}]")
        for e in sorted(events, key=lambda x: x.get("timestamp") or 0):
            src = e.get("source") or {}
            exc = src.get("exception")
            msg = src.get("message")
            # dump only non-trivial events: structured exceptions, warnings, api logs
            keep = isinstance(exc, dict) or "[api]" in str(msg) or "different request context" in str(msg)
            if keep:
                print("---", ts_iso(e.get("timestamp") or 0))
                print(json.dumps(e, indent=1, ensure_ascii=False)[:2600])

    else:
        sys.exit(f"unknown mode: {mode}")


if __name__ == "__main__":
    main()
