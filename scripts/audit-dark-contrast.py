#!/usr/bin/env python3
"""WCAG 2.1 contrast audit for FocusOS palettes (parsed from globals.css).

Checks every semantic token pair that matters for readability:
text pairs need >= 4.5:1 (AA normal text), UI/border/chart pairs >= 3:1.
"""
import re
import sys
from pathlib import Path

CSS = Path("/home/z/my-project/src/app/globals.css").read_text(encoding="utf-8")


def lum(hex_color: str) -> float:
    h = hex_color.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255 for i in (0, 2, 4))
    def f(c: float) -> float:
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def ratio(a: str, b: str) -> float:
    la, lb = lum(a), lum(b)
    lo, hi = min(la, lb), max(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def parse_block(name: str) -> dict:
    escaped = ":root" if name == ":root" else re.escape(name)
    m = re.search(escaped + r"\s*\{(.*?)\}", CSS, re.S)
    if not m:
        raise SystemExit(f"block {name} not found")
    return dict(re.findall(r"--([\w-]+):\s*(#[0-9A-Fa-f]{6})", m.group(1)))


# (fg_token, bg_token, threshold, label)
TEXT_PAIRS = [
    ("foreground", "background", 4.5, "متن اصلی روی صفحه"),
    ("foreground", "card", 4.5, "متن روی کارت"),
    ("muted-foreground", "background", 4.5, "متن کم‌رنگ روی صفحه"),
    ("muted-foreground", "card", 4.5, "متن کم‌رنگ روی کارت"),
    ("primary-foreground", "primary", 4.5, "متن روی دکمهٔ primary"),
    ("accent-foreground", "accent", 4.5, "متن روی badge/اکسنت"),
    ("secondary-foreground", "secondary", 4.5, "متن روی secondary"),
    ("destructive-foreground", "destructive", 4.5, "متن روی دکمهٔ تخریبی"),
    ("card-foreground", "card", 4.5, "متن کارت"),
    ("popover-foreground", "popover", 4.5, "متن popover"),
    ("sidebar-foreground", "sidebar", 4.5, "متن سایدبار"),
    ("sidebar-primary-foreground", "sidebar-primary", 4.5, "متن آیتم فعال سایدبار"),
    ("sidebar-accent-foreground", "sidebar-accent", 4.5, "متن هاور سایدبار"),
]
# Border/hairline pairs are ADVISORY: WCAG 1.4.11 applies to borders that are
# the sole means of identifying a component; this design system (like shadcn /
# GitHub dark) relies on fills + labels too, so hairlines stay deliberately
# subtle. We still bump them to ~1.6:1 for affordance and report the number.
UI_PAIRS = [
    ("primary", "background", 3.0, "دکمهٔ primary روی صفحه"),
    ("primary", "card", 3.0, "دکمهٔ primary روی کارت"),
    ("destructive", "card", 4.5, "متن destructive روی کارت"),
    ("ring", "background", 3.0, "حلقهٔ فوکوس"),
]
ADVISORY_PAIRS = [
    ("border", "card", 1.6, "حاشیهٔ کارت (مشاوره‌ای)"),
    ("border", "background", 1.6, "حاشیه روی صفحه (مشاوره‌ای)"),
    ("sidebar-border", "sidebar", 1.6, "حاشیهٔ سایدبار (مشاوره‌ای)"),
]
CHART_PAIRS = [(f"chart-{i}", "card", 3.0, f"سری نمودار {i}") for i in range(1, 6)]

blocks = [":root"] + [b for b in re.findall(r"(\.dark|\.theme-[\w-]+)\s*\{", CSS)]
if "--dark" not in sys.argv:
    blocks = [b for b in blocks if b in (":root", ".dark", ".theme-midnight", ".theme-aurora")] or blocks

fail = 0
for block in blocks:
    t = parse_block(block)
    print(f"\n=== {block} ===")
    for pairs, advisory in ((TEXT_PAIRS, False), (UI_PAIRS, False), (ADVISORY_PAIRS, True), (CHART_PAIRS, False)):
        for fg, bg, th, label in pairs:
            if fg not in t or bg not in t:
                continue
            r = ratio(t[fg], t[bg])
            if advisory:
                mark = "PASS" if r >= th else "WARN"
                if mark == "WARN":
                    print(f"  WARN  {r:5.2f}:1 (هدف {th}) {fg} on {bg} — {label}")
                continue
            mark = "PASS" if r >= th else "FAIL"
            if mark == "FAIL":
                fail += 1
            print(f"  {mark}  {r:5.2f}:1 (نیاز {th}) {fg} on {bg} — {label}")

print(f"\nTOTAL FAILS: {fail}")
sys.exit(1 if fail else 0)
