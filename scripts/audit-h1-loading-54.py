#!/usr/bin/env python3
"""Wave #54 audit: which dashboard pages render an <h1> (PageHeader) during their
loading state? Precise brace-matching extraction of every `return (` block that
contains Skeleton; a page FAILS if such a block exists without PageHeader."""
import re
import sys
from pathlib import Path

BASE = Path("/home/z/my-project/src/app/(dashboard)")


def extract_return_blocks(src: str):
    """Find `return (` ... matching `)` blocks with brace matching."""
    blocks = []
    for m in re.finditer(r'return\s*\(', src):
        start = m.end()  # position after '('
        depth = 1
        i = start
        while i < len(src) and depth > 0:
            c = src[i]
            if c == '(':
                depth += 1
            elif c == ')':
                depth -= 1
            i += 1
        if depth == 0:
            blocks.append(src[start:i - 1])
    return blocks


def audit_page(path: Path):
    src = path.read_text()
    problems = []
    has_any_skeleton = "Skeleton" in src
    if not has_any_skeleton:
        return "no-skeleton", problems
    for block in extract_return_blocks(src):
        has_header = "PageHeader" in block or "<h1" in block
        if ("Skeleton" in block or "EmptyState" in block) and not has_header:
            # skeleton-only branch (error branches with EmptyState+PageHeader are fine;
            # error branches without PageHeader are also missing h1 -> count them)
            snippet = " ".join(block.split())[:80]
            problems.append(snippet)
    return ("FAIL" if problems else "ok"), problems


def main():
    fails = []
    for page in sorted(BASE.rglob("page.tsx")):
        name = str(page.parent.relative_to(BASE))
        verdict, problems = audit_page(page)
        if verdict == "FAIL":
            fails.append(name)
            print(f"  ✗ {name}: {len(problems)} branch(es) without h1:")
            for p in problems:
                print(f"      · {p}…")
        else:
            print(f"  ✓ {name}")
    print()
    print(f"RESULT: {len(fails)} page(s) miss <h1> in a skeleton/empty branch: {', '.join(fails)}")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
