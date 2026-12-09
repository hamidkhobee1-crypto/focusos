#!/usr/bin/env python3
"""Generate the 12 OfficeFlow palette blocks for FocusOS globals.css.

Reads the uploaded ThemeKit pack (json/themes.json) and deterministically maps
its tokens onto the FocusOS/shadcn token vocabulary:

  background←--bg  foreground←--text  card/popover←--surface
  primary←--c-primary (+hover/soft/ink)  secondary←--c-primary-soft
  muted←--surface-2  muted-foreground←--muted  border/input←--border
  ring←--c-primary  destructive←--c-danger  accent←per-theme pick
  chart-1..5←primary/warn/success/purple/text
  sidebar←--surface-2 (+primary/soft accents)  notice-*←c-*-soft blends

Output: /tmp/of-palettes.css  (12 blocks, appended to src/app/globals.css by
the caller) and /tmp/of-presets.json (swatch rows for src/lib/theme.ts).

FocusOS geometry (--radius) is intentionally NOT overridden: the pack supplies
the color layer only (see its README compatibility note).
"""
import json

PACK = "/tmp/theme-pack/json/themes.json"
OUT_CSS = "/tmp/of-palettes.css"
OUT_PRESETS = "/tmp/of-presets.json"

# Map: pack id -> FocusOS value, css class suffix, family label fields.
# accent pick chosen per theme so ghost-hover/accent stays a distinct hue.
THEMES = [
    # pack_id, value,        accent_source, label_fa,   description_fa
    ("light", "OF_LIGHT", "warn",   "روشن سرد",   "آبی کلاسیک روی زمینهٔ روشن"),
    ("cream", "OF_CREAM", "purple", "کرم کاراملی", "گرمای کرم با قهوه‌ای ملایم"),
    ("rose",  "OF_ROSE",  "purple", "رزگلد",      "رزگلد مدرن و آرام"),
    ("mint",  "OF_MINT",  "warn",   "نعنایی",     "سبز نعنایی تازه و شاداب"),
    ("sand",  "OF_SAND",  "purple", "شنی صحرا",   "طلایی شنی گرم و خوش‌خوان"),
    ("warm",  "OF_WARM",  "purple", "تیره گرم",   "تیرهٔ خوش‌رنگ با نارنجی گرم"),
    ("dark",  "OF_DARK",  "warn",   "تیره آبی",   "تیرهٔ کم‌خیرگی با آبی روشن"),
    ("night", "OF_NIGHT", "info",   "شب بنفش",    "بنفش شبانهٔ عمیق"),
    ("forest","OF_FOREST","warn",   "جنگل سبز",   "سبز جنگل روی زمینهٔ تیره"),
    ("ocean", "OF_OCEAN", "purple", "اقیانوس",    "فیروزه‌ای عمیق اقیانوس"),
    ("mocha", "OF_MOCHA", "info",   "شکلاتی",     "شکلاتی با رز ملایم"),
    ("neon",  "OF_NEON",  "purple", "نئون سایبری", "نئون سبز روی مشکی براق"),
]

HEX_DIGITS = "0123456789abcdef"


def norm(hexstr: str) -> str:
    h = hexstr.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return h.upper()


def parse(hexstr: str):
    h = norm(hexstr)
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def blend(c1, c2, w1: float):
    """Mix two colors: w1 = weight of c1 (0..1), linear RGB blend."""
    a, b = parse(c1), parse(c2)
    return tuple(round(a[i] * w1 + b[i] * (1 - w1)) for i in range(3))


def to_hex(rgb) -> str:
    return "#" + "".join(f"{v:02X}" for v in rgb)


def lum(hexstr: str) -> float:
    h = norm(hexstr).lstrip("#")
    def f(c):
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (int(h[i:i+2], 16) / 255 for i in (0, 2, 4))
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def contrast(a: str, b: str) -> float:
    lo, hi = sorted([lum(a), lum(b)])
    return (hi + 0.05) / (lo + 0.05)


def shift(fg: str, toward: str, step: float) -> str:
    """Move fg toward `toward` by `step` (0..1)."""
    return to_hex(blend(fg, toward, 1 - step))


def ensure_text(fg: str, bg: str, direction: str, target: float = 4.5) -> str:
    """AA fix for TEXT tokens. direction="darken": move fg toward black
    (light mode text, and inks riding on mid-luminance fills).
    direction="lighten": move fg toward white (dark mode text)."""
    if contrast(fg, bg) >= target:
        return fg
    base = "#000000" if direction == "darken" else "#FFFFFF"
    for s in range(1, 101):
        cand = shift(fg, base, s * 0.01)
        if contrast(cand, bg) >= target:
            return cand
    return base  # pure black/white — maximum achievable contrast


def ensure_bg_for_white(bg: str, target: float = 4.5) -> str:
    """AA fix for a BG that must carry a white label (darken toward black)."""
    if contrast("#FFFFFF", bg) >= target:
        return bg
    for s in range(1, 61):
        cand = shift(bg, "#000000", s * 0.01)
        if contrast("#FFFFFF", cand) >= target:
            return cand
    return shift(bg, "#000000", 0.60)


def main() -> None:
    pack = json.load(open(PACK, encoding="utf-8"))
    by_id = {t["id"]: t for t in pack["themes"]}

    css_blocks = []
    presets = []
    for pack_id, value, accent_src, label, desc in THEMES:
        t = by_id[pack_id]
        tok = t["tokens"]
        mode = t["mode"]  # light | dark
        T = lambda k: tok[k]  # noqa: E731

        warn = T("--c-warn")
        warn_soft = T("--c-warn-soft")
        danger = T("--c-danger")
        danger_soft = T("--c-danger-soft")
        success = T("--c-success")
        success_soft = T("--c-success-soft")
        info = T("--c-info")
        info_soft = T("--c-info-soft")
        accent = T(f"--c-{accent_src}")

        # ── AA-fix pass (same practice as decision #12 for the curated
        # palettes): text tokens are nudged toward black (light mode) or white
        # (dark mode) until every contract pair clears 4.5:1. Base pack hues
        # (bg / surface / border / softs) stay untouched.
        surfaces = [T("--bg"), T("--surface"), T("--surface-2")]
        if mode == "light":
            # Dark text: the DARKEST surface is the worst case.
            worst_page = min(surfaces, key=lum)
            text_dir = "darken"
        else:
            # Light text: the LIGHTEST surface is the worst case.
            worst_page = max(surfaces, key=lum)
            text_dir = "lighten"

        primary = T("--c-primary")
        primary_fg = T("--on-primary")
        if mode == "light" and contrast("#FFFFFF", primary) < 4.5:
            # White label on the primary button must clear AA: darken the
            # primary hue (never the label) just enough.
            primary = ensure_bg_for_white(primary)

        # Accent ink: dark ink on light fills (default), but when the accent
        # fill is itself too dark for ANY black ink to reach AA (e.g. purple
        # on cream/rose/sand — black tops out at 3.8:1), flip to a light ink,
        # the same practice as the curated sepia palette.
        if contrast("#000000", accent) >= 4.5:
            accent_fg = ensure_text(to_hex(blend(accent, "#000000", 0.5)), accent, "darken")
        else:
            accent_fg = ensure_text("#FFFFFF", accent, "lighten")

        destructive = danger
        if mode == "light":
            # destructive doubles as error TEXT on card → darken if needed;
            # the white button label then passes even more comfortably.
            destructive = ensure_text(danger, worst_page, "darken")
            destructive_fg = "#FFFFFF"
        else:
            # error text on dark card → lighten; button label is a deep ink.
            destructive = ensure_text(danger, worst_page, "lighten")
            destructive_fg = ensure_text(to_hex(blend(danger, "#000000", 0.12)), destructive, "darken")

        muted_fg = ensure_text(T("--muted"), worst_page, text_dir)
        notice_success_text = ensure_text(success, success_soft, text_dir)
        notice_info_text = ensure_text(info, info_soft, text_dir)
        notice_warn_text = ensure_text(warn, warn_soft, text_dir)
        notice_error_text = ensure_text(destructive, danger_soft, text_dir)

        if mode == "light":
            notice_border = lambda soft, c: to_hex(blend(soft, c, 0.50))  # noqa: E731
        else:
            notice_border = lambda soft, c: to_hex(blend(soft, c, 0.42))  # noqa: E731

        lines = [f'/* OfficeFlow — {t["name_fa"]} ({pack_id}, {mode}) → {value} */']
        lines.append(f'.theme-of-{pack_id} {{')
        pairs = [
            ("--background", T("--bg")),
            ("--foreground", T("--text")),
            ("--card", T("--surface")),
            ("--card-foreground", T("--text")),
            ("--popover", T("--surface")),
            ("--popover-foreground", T("--text")),
            ("--primary", primary),
            ("--primary-foreground", primary_fg),
            ("--secondary", T("--c-primary-soft")),
            ("--secondary-foreground", T("--c-primary-ink")),
            ("--muted", T("--surface-2")),
            ("--muted-foreground", muted_fg),
            ("--accent", accent),
            ("--accent-foreground", accent_fg),
            ("--destructive", destructive),
            ("--destructive-foreground", destructive_fg),
            ("--border", T("--border")),
            ("--input", T("--border")),
            ("--ring", T("--c-primary")),
            ("--chart-1", T("--c-primary")),
            ("--chart-2", warn),
            ("--chart-3", success),
            ("--chart-4", T("--c-purple")),
            ("--chart-5", T("--text")),
            ("--sidebar", T("--surface-2")),
            ("--sidebar-foreground", T("--text")),
            ("--sidebar-primary", primary),
            ("--sidebar-primary-foreground", T("--on-primary")),
            ("--sidebar-accent", T("--c-primary-soft")),
            ("--sidebar-accent-foreground", T("--c-primary-ink")),
            ("--sidebar-border", T("--border")),
            ("--sidebar-ring", T("--c-primary")),
            ("--notice-success-bg", success_soft),
            ("--notice-success-border", notice_border(success_soft, success)),
            ("--notice-success-text", notice_success_text),
            ("--notice-info-bg", info_soft),
            ("--notice-info-border", notice_border(info_soft, info)),
            ("--notice-info-text", notice_info_text),
            ("--notice-warning-bg", warn_soft),
            ("--notice-warning-border", notice_border(warn_soft, warn)),
            ("--notice-warning-text", notice_warn_text),
            ("--notice-error-bg", danger_soft),
            ("--notice-error-border", notice_border(danger_soft, danger)),
            ("--notice-error-text", notice_error_text),
        ]
        for k, v in pairs:
            lines.append(f"  {k}: {v};")
        lines.append("}")
        css_blocks.append("\n".join(lines))

        presets.append(
            {
                "value": value,
                "packId": pack_id,
                "label": label,
                "description": desc,
                "mode": mode,
                "cssClass": f"theme-of-{pack_id}",
                "swatch": [T("--bg"), T("--c-primary"), accent],
            }
        )

    with open(OUT_CSS, "w", encoding="utf-8") as f:
        f.write("\n\n".join(css_blocks) + "\n")
    with open(OUT_PRESETS, "w", encoding="utf-8") as f:
        json.dump(presets, f, ensure_ascii=False, indent=2)

    print(f"wrote {OUT_CSS} ({len(css_blocks)} blocks) and {OUT_PRESETS}")


if __name__ == "__main__":
    main()
