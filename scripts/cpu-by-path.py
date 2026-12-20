#!/usr/bin/env python3
"""FocusOS — per-path CPU measurement from Workers Logs (read-only).

The free-plan exceededCpu kills need a targeted fix; this probe measures
where the per-invocation CPU actually goes: per-path invocation counts and
cpuTime for ok outcomes, plus the same for exceededCpu kills (kills may not
report cpuTime — printed as null honestly).

Locates the cpuTime field dynamically (prints the first event's flat keys),
aggregates per path (path = url minus query, minus scheme/host), and prints
a compact table. No credentials printed. Usage:
  CLOUDFLARE_API_TOKEN=<token> python3 scripts/cpu-by-path.py [minutes]
"""
import collections
import json
import os
import sys
import time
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


def query(acc, token, minutes, outcome):
    now_ms = int(time.time() * 1000)
    from_ms = now_ms - minutes * 60_000
    params = {
        "datasets": ["cloudflare-workers"],
        "filters": [
            {"key": "$metadata.service", "operation": "eq", "type": "string", "value": SERVICE},
            {"key": "$workers.outcome", "operation": "eq", "type": "string", "value": outcome},
        ],
    }
    body = {
        "queryId": f"focusos-cpu-by-path-{outcome}-{now_ms}",
        "view": "events",
        "limit": 200,
        "dry": False,
        "timeframe": {"from": from_ms, "to": now_ms},
        "parameters": params,
    }
    return api(f"/accounts/{acc}/workers/observability/telemetry/query", token, body)


def find_cpu(obj, found):
    """Depth-first hunt for any key mentioning cpu."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if "cpu" in k.lower():
                found.append((k, v))
            find_cpu(v, found)
    elif isinstance(obj, list):
        for item in obj[:5]:
            find_cpu(item, found)


def path_of(url):
    if not url or url == "?":
        return "?"
    tail = url.split("qzz.io")[-1].split("workers.dev")[-1]
    return tail.split("?")[0] or "/"


def collect(res):
    ev = ((res.get("result") or {}).get("events") or {})
    events = ev.get("events") or []
    return events


def main():
    token = os.environ.get("CLOUDFLARE_API_TOKEN")
    if not token:
        raise SystemExit("CLOUDFLARE_API_TOKEN env required (never printed)")
    minutes = int(sys.argv[1]) if len(sys.argv) > 1 else 120
    acc = api("/accounts?per_page=5", token)["result"][0]["id"]

    for outcome in ("ok", "exceededCpu"):
        res = query(acc, token, minutes, outcome)
        if not res.get("success"):
            print(f"{outcome}: QUERY ERROR {json.dumps(res.get('errors'))[:200]}")
            continue
        events = collect(res)
        print(f"\n== outcome={outcome}: {len(events)} events (last {minutes} min) ==")
        if not events:
            continue
        if outcome == "ok":
            found = []
            find_cpu(events[0], found)
            print("cpu-ish fields in first event:", found[:6])
        agg = collections.defaultdict(list)
        for e in events:
            flat = []
            find_cpu(e, flat)
            cpu = None
            for k, v in flat:
                if isinstance(v, (int, float)):
                    cpu = v
                    break
            w = e.get("$workers") or {}
            url = (w.get("event") or {}).get("request", {}).get("url", "?") if isinstance(w.get("event"), dict) else "?"
            if url == "?":
                url = (e.get("$metadata") or {}).get("url", "?")
            agg[path_of(url)].append(cpu)
        print(f"{'path':58s} {'inv':>4s} cpu(avg) cpu(max)")
        for p, cpus in sorted(agg.items(), key=lambda kv: -len(kv[1]))[:15]:
            vals = [c for c in cpus if c is not None]
            if vals:
                print(f"{p[:58]:58s} {len(cpus):4d} {sum(vals)/len(vals):8.0f} {max(vals):7.0f}")
            else:
                print(f"{p[:58]:58s} {len(cpus):4d} {'?':>8s} {'?':>7s}")


if __name__ == "__main__":
    main()
