#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""FocusOS فاز J — نگهبان پایداری (external stability sentinel).

Phase J — the recorded pending item of the Phase I report (section 8,
item 2): automatic alerting on exceptions. This sentinel runs on a
schedule (GitHub Actions cron every 6h) and is purely external/read-only:

  1. Health probe  — GET {APP_URL}/api/health, 3 attempts with gaps.
     Every attempt is recorded honestly: a transient 5xx between
     successes is reported (the Phase I "uncaptured 18:04 503" class is
     exactly what this closes going forward).
  2. Telemetry exception hunt — Workers Observability telemetry query,
     window 24h, filter $workers.outcome = exception (same verified
     request shape as scripts/query-worker-logs.py: `view`/`limit`
     TOP-LEVEL keys next to `queryId`; events at result.events.events).
     Requires CLOUDFLARE_API_TOKEN (never hardcoded, never printed).

Alerting: when problems are found and --gh-issues is set, the sentinel
creates or updates GitHub Issues (labels: monitor-alert + one of
monitor-health / monitor-exception). Dedupe rule for exceptions:
machine-readable signature markers `<!-- sig:<sha1-10> -->` inside the
issue body and comments; only signatures not already reported on the
existing open issue are commented. Clean runs stay silent (no issue).
Config errors (missing token / no telemetry permission) never open
issues — the red workflow run and its logs are the signal; exit code 2.

Exit codes: 0 clean · 1 problems found · 2 config error.
With --strict-telemetry (used in CI) a missing CLOUDFLARE_API_TOKEN is
a config error; without it the telemetry check is explicitly SKIPPED
(honest skip, never a silent or faked success).

Usage:
  python3 scripts/monitor-worker.py --health-only              # local probe
  python3 scripts/monitor-worker.py --gh-issues --strict-telemetry   # CI
  python3 scripts/monitor-worker.py --probe-url https://invalid.invalid \
      --gh-issues --strict-telemetry                            # alert drill
"""
import argparse
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

CF_BASE = "https://api.cloudflare.com/client/v4"
GH_BASE = "https://api.github.com"
SERVICE = "focusos"
DEFAULT_APP_URL = "https://focusos.hamid-khobee1.workers.dev"
LABEL_ALERT = "monitor-alert"
LABEL_HEALTH = "monitor-health"
LABEL_EXC = "monitor-exception"
SIG_RE = re.compile(r"<!--\s*sig:([0-9a-f]{10})\s*-->")
PROBE_ATTEMPTS = 3
PROBE_GAP_SEC = 10


class ConfigError(Exception):
    pass


def now_utc_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def api_call(url, token=None, payload=None, method=None, timeout=60):
    """Return (ok, http_status, parsed_json_or_text). Never raises."""
    headers = {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "User-Agent": "focusos-sentinel/1 (audit-first; never prints secrets)",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode() if payload is not None else None,
        headers=headers,
        method=method or ("POST" if payload is not None else "GET"),
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read().decode("utf-8", "replace")
            try:
                return True, r.status, json.loads(raw)
            except Exception:
                return True, r.status, raw
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try:
            return False, e.code, json.loads(raw)
        except Exception:
            return False, e.code, raw[:400]
    except Exception as e:  # DNS failure, timeout, refused, ...
        return False, None, str(e)


# ─────────────────────────── check 1: health probe ───────────────────────────
def probe_health(app_url):
    url = app_url.rstrip("/") + "/api/health"
    attempts = []
    for i in range(PROBE_ATTEMPTS):
        if i:
            time.sleep(PROBE_GAP_SEC)
        ok, status, body = api_call(url, timeout=20)
        entry = {"ok": ok, "status": status}
        if ok and isinstance(body, dict):
            # record a few real response fields as evidence (no invention)
            entry["body_keys"] = ",".join(sorted(body.keys()))[:120]
            entry["ok_field"] = body.get("ok")
        elif not ok:
            entry["error"] = str(body)[:200]
        attempts.append(entry)
        print(f"  probe attempt {i + 1}/{PROBE_ATTEMPTS}: "
              f"{'HTTP ' + str(status) if status is not None else 'CONN-ERROR'}"
              f"{' ok_field=' + str(entry.get('ok_field')) if 'ok_field' in entry else ''}")
    healthy = [a for a in attempts if a["ok"] and a["status"] is not None
               and 200 <= a["status"] < 300]
    if not healthy:
        return {"kind": "unavailable", "attempts": attempts,
                "statuses": [str(a["status"]) if a["status"] is not None else "ERR"
                             for a in attempts]}
    if len(healthy) < len(attempts):
        return {"kind": "transient-recovered", "attempts": attempts,
                "statuses": [str(a["status"]) if a["status"] is not None else "ERR"
                             for a in attempts]}
    return {"kind": "healthy", "attempts": attempts,
            "statuses": [str(a["status"]) if a["status"] is not None else "ERR"
                         for a in attempts]}


# ─────────────────────── check 2: telemetry exceptions ───────────────────────
def cf_account_id(token):
    acc = os.environ.get("CLOUDFLARE_ACCOUNT_ID")
    if acc:
        return acc, "env:CLOUDFLARE_ACCOUNT_ID"
    ok, status, res = api_call(f"{CF_BASE}/accounts?per_page=5", token=token)
    if not ok:
        raise ConfigError(f"GET /accounts failed: HTTP {status} "
                          f"({str(res)[:200]}) — token lacks account read or is invalid")
    if not isinstance(res, dict) or not res.get("success") or not res.get("result"):
        raise ConfigError(f"GET /accounts returned no account: {str(res)[:200]}")
    return res["result"][0]["id"], "/accounts lookup"


def telemetry_exceptions(token, window_minutes):
    acc, acc_src = cf_account_id(token)
    now_ms = int(time.time() * 1000)
    from_ms = now_ms - max(int(window_minutes), 1440) * 60_000  # ≥ 24h
    params = {
        "datasets": ["cloudflare-workers"],
        "filters": [
            {"key": "$metadata.service", "operation": "eq", "type": "string", "value": SERVICE},
            {"key": "$workers.outcome", "operation": "eq", "type": "string", "value": "exception"},
        ],
    }
    body = {
        "queryId": f"focusos-sentinel-{now_ms}",
        "view": "events",   # top-level — verified shape, see module docstring
        "limit": 50,        # top-level
        "dry": False,
        "timeframe": {"from": from_ms, "to": now_ms},
        "parameters": params,
    }
    ok, status, res = api_call(
        f"{CF_BASE}/accounts/{acc}/workers/observability/telemetry/query",
        token=token, payload=body)
    if not ok:
        raise ConfigError(f"telemetry/query failed: HTTP {status} ({str(res)[:200]}) "
                          f"— token needs Workers observability read")
    if not isinstance(res, dict) or not res.get("success"):
        raise ConfigError(f"telemetry/query not success: {str(res)[:200]}")
    events = ((res.get("result") or {}).get("events") or {}).get("events") or []
    matched = ((res.get("result") or {}).get("events") or {}).get("count")
    sigs = {}
    for e in events:
        src = e.get("source") or {}
        msg = src.get("exception") or (src.get("message")
                                       if isinstance(src.get("message"), str) else None)
        if not msg:
            continue
        msg = str(msg)[:200]
        h = hashlib.sha1(msg[:160].encode("utf-8")).hexdigest()[:10]
        ts = e.get("timestamp")
        md = e.get("$metadata") or {}
        wk = e.get("$workers") or {}
        path = (md.get("url") or wk.get("url") or "").split("?")[0]
        s = sigs.setdefault(h, {"count": 0, "last_ts": None, "sample": msg,
                                "paths": set()})
        s["count"] += 1
        if ts and (s["last_ts"] is None or str(ts) > str(s["last_ts"])):
            s["last_ts"] = ts
        if path:
            s["paths"].add(path)
    return {"matched": matched, "returned": len(events), "sigs": sigs,
            "acc_src": acc_src, "window_from": from_ms, "window_to": now_ms}


# ────────────────────────────── GitHub issues ──────────────────────────────
def gh_find_open_issues(repo, token, label):
    ok, status, res = api_call(
        f"{GH_BASE}/repos/{repo}/issues?labels={label}&state=open&per_page=20",
        token=token)
    if not ok:
        raise ConfigError(f"GitHub issues list failed: HTTP {status} "
                          f"({str(res)[:150]}) — GH_TOKEN needs issues:read/write")
    return res if isinstance(res, list) else []


def gh_collect_sigs(repo, token, number):
    sigs = set()
    ok, status, res = api_call(f"{GH_BASE}/repos/{repo}/issues/{number}", token=token)
    if ok:
        sigs |= set(SIG_RE.findall(str((res or {}).get("body") or "")))
    ok, status, res = api_call(
        f"{GH_BASE}/repos/{repo}/issues/{number}/comments?per_page=100", token=token)
    if ok and isinstance(res, list):
        for c in res:
            sigs |= set(SIG_RE.findall(str(c.get("body") or "")))
    return sigs


def gh_create_issue(repo, token, title, body, labels):
    ok, status, res = api_call(f"{GH_BASE}/repos/{repo}/issues", token=token,
                               payload={"title": title, "body": body, "labels": labels})
    if not ok:
        raise ConfigError(f"GitHub issue create failed: HTTP {status} ({str(res)[:150]})")
    return res


def gh_comment_issue(repo, token, number, body):
    ok, status, res = api_call(f"{GH_BASE}/repos/{repo}/issues/{number}/comments",
                               token=token, payload={"body": body})
    if not ok:
        raise ConfigError(f"GitHub comment failed: HTTP {status} ({str(res)[:150]})")
    return res


def sig_table(sigs):
    rows = ["| امضا | تعداد | آخرین دیده‌شدن | مسیر |", "|---|---|---|---|"]
    for h, s in sorted(sigs.items(), key=lambda x: -x[1]["count"]):
        paths = "، ".join(sorted(s["paths"])[:3]) or "—"
        rows.append(f"| `{h}` | {s['count']} | {s['last_ts'] or '—'} | {paths} |")
    return "\n".join(rows)


def exception_body(hunt, window_iso):
    parts = [
        "## ⚠️ استثنای ثبت‌نشدهٔ Worker — یافتهٔ واقعی تله‌متری",
        "",
        f"- پنجرهٔ جست‌وجو: {window_iso} UTC (۲۴ ساعت اخیر — از زمان فعال‌سازی Workers Logs به بعد قابل‌دیدن است)",
        f"- مجموع رخدادهای `outcome=exception` برگشته از کوئری: **{hunt['matched']}** (محدودیت پاسخ: ۵۰)",
        f"- امضاهای یکتا: **{len(hunt['sigs'])}**",
        f"- منبع شناسهٔ اکانت: `{hunt['acc_src']}`",
        "",
        sig_table(hunt["sigs"]),
        "",
        "<details><summary>نمونهٔ پیام استثنا (بریده‌شده تا ۲۰۰ نویسه — توکن هرگز چاپ نمی‌شود)</summary>",
        "",
        "```",
        next(iter(hunt["sigs"].values()))["sample"],
        "```",
        "",
        "</details>",
        "",
        "این گزارش توسط نگهبان پایداری (فاز J) ساخته شده است؛ بررسی و بستن با انسان.",
        # ماشین‌خوان — پایهٔ dedupe: نگهبان این مارکرها را در متن Issue و کامنت‌ها
        # می‌جوید تا فقط امضاهای «تازه» کامنت بگیرند (باگِ یافته‌شده در رزمایش
        # 2026-12-04: بدون این مارکرها همان یافته دوباره کامنت می‌شد).
    ]
    parts.extend(f"<!-- sig:{h} -->" for h in hunt["sigs"].keys())
    return "\n".join(parts)


def health_body(health, app_url):
    rows = ["| تلاش | نتیجه |", "|---|---|"]
    for i, a in enumerate(health["attempts"], 1):
        rows.append(f"| {i} | {'HTTP ' + str(a['status']) if a['status'] is not None else 'خطای اتصال: ' + a.get('error', '?')} |")
    kind_fa = {"unavailable": "دردسترس‌ناپذیر (هیچ تلاشی موفق نشد)",
               "transient-recovered": "گذرای ناپایدار و سپس بازیابی"}.get(health["kind"], health["kind"])
    return "\n".join([
        "## 🩺 پروب سلامت Worker — یافتهٔ واقعی",
        "",
        f"- نشانی پروب: `{app_url.rstrip('/')}/api/health`",
        f"- دسته‌بندی: **{kind_fa}**",
        f"- زمان (UTC): {now_utc_iso()}",
        "",
        *rows,
        "",
        "پروب خارجی است (از GitHub Actions) و هر تلاش صادقانه ثبت می‌شود؛ "
        "گذرای 5xx هم با بازیابی، پنهان نمی‌شود. این گزارش فاز J است.",
    ])


# ─────────────────────────────────── main ───────────────────────────────────
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--health-only", action="store_true",
                    help="only run the health probe (no telemetry)")
    ap.add_argument("--strict-telemetry", action="store_true",
                    help="missing CLOUDFLARE_API_TOKEN is a config error (exit 2)")
    ap.add_argument("--gh-issues", action="store_true",
                    help="create/update GitHub issues for problems (needs GH_TOKEN)")
    ap.add_argument("--probe-url", default=None,
                    help="override the probed base URL (alert drill)")
    ap.add_argument("--window-minutes", type=int, default=1440,
                    help="telemetry look-back window in minutes (default 1440)")
    args = ap.parse_args()

    app_url = (args.probe_url or os.environ.get("APP_URL")
               or os.environ.get("MONITOR_APP_URL") or DEFAULT_APP_URL)
    repo = os.environ.get("GITHUB_REPOSITORY")
    gh_token = os.environ.get("GH_TOKEN")
    cf_token = os.environ.get("CLOUDFLARE_API_TOKEN")
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")

    print(f"== نگهبان پایداری FocusOS (فاز J) — {now_utc_iso()} ==")
    print(f"probe target: {app_url.rstrip('/')}/api/health | health-only={args.health_only} "
          f"| strict-telemetry={args.strict_telemetry} | gh-issues={args.gh_issues}")

    problems, config_errors = [], []

    # ── check 1: health ──
    print("-- check 1: health probe (3 attempts, 10s gaps) --")
    health = probe_health(app_url)
    print(f"   verdict: {health['kind']} | statuses: {health['statuses']}")
    if health["kind"] != "healthy":
        problems.append({"kind": "health", "data": health})

    # ── check 2: telemetry exceptions ──
    hunt = None
    if args.health_only:
        print("-- check 2: telemetry — SKIPPED (--health-only) --")
    elif not cf_token:
        msg = "CLOUDFLARE_API_TOKEN missing — telemetry exception hunt NOT run"
        if args.strict_telemetry:
            config_errors.append(msg + " (strict mode)")
            print(f"-- check 2: telemetry — CONFIG ERROR: {msg} --")
        else:
            print(f"-- check 2: telemetry — SKIPPED: {msg} (non-strict) --")
    else:
        print(f"-- check 2: telemetry exception hunt (window ≥24h, outcome=exception) --")
        try:
            hunt = telemetry_exceptions(cf_token, args.window_minutes)
            print(f"   matched={hunt['matched']} returned={hunt['returned']} "
                  f"unique_signatures={len(hunt['sigs'])} | account via {hunt['acc_src']}")
            if hunt["sigs"]:
                problems.append({"kind": "exceptions", "data": hunt})
        except ConfigError as e:
            config_errors.append(str(e))
            print(f"   telemetry config error: {e}")

    # ── alerting: GitHub issues (problems only; config errors never open issues) ──
    issue_actions = []
    if args.gh_issues and problems:
        if not gh_token or not repo:
            config_errors.append("--gh-issues set but GH_TOKEN/GITHUB_REPOSITORY missing")
        else:
            for p in problems:
                try:
                    if p["kind"] == "exceptions":
                        open_issues = gh_find_open_issues(repo, gh_token, LABEL_EXC)
                        reported = set()
                        target = open_issues[0]["number"] if open_issues else None
                        for it in open_issues:
                            reported |= gh_collect_sigs(repo, gh_token, it["number"])
                        new_sigs = {h: s for h, s in p["data"]["sigs"].items()
                                    if h not in reported}
                        if target and not new_sigs:
                            issue_actions.append(
                                f"exception issue #{target} already open — no new signatures, silence")
                            continue
                        if target:
                            block = dict(p["data"])
                            block["sigs"] = new_sigs
                            gh_comment_issue(repo, gh_token, target,
                                             "## امضاهای تازه در این اجرا\n\n"
                                             + exception_body(block, now_utc_iso()))
                            issue_actions.append(
                                f"commented {len(new_sigs)} new signature(s) on issue #{target}")
                        else:
                            res = gh_create_issue(
                                repo, gh_token,
                                f"نگهبان: استثنای Worker — {len(p['data']['sigs'])} امضای یکتا در ۲۴ ساعت",
                                exception_body(p["data"], now_utc_iso()),
                                [LABEL_ALERT, LABEL_EXC])
                            issue_actions.append(f"created exception issue #{res['number']}")
                    elif p["kind"] == "health":
                        open_issues = gh_find_open_issues(repo, gh_token, LABEL_HEALTH)
                        if open_issues:
                            gh_comment_issue(repo, gh_token, open_issues[0]["number"],
                                             f"## اجرای تازه — همین نشانی هنوز نامطلوب\n\n"
                                             + health_body(p["data"], app_url))
                            issue_actions.append(
                                f"commented fresh evidence on health issue #{open_issues[0]['number']}")
                        else:
                            kind_fa = ("دردسترس‌ناپذیر" if p["data"]["kind"] == "unavailable"
                                       else "گذرای ناپایدار")
                            res = gh_create_issue(
                                repo, gh_token,
                                f"نگهبان: سلامت Worker — {kind_fa} "
                                f"({'/'.join(p['data']['statuses'])})",
                                health_body(p["data"], app_url),
                                [LABEL_ALERT, LABEL_HEALTH])
                            issue_actions.append(f"created health issue #{res['number']}")
                except ConfigError as e:
                    config_errors.append(str(e))

    # ── summary (stdout + GITHUB_STEP_SUMMARY) ──
    lines = [
        f"# نگهبان پایداری — {now_utc_iso()}",
        "",
        f"| بررسی | نتیجه |",
        f"|---|---|",
        f"| پروب سلامت (`/api/health`) | {health['kind']} ({'/'.join(health['statuses'])}) |",
        ("| شکار استثنای تله‌متری | SKIPPED — " + ("--health-only" if args.health_only
          else "بدون CLOUDFLARE_API_TOKEN (غیرسختگیرانه)") + " |")
        if hunt is None and not any("telemetry" in c for c in config_errors)
        else (f"| شکار استثنای تله‌متری | {hunt['matched']} رخداد exception، "
              f"{len(hunt['sigs'])} امضای یکتا |" if hunt
              else "| شکار استثنای تله‌متری | خطای پیکربندی — رد run قرمز است |"),
        f"| مشکلات یافت‌شده | {len(problems)} |",
        f"| خطای پیکربندی | {len(config_errors)} |",
    ]
    for a in issue_actions:
        lines.append(f"- هشدار: {a}")
    for c in config_errors:
        lines.append(f"- خطای پیکربندی: {c}")
    summary_md = "\n".join(lines) + "\n"
    print("\n" + summary_md)
    if summary_path:
        try:
            with open(summary_path, "a", encoding="utf-8") as f:
                f.write(summary_md)
        except Exception as e:
            print(f"(could not write GITHUB_STEP_SUMMARY: {e})")

    if config_errors:
        print("exit 2 — config error (never faked, never silenced)")
        sys.exit(2)
    if problems:
        print(f"exit 1 — {len(problems)} problem(s) found "
              f"({', '.join(p['kind'] for p in problems)})")
        sys.exit(1)
    print("exit 0 — clean: health ok, no exceptions (or explicitly skipped)")
    sys.exit(0)


if __name__ == "__main__":
    main()
