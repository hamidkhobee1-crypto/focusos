#!/usr/bin/env python3
"""Check WCAG contrast of the generated OF palettes against the FocusOS
contract (tests/unit/palette-contrast.test.ts). Prints failing pairs."""
import json, re

CSS = open("/home/z/my-project/src/app/globals.css", encoding="utf-8").read()

def lum(h):
    h = h.lstrip("#")
    def f(c):
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (int(h[i:i+2], 16) / 255 for i in (0, 2, 4))
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)

def contrast(a, b):
    lo, hi = sorted([lum(a), lum(b)])
    return (hi + 0.05) / (lo + 0.05)

TEXT_PAIRS = [
    ("foreground", "background"), ("foreground", "card"),
    ("card-foreground", "card"), ("popover-foreground", "popover"),
    ("muted-foreground", "background"), ("muted-foreground", "card"),
    ("primary-foreground", "primary"), ("accent-foreground", "accent"),
    ("secondary-foreground", "secondary"),
    ("sidebar-foreground", "sidebar"),
    ("sidebar-primary-foreground", "sidebar-primary"),
    ("sidebar-accent-foreground", "sidebar-accent"),
    ("notice-success-text", "notice-success-bg"),
    ("notice-info-text", "notice-info-bg"),
    ("notice-warning-text", "notice-warning-bg"),
    ("notice-error-text", "notice-error-bg"),
]

presets = json.load(open("/tmp/of-presets.json"))
total_fail = 0
for p in presets:
    cls = p["cssClass"]
    m = re.search(rf"\.{cls}\s*\{{([\s\S]*?)\}}", CSS)
    toks = dict(re.findall(r"--([\w-]+):\s*(#[0-9A-Fa-f]{6})", m.group(1)))
    fails = []
    for fg, bg in TEXT_PAIRS:
        if fg in toks and bg in toks and contrast(toks[fg], toks[bg]) < 4.5:
            fails.append(f"  TEXT {fg} on {bg}: {contrast(toks[fg], toks[bg]):.2f} ({toks[fg]} on {toks[bg]})")
    if "destructive" in toks and "card" in toks and contrast(toks["destructive"], toks["card"]) < 4.5:
        fails.append(f"  DESTRUCTIVE on card: {contrast(toks['destructive'], toks['card']):.2f}")
    if toks.get("destructive-foreground") and contrast(toks["destructive-foreground"], toks["destructive"]) < 4.5:
        fails.append(f"  DESTRUCTIVE-FG on destructive: {contrast(toks['destructive-foreground'], toks['destructive']):.2f}")
    for i in range(1, 6):
        c = toks.get(f"chart-{i}")
        if c and contrast(c, toks["card"]) < 3:
            fails.append(f"  chart-{i} on card: {contrast(c, toks['card']):.2f} ({c})")
    if fails:
        total_fail += len(fails)
        print(f"{cls}:")
        print("\n".join(fails))
print(f"\nTOTAL FAILING: {total_fail}")
