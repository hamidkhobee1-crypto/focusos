#!/usr/bin/env python3
"""Pick corrected palette values: keep hue, adjust lightness until the
target contrast is met. Prints exact hex values to patch into globals.css."""
import colorsys


def lum(hex_color: str) -> float:
    h = hex_color.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255 for i in (0, 2, 4))
    f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def ratio(a: str, b: str) -> float:
    la, lb = lum(a), lum(b)
    lo, hi = min(la, lb), max(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def adjust(orig: str, bg: str, target: float, direction: str) -> str:
    """Lighten (direction='up') or darken ('down') orig, same hue/sat, until
    contrast vs bg >= target (with a little margin already in target)."""
    h = orig.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255 for i in (0, 2, 4))
    hh, ll, ss = colorsys.rgb_to_hls(r, g, b)
    step = 0.01 if direction == "up" else -0.01
    for _ in range(60):
        ll = max(0.0, min(1.0, ll + step))
        rgb = colorsys.hls_to_rgb(hh, ll, ss)
        cand = "#%02X%02X%02X" % tuple(round(c * 255) for c in rgb)
        if ratio(cand, bg) >= target:
            return cand
    return cand


CASES = [
    # (palette, token, current, vs-bg, target, direction)
    (".dark", "destructive", "#C96B62", "#202725", 5.0, "up"),   # text-destructive on card, with margin
    (".theme-midnight", "border", "#22304A", "#121B2D", 1.6, "up"),
    (".theme-aurora", "border", "#272F4E", "#171D31", 1.6, "up"),
    (".dark", "border", "#2C3432", "#202725", 1.6, "up"),
    (".theme-ocean", "chart-3", "#4EA0C4", "#FFFFFF", 3.3, "down"),
    (".theme-ocean", "chart-4", "#8FB8A8", "#FFFFFF", 3.3, "down"),
    (".theme-forest", "chart-3", "#7BA05B", "#FFFFFF", 3.3, "down"),
    (".theme-sunset", "chart-3", "#E0A458", "#FFFFFF", 3.3, "down"),
    (".theme-sepia", "chart-3", "#C0913F", "#FFFDF7", 3.3, "down"),
]

for pal, tok, cur, bg, tgt, d in CASES:
    new = adjust(cur, bg, tgt, d)
    print(f"{pal:18s} --{tok}: {cur} -> {new}   (ratio {ratio(cur,bg):.2f} -> {ratio(new,bg):.2f}, bg {bg})")

# destructive-foreground candidates: same hue family, very dark
DFGS = {".dark": "#C96B62", ".theme-midnight": "#D96A5F", ".theme-aurora": "#D96A5F"}
print()
for pal, base in DFGS.items():
    new = adjust(base, base, 6.0, "down")  # very dark version of same hue
    ld_ratio_new = ratio(new, base)
    print(f"{pal:18s} --destructive-foreground: -> {new}  (on destructive base {base}: {ld_ratio_new:.2f}:1)")

# verify .dark chart-3 candidate (lighten dark sage) and lightness distinctness vs chart-1
new_c3 = adjust("#31403A", "#202725", 3.4, "up")
print(f"\n.dark chart-3: #31403A -> {new_c3}  (on card: {ratio(new_c3,'#202725'):.2f}:1; chart-1 #7FA893 on card: {ratio('#7FA893','#202725'):.2f}:1)")
