// Wave #60 — validates the EMERALD_GOLD («اکوسیستم زرین») palette against
// the SAME WCAG contract tests/unit/palette-contrast.test.ts enforces, BEFORE
// the values are written into globals.css. Run: node scripts/validate-golden-palette.mjs

function luminance(hex) {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const f = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a, b) {
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (hi + 0.05) / (lo + 0.05);
}

// Draft tokens for .theme-emerald-gold (dark family).
const T = {
  background: "#0B120E",
  foreground: "#EDE9DD",
  card: "#12201A",
  "card-foreground": "#EDE9DD",
  popover: "#12201A",
  "popover-foreground": "#EDE9DD",
  primary: "#E3B84B",
  "primary-foreground": "#241A05",
  secondary: "#1B3327",
  "secondary-foreground": "#C9E3D2",
  muted: "#16261E",
  "muted-foreground": "#A3B3A6",
  accent: "#1D4A36",
  "accent-foreground": "#D8F0E3",
  destructive: "#E58A80",
  "destructive-foreground": "#2A0F0B",
  border: "#244033",
  input: "#244033",
  ring: "#E3B84B",
  "chart-1": "#E3B84B",
  "chart-2": "#4FAE85",
  "chart-3": "#C98A2D",
  "chart-4": "#8FBF6F",
  "chart-5": "#EDE9DD",
  sidebar: "#0E1A13",
  "sidebar-foreground": "#EDE9DD",
  "sidebar-primary": "#E3B84B",
  "sidebar-primary-foreground": "#241A05",
  "sidebar-accent": "#1B3327",
  "sidebar-accent-foreground": "#C9E3D2",
  "sidebar-border": "#244033",
  "sidebar-ring": "#E3B84B",
  "notice-success-bg": "#14301F",
  "notice-success-border": "#2F7A52",
  "notice-success-text": "#7FD6A4",
  "notice-info-bg": "#10303A",
  "notice-info-border": "#2E7A8F",
  "notice-info-text": "#6FC4DE",
  "notice-warning-bg": "#332605",
  "notice-warning-border": "#A98F08",
  "notice-warning-text": "#EFC75E",
  "notice-error-bg": "#3A150F",
  "notice-error-border": "#AC3A32",
  "notice-error-text": "#F0A49A",
};

const TEXT_PAIRS = [
  ["foreground", "background"],
  ["foreground", "card"],
  ["card-foreground", "card"],
  ["popover-foreground", "popover"],
  ["muted-foreground", "background"],
  ["muted-foreground", "card"],
  ["primary-foreground", "primary"],
  ["accent-foreground", "accent"],
  ["secondary-foreground", "secondary"],
  ["sidebar-foreground", "sidebar"],
  ["sidebar-primary-foreground", "sidebar-primary"],
  ["sidebar-accent-foreground", "sidebar-accent"],
  ["notice-success-text", "notice-success-bg"],
  ["notice-info-text", "notice-info-bg"],
  ["notice-warning-text", "notice-warning-bg"],
  ["notice-error-text", "notice-error-bg"],
];

let fail = 0;
for (const [fg, bg] of TEXT_PAIRS) {
  const c = contrast(T[fg], T[bg]);
  const ok = c >= 4.5;
  if (!ok) fail++;
  console.log(`${ok ? "✓" : "✗"} ${fg} on ${bg}: ${c.toFixed(2)}`);
}
console.log(
  `${contrast(T.destructive, T.card) >= 4.5 ? "✓" : "✗"} destructive on card: ${contrast(T.destructive, T.card).toFixed(2)}`
);
console.log(
  `${contrast(T["destructive-foreground"], T.destructive) >= 4.5 ? "✓" : "✗"} destructive-fg on destructive: ${contrast(T["destructive-foreground"], T.destructive).toFixed(2)}`
);
for (let i = 1; i <= 5; i++) {
  const c = contrast(T[`chart-${i}`], T.card);
  const ok = c >= 3;
  if (!ok) fail++;
  console.log(`${ok ? "✓" : "✗"} chart-${i} on card: ${c.toFixed(2)}`);
}
process.exit(fail ? 1 : 0);
