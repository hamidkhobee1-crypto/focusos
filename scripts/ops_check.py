#!/usr/bin/env python3
"""ابزار عملیاتی بررسی وضعیت Actions و production برای FocusOS.
توکن فقط از متغیر محیطی GITHUB_TOKEN خوانده می‌شود — هرگز هاردکد نمی‌شود.
مصرف: python3 scripts/ops_check.py {vars|runs|run|probe|status}
"""
import json
import os
import sys
import urllib.error
import urllib.request

TOKEN = os.environ.get("GITHUB_TOKEN", "")
REPO = "hamidkhobee1-crypto/focusos"


def api(path: str):
    req = urllib.request.Request(
        f"https://api.github.com{path}",
        headers={
            "Authorization": f"token {TOKEN}",
            "Accept": "application/vnd.github+json",
        },
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def cmd_vars():
    for v in api(f"/repos/{REPO}/actions/variables")["variables"]:
        print(v["name"], "=", v["value"])


def cmd_runs(wf: str):
    for r in api(f"/repos/{REPO}/actions/workflows/{wf}/runs?per_page=5")[
        "workflow_runs"
    ]:
        print(r["id"], r["status"], r["conclusion"], r["head_sha"][:7], r["created_at"], r["event"])


def cmd_run(run_id: str):
    r = api(f"/repos/{REPO}/actions/runs/{run_id}")
    print(r["id"], r["status"], r["conclusion"], r["head_sha"][:7], r["created_at"])


def cmd_probe(url: str):
    # GET با Range و UA مرورگر — برخی لبه‌ها HEAD یا UA پیش‌فرض urllib را ۴۰۳ می‌کنند
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
            "Range": "bytes=0-0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            print(r.status, r.headers.get("Content-Type"), url)
    except urllib.error.HTTPError as e:
        print("HTTP", e.code, url)


def cmd_status(url: str):
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            body = r.read().decode("utf-8", "replace")
            print(r.status, url, "len=", len(body))
            for needle in sys.argv[3:]:
                cnt = body.count(needle)
                print(f"  needle={needle!r} count={cnt}")
    except urllib.error.HTTPError as e:
        print("HTTP", e.code, url)


def cmd_dispatch(wf: str):
    body: dict = {"ref": "main"}
    if len(sys.argv) > 3:
        body["inputs"] = json.loads(sys.argv[3])
    req = urllib.request.Request(
        f"https://api.github.com/repos/{REPO}/actions/workflows/{wf}/dispatches",
        data=json.dumps(body).encode(),
        headers={
            "Authorization": f"token {TOKEN}",
            "Accept": "application/vnd.github+json",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        print("dispatched", wf, "HTTP", r.status)


def cmd_logs(run_id: str):
    dest = f"/tmp/run-{run_id}-logs.zip"
    req = urllib.request.Request(
        f"https://api.github.com/repos/{REPO}/actions/runs/{run_id}/logs",
        headers={
            "Authorization": f"token {TOKEN}",
            "Accept": "application/vnd.github+json",
        },
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
    with open(dest, "wb") as f:
        f.write(data)
    print("saved", dest, len(data), "bytes")


def cmd_issues():
    data = api(f"/repos/{REPO}/issues?state=open&per_page=20")
    real = [i for i in data if "pull_request" not in i]
    if not real:
        print("no open issues")
        return
    for i in real:
        labels = ",".join(l["name"] for l in i["labels"])
        print(f"#{i['number']} [{labels}] {i['title']} ({i['created_at']})")


def main():
    cmd = sys.argv[1]
    if cmd == "vars":
        cmd_vars()
    elif cmd == "runs":
        cmd_runs(sys.argv[2])
    elif cmd == "run":
        cmd_run(sys.argv[2])
    elif cmd == "probe":
        cmd_probe(sys.argv[2])
    elif cmd == "status":
        cmd_status(sys.argv[2])
    elif cmd == "dispatch":
        cmd_dispatch(sys.argv[2])
    elif cmd == "logs":
        cmd_logs(sys.argv[2])
    elif cmd == "issues":
        cmd_issues()
    else:
        raise SystemExit(f"unknown command: {cmd}")


if __name__ == "__main__":
    main()
