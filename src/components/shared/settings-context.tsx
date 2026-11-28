"use client";

import * as React from "react";
import { api } from "./api-client";
import type { MeDto } from "./api-types";

interface SettingsContextValue {
  user: MeDto["user"] | null;
  settings: MeDto["settings"] | null;
  loading: boolean;
  refresh: () => Promise<void>;
}

const SettingsContext = React.createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<{
    user: MeDto["user"] | null;
    settings: MeDto["settings"] | null;
    loading: boolean;
  }>({ user: null, settings: null, loading: true });

  const refresh = React.useCallback(async () => {
    try {
      const me = await api<MeDto>("/api/auth/me");
      setState({ user: me.user, settings: me.settings, loading: false });
    } catch {
      setState((prev) => ({ ...prev, loading: false }));
    }
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = React.useMemo<SettingsContextValue>(
    () => ({ ...state, refresh }),
    [state, refresh]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = React.useContext(SettingsContext);
  if (!ctx) {
    throw new Error("useSettings must be used inside SettingsProvider");
  }
  return ctx;
}
