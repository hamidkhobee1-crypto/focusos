#!/usr/bin/env python3
"""Rebuild: strip existing OfficeFlow blocks from globals.css, re-insert the
freshly generated 12 blocks before @layer base."""

CSS = "/home/z/my-project/src/app/globals.css"
GEN = "/tmp/of-palettes.css"

src = open(CSS, encoding="utf-8").read()
gen = open(GEN, encoding="utf-8").read().strip()

blocks = [b.strip() for b in gen.split("\n\n") if b.strip()]
assert len(blocks) == 12, f"expected 12 blocks, got {len(blocks)}"
assert blocks[0].startswith("/* OfficeFlow"), "first block unexpected"

# ── Strip: remove every previously inserted .theme-of-* block + the header
# comment block, if present. Blocks run from their `/* OfficeFlow — … */`
# comment line to the closing `}` followed by a blank line.
import re
pattern = re.compile(r"/\* OfficeFlow — .*?\n\}\n\n", re.DOTALL)
src, n = pattern.subn("", src)
print(f"stripped {n} old blocks")

remaining = "\n\n".join(blocks)
for pack_id in ("light", "cream", "rose", "mint", "sand", "warm", "dark",
                "night", "forest", "ocean", "mocha", "neon"):
    assert f".theme-of-{pack_id} " not in src, f"{pack_id} still present"

marker = "\n@layer base {"
assert src.count(marker) == 1, "@layer base count wrong"
src = src.replace(marker, "\n" + remaining + "\n\n@layer base {")

open(CSS, "w", encoding="utf-8").write(src)
print("inserted 12 blocks; .theme-of-* selector count now:",
      src.count(".theme-of-"))
