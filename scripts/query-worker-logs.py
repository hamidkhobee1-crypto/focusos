#!/usr/bin/env python3
"""FocusOS Phase I — query Workers Observability telemetry for the focusos worker.

Reads CLOUDFLARE_API_TOKEN from env (never hardcoded). Prints a masked,
honest summary of real log events: invocation outcomes, HTTP statuses,
URL paths (query strings redacted server-side by redact_query_string) and
any exceptions. No credentials are ever printed.

Request shape verified against cloudflare/mcp-server-cloudflare issue #435:
`view`, `limit` are TOP-LEVEL keys next to `queryId`; `parameters` carries
datasets/filters. Events come back at result.events.events.

Usage:
  CLOUDFLARE_API_TOKEN=<token> python3 scripts/query-worker-logs.py [minutes] [mode] [url_sub]
  mode: "events" (default) | "exceptions" (24h exception hunt)
  url_sub: OPTIONAL substring filter on $metadata.url (e.g. "/dashboard") —
  the wave #79 incident probe (Error 1102, 2026-12-16 16:30:37 UTC): pin
  ONE path's invocations without the 50-event cap drowning it. An API
  rejection prints QUERY ERROR honestly — never a guess, never a fallback
  claim.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE = "https://api.cloudflare.com/client/v4"
SERVICE = "focusos"


def api(path, token, payload=None, method=None):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(payload).encode() if payload is not None else None,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        method=method or ("POST" if payload is not None else "GET"),
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def account_id(token):
    res = api("/accounts?per_page=5", token)
    if not res.get("success"):
        raise SystemExit(f"accounts error: {res.get('errors')}")
    return res["result"][0]["id"]


def query(acc, token, minutes, mode, url_sub=None):
    now_ms = int(time.time() * 1000)
    from_ms = now_ms - minutes * 60_000
    params = {"datasets": ["cloudflare-workers"]}
    service_filter = {"key": "$metadata.service", "operation": "eq", "type": "string", "value": SERVICE}
    if mode == "exceptions":
        # $workers.outcome = exception (the 1101-class uncaught failures)
        params["filters"] = [
            service_filter,
            {"key": "$workers.outcome", "operation": "eq", "type": "string", "value": "exception"},
        ]
        minutes = max(minutes, 24 * 60)  # hunt the last day regardless
        from_ms = now_ms - minutes * 60_000
    else:
        params["filters"] = [service_filter]
        # Wave #79 probe: optional server-side URL substring filter.
        # redact_query_string strips query strings BEFORE logging, so this
        # matches the bare path only — privacy-preserving by design.
        if url_sub:
            params["filters"].append(
                {"key": "$metadata.url", "operation": "includes", "type": "string", "value": url_sub}
            )
    body = {
        "queryId": f"focusos-phase-i-{mode}-{now_ms}",
        "view": "events",
        "limit": 50,
        "dry": False,
        "timeframe": {"from": from_ms, "to": now_ms},
        "parameters": params,
    }
    return api(f"/accounts/{acc}/workers/observability/telemetry/query", token, body)


def summarize(res, mode):
    if not res.get("success"):
        print("QUERY ERROR:", json.dumps(res.get("errors"))[:400])
        return
    r = res.get("result") or {}
    run = r.get("run") or {}
    ev = r.get("events") or {}
    events = ev.get("events") or []
    print(f"run: {run.get('status')} | rows_read: {(run.get('statistics') or {}).get('rows_read')}")
    print(f"events matched (result.events.count): {ev.get('count')} | returned: {len(events)}")
    outcomes, statuses, urls = {}, {}, {}
    exceptions = []
    for e in events:
        w = e.get("$workers") or {}
        m = e.get("$metadata") or {}
        oc = w.get("outcome") or m.get("outcome") or "?"
        outcomes[oc] = outcomes.get(oc, 0) + 1
        st = w.get("responseStatus") or m.get("responseStatus")
        if st is not None:
            statuses[str(st)] = statuses.get(str(st), 0) + 1
        u = m.get("url") or w.get("url") or ""
        if u:
            urls[u.split("?")[0]] = urls.get(u.split("?")[0], 0) + 1
        src = e.get("source") or {}
        exc = src.get("exception") or (src.get("message") if isinstance(src.get("message"), str) else None)
        if exc:
            exceptions.append(str(exc)[:200])
    print("outcomes:", json.dumps(outcomes, sort_keys=True))
    print("http statuses:", json.dumps(statuses, sort_keys=True))
    print("url paths (top 8):")
    for u, c in sorted(urls.items(), key=lambda x: -x[1])[:8]:
        print(f"   {c:4d}  {u}")
    if exceptions:
        if mode == "events":
            print(f"source messages (first 5 of {len(exceptions)}):")
        else:
            print(f"exceptions ({len(exceptions)}): first 5")
        for x in exceptions[:5]:
            print("   -", x)
    elif mode == "exceptions":
        print("exceptions: none — no 1101-class uncaught failure in the window")
    if events:
        e0 = events[0]
        m0 = e0.get("$metadata") or {}
        w0 = e0.get("$workers") or {}
        print("sample event fields: dataset=%s ts=%s script=%s outcome=%s status=%s" % (
            e0.get("dataset"), e0.get("timestamp"), w0.get("scriptName") or m0.get("service"),
            w0.get("outcome"), w0.get("responseStatus")))


def main():
    token = os.environ.get("CLOUDFLARE_API_TOKEN")
    if not token:
        sys.exit("CLOUDFLARE_API_TOKEN env var required (never hardcode)")
    minutes = int(sys.argv[1]) if len(sys.argv) > 1 else 20
    mode = sys.argv[2] if len(sys.argv) > 2 else "events"
    url_sub = sys.argv[3] if len(sys.argv) > 3 else None
    acc = account_id(token)
    print(
        f"mode={mode} | window=last {minutes if mode == 'events' else '1440 (24h)'} min"
        + (f" | url~{url_sub}" if url_sub else "")
        + f" | service={SERVICE} | dataset=cloudflare-workers"
    )
    summarize(query(acc, token, minutes, mode, url_sub), mode)


if __name__ == "__main__":
    main()
