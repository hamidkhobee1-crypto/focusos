"""Design & verify notice (toast) colors for all 8 FocusOS palette blocks.

Contract (locked into tests/unit/palette-contrast.test.ts):
  - notice-*-text on notice-*-bg >= 4.5:1 (AA, toasts carry real text)
  - notice-*-border on notice-*-bg >= 1.3:1 (advisory hairline, like other borders)
  - text hue keeps the palette family: greens for success, blues for info,
    ambers for warning, reds for error.
"""
import json

def lum(hex_: str) -> float:
    h = hex_.lstrip("#")
    def f(c: float) -> float:
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)

def contrast(a: str, b: str) -> float:
    lo, hi = sorted((lum(a), lum(b)))
    return (hi + 0.05) / (lo + 0.05)

# block -> type -> (bg, border, text)
NOTICE: dict[str, dict[str, tuple[str, str, str]]] = {
    ":root": {
        "success": ("#E4EFE7", "#BDD4C6", "#22502F"),
        "info":    ("#E4EDF2", "#BBD2E0", "#1F5578"),
        "warning": ("#F6EBD6", "#E2CD9E", "#6E4E12"),
        "error":   ("#F4E1DE", "#DFB7B0", "#842E26"),
    },
    "theme-dark": {
        "success": ("#20302B", "#3A554A", "#A3CFB2"),
        "info":    ("#1F2C33", "#385260", "#9CC3D8"),
        "warning": ("#322B1C", "#5C4F2C", "#DFC487"),
        "error":   ("#312420", "#5E4038", "#E3A79C"),
    },
    "theme-ocean": {
        "success": ("#E3EFE9", "#BAD6C8", "#235B3D"),
        "info":    ("#DFEDF5", "#AFD2E7", "#14507B"),
        "warning": ("#F7EBD5", "#E3CC9C", "#6E4E12"),
        "error":   ("#F4E1DE", "#DFB7B0", "#842E26"),
    },
    "theme-forest": {
        "success": ("#E3EFE0", "#B9D5B4", "#28522C"),
        "info":    ("#E4EDF2", "#B9D1DF", "#1F5578"),
        "warning": ("#F6EBD8", "#E2CB9F", "#6E4C12"),
        "error":   ("#F4E1DE", "#DFB7B0", "#842E26"),
    },
    "theme-sunset": {
        "success": ("#E4EFE8", "#BDD5C7", "#235C3D"),
        "info":    ("#E4EDF2", "#B9D1DF", "#1F5578"),
        "warning": ("#F8E9D2", "#E7CB97", "#7A4F0E"),
        "error":   ("#F4E1DE", "#DFB7B0", "#842E26"),
    },
    "theme-sepia": {
        "success": ("#E5EFE5", "#BDD6BF", "#2A5531"),
        "info":    ("#E6EEE9", "#C2D5C8", "#33584A"),
        "warning": ("#F4ECD4", "#DFC99C", "#64490F"),
        "error":   ("#F4E1DE", "#DFB7B0", "#842E26"),
    },
    "theme-midnight": {
        "success": ("#14292C", "#2B524D", "#93CFB8"),
        "info":    ("#14263E", "#2D5480", "#A5C6EC"),
        "warning": ("#312710", "#69511A", "#E9C674"),
        "error":   ("#301F1C", "#6C332B", "#EBA294"),
    },
    "theme-aurora": {
        "success": ("#12302B", "#2B5C4E", "#8EDFBF"),
        "info":    ("#192140", "#38437B", "#AAB2EE"),
        "warning": ("#312710", "#69511A", "#E9C674"),
        "error":   ("#301F1C", "#6C332B", "#EBA294"),
    },
}

failures: list[str] = []
report: dict[str, dict[str, dict[str, float]]] = {}
for block, kinds in NOTICE.items():
    report[block] = {}
    for kind, (bg, border, text) in kinds.items():
        t, b = contrast(text, bg), contrast(border, bg)
        report[block][kind] = {"text_on_bg": round(t, 2), "border_on_bg": round(b, 2)}
        if t < 4.5:
            failures.append(f"{block}/{kind}: text {t:.2f} < 4.5")
        if b < 1.3:
            failures.append(f"{block}/{kind}: border {b:.2f} < 1.3")

print(json.dumps(report, indent=1))
print("FAILURES:", failures if failures else "none — all pass")
