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
 * INDICATOR: a small, quiet chip in the shell header. It reads the shared
 * external store (`src/lib/agent-state-store.ts`, useSyncExternalStore —
 * the wave-66 pattern; no setState in effects), shows the active mode, and
 * turns red when the emergency kill switch (کلید قطع اضطراری) is blown.
 * Clicking it opens /agent. Monochrome + destructive tokens only — no
 * per-theme colors, so all 21 theme palettes stay intact.
 */

import { useEffect } from "react";
import Link from "next/link";
import { Bot, ShieldBan } from "lucide-react";
import { useSyncExternalStore } from "react";
import { api } from "@/components/shared/api-client";
import {
  AGENT_STATE_EVENT,
  broadcastAgentSnapshot,
  getAgentSnapshot,
  setAgentSnapshot,
  subscribeAgentState,
  type AgentSnapshot,
} from "@/lib/agent-state-store";
import { cn } from "@/lib/utils";

const MODE_LABEL: Record<string, string> = {
  OFF: "خاموش",
  OBSERVER: "مشاهده‌گر",
  ADVISOR: "مشاور",
  COPILOT: "همکار",
  OPERATOR: "اپراتور",
  SUPERVISOR: "سرپرست",
  // Legacy stored value — kept readable so an old frozen
  // killPreviousMode never renders as "خاموش".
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
        const payload = await api<{ agent: AgentSnapshot }>("/api/agent");
        const agent = payload.agent;
        if (cancelled) return;
        setAgentSnapshot(agent);
        if (!agent.killed && agent.mode !== "OFF") {
          await api<{ result: unknown }>("/api/agent/tick", { method: "POST" });
        }
      } catch {
        // honest silence: auth/edge blips must not spam the console
      } finally {
        if (!cancelled && timer === null) timer = setTimeout(() => { timer = null; probe(); }, 60_000);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") probe();
    };

    void probe();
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
  const state = useSyncExternalStore(subscribeAgentState, getAgentSnapshot, () => null);

  useEffect(() => {
    const sync = async () => {
      try {
        const payload = await api<{ agent: AgentSnapshot }>("/api/agent");
        if (payload.agent) setAgentSnapshot(payload.agent);
      } catch {
        /* quiet */
      }
    };
    void sync();
    const onEvent = (e: Event) => {
      const detail = (e as CustomEvent).detail as AgentSnapshot | undefined;
      if (detail) setAgentSnapshot(detail);
    };
    window.addEventListener(AGENT_STATE_EVENT, onEvent);
    return () => {
      window.removeEventListener(AGENT_STATE_EVENT, onEvent);
    };
  }, []);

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
