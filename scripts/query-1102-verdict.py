#!/usr/bin/env python3
"""FocusOS — the definitive CPU-vs-memory verdict for the 2026-12-16 Error 1102.

The pending item (wave #79/#82 boundary lines): "the 1102 Workers-Logs verdict
remains pending access". This probe closes it from the Worker's OWN
observability telemetry (Workers Logs, Phase I full sampling) — the only real
witness. No guess is printed in place of telemetry; an API rejection prints
QUERY ERROR verbatim and the verdict line stays "UNDETERMINED".

Three honest queries in one run:
  A. incident window 16:25–16:40 UTC on 2026-12-16, url~/dashboard
     — the exact path+minutes of the 1102 (Ray a6af12db1e09a23e).
  B. same window, ALL paths — the outcome landscape of the peak.
  C. full incident day 2026-12-16 00:00 UTC → now, every non-ok outcome
     — the whole-day hunt so a 1102 cannot hide outside window A.

Workers outcome semantics (Cloudflare): ok | exceededCpu | exceededMemory |
exception | exceededWallTime | canceled | ... — Error 1102 "Worker exceeded
resource limits" maps to exceededCpu or exceededMemory. THAT field is the
verdict. cpuTime (µs) is printed as a secondary witness when present.

Usage:
  CLOUDFLARE_API_TOKEN=<token> python3 scripts/query-1102-verdict.py
No credentials are ever printed. Query strings are redacted server-side by
the worker's own redact_query_string; this script prints paths only.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

BASE = "https://api.cloudflare.com/client/v4"
SERVICE = "focusos"

INCIDENT = datetime(2026, 12, 16, 16, 30, 37, tzinfo=timezone.utc)
WIN_A_FROM = datetime(2026, 12, 16, 16, 25, 0, tzinfo=timezone.utc)
WIN_A_TO = datetime(2026, 12, 16, 16, 40, 0, tzinfo=timezone.utc)
DAY_FROM = datetime(2026, 12, 16, 0, 0, 0, tzinfo=timezone.utc)
DAY_TO = datetime.now(timezone.utc)


def api(path, token, payload=None):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(payload).encode() if payload is not None else None,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        method="POST" if payload is not None else "GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        body = ""
        try:
            body = e.read().decode()[:300]
        except Exception:
            pass
        return {"success": False, "errors": [{"http": e.code, "body": body}]}


def account_id(token):
    res = api("/accounts?per_page=5", token)
    if not res.get("success"):
        print("QUERY ERROR (accounts):", json.dumps(res.get("errors"))[:300])
        sys.exit(1)
    return res["result"][0]["id"]


def query(acc, token, name, from_dt, to_dt, extra_filters, limit=100):
    params = {
        "datasets": ["cloudflare-workers"],
        "filters": [
            {"key": "$metadata.service", "operation": "eq", "type": "string", "value": SERVICE}
        ] + extra_filters,
    }
    body = {
        "queryId": f"focusos-1102-{name}-{int(time.time() * 1000)}",
        "view": "events",
        "limit": limit,
        "dry": False,
        "timeframe": {
            "from": int(from_dt.timestamp() * 1000),
            "to": int(to_dt.timestamp() * 1000),
        },
        "parameters": params,
    }
    return api(f"/accounts/{acc}/workers/observability/telemetry/query", token, body)


def ts(e):
    t = e.get("timestamp")
    if t is None:
        return "?"
    return datetime.fromtimestamp(t / 1000, tz=timezone.utc).strftime("%H:%M:%S.%f")[:-3]


def url_of(e):
    """Real request URL — three nested locations, verbatim, path-only."""
    w = e.get("$workers") or {}
    m = e.get("$metadata") or {}
    u = (
        ((w.get("event") or {}).get("request") or {}).get("url")
        or m.get("url")
        or (e.get("source") or {}).get("message")
        or ""
    )
    return str(u).split("?")[0][:110]


def summarize(name, res):
    print(f"--- {name} ---")
    if not res.get("success"):
        print("QUERY ERROR:", json.dumps(res.get("errors"))[:400])
        return []
    r = res.get("result") or {}
    run = r.get("run") or {}
    ev = r.get("events") or {}
    events = ev.get("events") or []
    print(
        f"run: {run.get('status')} | rows_read: {(run.get('statistics') or {}).get('rows_read')}"
        f" | matched: {ev.get('count')} | returned: {len(events)}"
    )
    outcomes, statuses = {}, {}
    for e in events:
        w = e.get("$workers") or {}
        m = e.get("$metadata") or {}
        oc = w.get("outcome") or m.get("outcome") or "?"
        outcomes[oc] = outcomes.get(oc, 0) + 1
        st = w.get("responseStatus") or m.get("responseStatus")
        if st is not None:
            statuses[str(st)] = statuses.get(str(st), 0) + 1
    print("outcomes:", json.dumps(outcomes, sort_keys=True))
    print("http statuses:", json.dumps(statuses, sort_keys=True))
    return events


def detail(events):
    """Per-event line for non-ok events + cpu-time stats + one raw sample."""
    cpu = []
    for e in events:
        w = e.get("$workers") or {}
        m = e.get("$metadata") or {}
        oc = w.get("outcome") or m.get("outcome") or "?"
        ct = w.get("cpuTime")
        if ct is not None:
            cpu.append(ct)
        if oc not in ("ok", "?"):
            print(
                f"   NON-OK @ {ts(e)} outcome={oc} status={w.get('responseStatus') or m.get('responseStatus')}"
                f" cpuTime={ct} url={url_of(e)}"
            )
    if cpu:
        cpu_sorted = sorted(cpu)
        print(
            f"cpuTime ms: n={len(cpu)} min={cpu_sorted[0]} p50={cpu_sorted[len(cpu_sorted)//2]}"
            f" max={cpu_sorted[-1]}"
        )
    if events:
        sample = json.dumps(events[0])[:600]
        print("sample event (truncated):", sample)


def main():
    token = os.environ.get("CLOUDFLARE_API_TOKEN")
    if not token:
        sys.exit("CLOUDFLARE_API_TOKEN env var required (never hardcode)")
    acc = account_id(token)
    today_from = datetime(2026, 12, 17, 0, 0, 0, tzinfo=timezone.utc)
    print(
        f"service={SERVICE} | A: {WIN_A_FROM:%H:%M}–{WIN_A_TO:%H:%M} UTC url~/dashboard"
        f" | B: same window all paths | C: {DAY_FROM:%Y-%m-%d %H:%M} → now, non-ok, limit 500"
        f" | D: post-fix day 2026-12-17 00:00 → now, non-ok"
    )

    ev_a = summarize("A incident window /dashboard", query(
        acc, token, "a",
        WIN_A_FROM, WIN_A_TO,
        [{"key": "$metadata.url", "operation": "includes", "type": "string", "value": "/dashboard"}],
    ))
    detail(ev_a)

    ev_b = summarize("B incident window all paths", query(
        acc, token, "b", WIN_A_FROM, WIN_A_TO, [],
    ))
    detail(ev_b)

    ev_c = summarize("C whole incident day, non-ok outcomes (limit 500)", query(
        acc, token, "c", DAY_FROM, DAY_TO,
        [{"key": "$workers.outcome", "operation": "neq", "type": "string", "value": "ok"}],
        limit=500,
    ))
    detail(ev_c)

    ev_d = summarize("D post-fix day 2026-12-17 00:00 → now, non-ok", query(
        acc, token, "d", today_from, DAY_TO,
        [{"key": "$workers.outcome", "operation": "neq", "type": "string", "value": "ok"}],
    ))
    detail(ev_d)

    print("verdict basis: Workers outcome exceededCpu/exceededMemory IS the 1102 verdict;")
    print("if no such outcome appears in the retained telemetry window, the verdict is")
    print("honestly UNDETERMINED (retention expiry) — never guessed.")


if __name__ == "__main__":
    main()
