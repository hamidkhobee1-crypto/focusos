"use client";

import * as React from "react";
import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  htmlClassesFor,
  isThemeValue,
  resolveBase,
  type ThemeValue,
} from "@/lib/theme";

interface ThemeContextValue {
  /** Selected theme (not resolved) — e.g. SYSTEM, OCEAN, MIDNIGHT. */
  theme: ThemeValue;
  /** Resolved light/dark base, including palette kind and OS preference. */
  resolvedTheme: "light" | "dark";
  /**
   * The ONLY way the palette changes (decision #53, owner request —
   * supersedes the #49 hover preview): an explicit user action (click /
   * keyboard Enter on a picker card, or the header carousel). Nothing in the
   * UI may apply a palette on hover/focus — resting the pointer on a picker
   * card must NEVER paint the page. Locked by tests/unit/theme-picker.test.ts.
   */
  setTheme: (value: ThemeValue) => void;
}

const ThemeContext = React.createContext<ThemeContextValue | null>(null);

function prefersDark(): boolean {
  return typeof window !== "undefined"
    ? window.matchMedia("(prefers-color-scheme: dark)").matches
    : false;
}

function applyTheme(value: ThemeValue): void {
  const classes = htmlClassesFor(value, prefersDark());
  document.documentElement.className = classes.join(" ");
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Server render + first client render: DARK (the dark-first default). The
  // boot script already set the real classes on <html> before paint, so
  // there is no visual flash; the effect below adopts the persisted choice.
  const [theme, setThemeState] = React.useState<ThemeValue>(DEFAULT_THEME);
  const [resolved, setResolved] = React.useState<"light" | "dark">("dark");

  // Adopt the persisted choice once (falling back to the dark-first default),
  // then keep SYSTEM in sync with the OS.
  React.useEffect(() => {
    let stored: ThemeValue = DEFAULT_THEME;
    try {
      const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (isThemeValue(raw)) stored = raw;
    } catch {
      // Storage unavailable — dark-first default.
    }
    setThemeState(stored);
    // Re-sync the <html> classes with the adopted value. Normally the boot
    // script already set them pre-paint and this is a no-op; but if the script
    // was ever blocked (CSP drift) or storage held a stale/invalid value, this
    // guarantees the DOM always matches the resolved theme.
    applyTheme(stored);
    setResolved(resolveBase(stored, prefersDark()));

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = () => {
      setThemeState((current) => {
        if (current === "SYSTEM") {
          applyTheme("SYSTEM");
          setResolved(prefersDark() ? "dark" : "light");
        }
        return current;
      });
    };
    media.addEventListener("change", onSystemChange);
    return () => media.removeEventListener("change", onSystemChange);
  }, []);

  const setTheme = React.useCallback((value: ThemeValue) => {
    setThemeState(value);
    applyTheme(value);
    setResolved(resolveBase(value, prefersDark()));
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, value);
    } catch {
      // Ignore persistence failures.
    }
    // Server sync is best-effort: local preference already applies.
    void fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: value }),
    }).catch(() => undefined);
  }, []);

  const value = React.useMemo<ThemeContextValue>(
    () => ({ theme, resolvedTheme: resolved, setTheme }),
    [theme, resolved, setTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = React.useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}
