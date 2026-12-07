#!/usr/bin/env python3
"""Scan the DEPLOYED FocusOS bundle for string/regex markers (decision #21 technique).

Fetches page HTML, extracts unique /_next/static chunks, downloads them and
reports which markers are actually served to the client — "shipped, not just
in source". Read-only: GET requests only.
Usage: python3 scripts/scan_deployed_bundle.py <page-path>... -- --marker "..." [--marker "..." ...]
"""
import re
import sys
import urllib.request

BASE = "https://focusos.hamid-khobee1.workers.dev"
UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0 Safari/537.36"
)
CHUNK_RE = re.compile(r"/_next/static/[A-Za-z0-9/._%-]+\.js")


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def main() -> None:
    argv = sys.argv[1:]
    if "--" in argv:
        split = argv.index("--")
        paths = argv[:split]
        rest = argv[split + 1 :]
    else:
        paths, rest = argv, []
    markers = []
    for i, a in enumerate(rest):
        if a == "--marker" and i + 1 < len(rest):
            markers.append(rest[i + 1])
    if not paths or not markers:
        raise SystemExit("usage: scan_deployed_bundle.py <path>... -- --marker m [--marker m ...]")

    chunks: dict[str, bytes] = {}
    for p in paths:
        html = fetch(BASE + p).decode("utf-8", "replace")
        found = set(CHUNK_RE.findall(html))
        for c in found:
            if c not in chunks:
                chunks[c] = fetch(BASE + c)
        print(f"page {p}: {len(found)} chunk refs ({len(chunks)} unique total)")

    print(f"downloaded {len(chunks)} unique chunks; scanning {len(markers)} markers")
    for m in markers:
        hits = sorted(c for c, body in chunks.items() if m.encode("utf-8") in body)
        status = "FOUND" if hits else "absent"
        print(f"  [{status}] {m!r} -> {hits if hits else '-'}")


if __name__ == "__main__":
    main()
