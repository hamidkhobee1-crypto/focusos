"use client";

/**
 * Agent heartbeat + indicator (wave #69 — «ایجنت هوشمند»).
 *
 * HEARTBEAT: an invisible poller mounted in the AppShell. Every 60 s (only
 * while the tab is visible) it asks GET /api/agent for the current state;
 * when a mode is actually active (and the kill-switch fuse is intact) it
 * runs POST /api/agent/tick so the pilot/copilot keeps steering. It renders
 * NOTHING and never throws — a dead heartbeat must never break the shell.
 *
 * INDICATOR: a small, quiet chip in the shell header. It listens to the
 * heartbeat's broadcast (`fos:agent-state` window events), shows the active
 * mode, and turns red when the emergency kill switch (کلید قطع اضطراری) is
 * blown. Clicking it opens /agent. Monochrome + destructive tokens only —
 * no per-theme colors, so all 21 theme palettes stay intact.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bot, ShieldBan } from "lucide-react";
import { api } from "@/components/shared/api-client";
import { cn } from "@/lib/utils";

export interface AgentStatePayload {
  agent: {
    mode: "OFF" | "ADVISOR" | "COPILOT" | "PILOT";
    killed: boolean;
    killReason: string;
    killPreviousMode: string;
    killedAt: string | null;
    lastTickAt: string | null;
    actionsUsedToday: number;
    prefsRaw: string;
  };
}

export const AGENT_STATE_EVENT = "fos:agent-state";

export function broadcastAgentState(state: AgentStatePayload["agent"] | null): void {
  if (typeof window === "undefined" || !state) return;
  window.dispatchEvent(new CustomEvent(AGENT_STATE_EVENT, { detail: state }));
}

const MODE_LABEL: Record<string, string> = {
  OFF: "خاموش",
  ADVISOR: "مشاور",
  COPILOT: "همکار",
  PILOT: "خلبان",
};

export function agentModeLabel(mode: string): string {
  return MODE_LABEL[mode] ?? "خاموش";
}

export function AgentHeartbeat() {
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const probe = async () => {
      if (cancelled) return;
      try {
        const payload = await api<AgentStatePayload>("/api/agent");
        const agent = payload.agent;
        broadcastAgentState(agent);
        if (!agent.killed && agent.mode !== "OFF") {
          await api<{ result: unknown }>("/api/agent/tick", { method: "POST" });
          broadcastAgentState(agent); // the tick's audit trail lives server-side
        }
      } catch {
        // honest silence: auth/edge blips must not spam the console
      } finally {
        if (!cancelled) timer = setTimeout(probe, 60_000);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible" && !timer) probe();
    };

    probe();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  return null;
}

export function AgentIndicator() {
  const [state, setState] = useState<AgentStatePayload["agent"] | null>(null);

  const sync = useCallback(async () => {
    try {
      const payload = await api<AgentStatePayload>("/api/agent");
      const agent = payload.agent;
      setState(agent);
      broadcastAgentState(agent);
    } catch {
      /* quiet */
    }
  }, []);

  useEffect(() => {
    sync();
    const onEvent = (e: Event) => {
      const detail = (e as CustomEvent).detail as AgentStatePayload["agent"] | undefined;
      if (detail) setState(detail);
    };
    window.addEventListener(AGENT_STATE_EVENT, onEvent);
    const onFocus = () => sync();
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener(AGENT_STATE_EVENT, onEvent);
      window.removeEventListener("focus", onFocus);
    };
  }, [sync]);

  if (!state || (state.mode === "OFF" && !state.killed)) return null;

  return (
    <Link
      href="/agent"
      aria-label="وضعیت ایجنت هوشمند"
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
        state.killed
          ? "border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/15"
          : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
      )}
    >
      {state.killed ? (
        <ShieldBan className="size-3.5" aria-hidden="true" />
      ) : (
        <Bot className="size-3.5" aria-hidden="true" />
      )}
      <span className="hidden sm:inline">
        {state.killed ? "ایجنت قطع شد" : `ایجنت: ${agentModeLabel(state.mode)}`}
      </span>
    </Link>
  );
}
