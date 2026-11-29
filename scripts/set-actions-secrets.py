#!/usr/bin/env python3
"""Set FocusOS GitHub Actions secrets + variables via API.

Credentials come from /tmp/fos-tokens.env (exported vars, 600 perms).
Values are encrypted client-side with PyNaCl SealedBox against the repo
public key; plaintext never appears in output, logs, or argv.
"""
import base64
import json
import os
import sys
import urllib.request

REPO = "hamidkhobee1-crypto/focusos"
API = f"https://api.github.com/repos/{REPO}"
TOKEN = os.environ["GITHUB_TOKEN"]

SECRETS = {
    "DATABASE_URL": os.environ["TURSO_URL"],
    "DATABASE_AUTH_TOKEN": os.environ["TURSO_TOKEN"],
    "AUTH_SECRET": os.environ["AUTH_SECRET"],
    "CLOUDFLARE_API_TOKEN": os.environ["CLOUDFLARE_API_TOKEN"],
}
VARIABLES = {
    "APP_URL": "https://focusos.hamid-khobee1.workers.dev",
}


def api(method: str, path: str, payload: dict | None = None) -> tuple[int, dict]:
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        f"{API}{path}",
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {TOKEN}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req) as r:
            body = r.read().decode()
            return r.status, (json.loads(body) if body else {})
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or "{}")


def main() -> int:
    from nacl.public import PublicKey, SealedBox

    status, key = api("GET", "/actions/secrets/public-key")
    if status != 200:
        print(f"FAIL: cannot fetch repo public key (HTTP {status}): {key}")
        return 1
    pk = PublicKey(base64.b64decode(key["key"]))
    sealed = SealedBox(pk)

    ok = True
    for name, raw in SECRETS.items():
        if not raw:
            print(f"SKIP {name} (empty source var)")
            ok = False
            continue
        enc = base64.b64encode(sealed.encrypt(raw.encode())).decode()
        status, resp = api(
            "PUT",
            f"/actions/secrets/{name}",
            {"encrypted_value": enc, "key_id": key["key_id"]},
        )
        mark = "OK" if status in (201, 204) else "FAIL"
        if status not in (201, 204):
            ok = False
        print(f"{mark} secret {name} (HTTP {status})")

    for name, raw in VARIABLES.items():
        # Create via POST (collection endpoint); PUT alone only updates existing vars.
        status, resp = api("POST", "/actions/variables", {"name": name, "value": raw})
        if status == 409 or status == 422:  # already exists -> update
            status, resp = api("PUT", f"/actions/variables/{name}", {"name": name, "value": raw})
        mark = "OK" if status in (201, 204) else "FAIL"
        if status not in (201, 204):
            ok = False
        print(f"{mark} variable {name} (HTTP {status})")

    # verify: names only
    status, listing = api("GET", "/actions/secrets")
    names = [s["name"] for s in listing.get("secrets", [])]
    status2, vlisting = api("GET", "/actions/variables")
    vnames = [v["name"] for v in vlisting.get("variables", [])]
    print("repo secrets now:", sorted(names))
    print("repo variables now:", sorted(vnames))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
