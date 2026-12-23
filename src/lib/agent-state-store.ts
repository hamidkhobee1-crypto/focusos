/**
 * Agent state store (wave #69): a pure, node-testable external store for the
 * AI-agent snapshot shared by the shell indicator, the heartbeat and the
 * agent console. It follows the exact pattern the codebase adopted in
 * wave #66 for device prefs (voice-speaker-pref): a module-level immutable
 * snapshot + subscribe/getSnapshot for `useSyncExternalStore` — the
 * React-recommended way to consume an external system without
 * setState-in-effect.
 *
 * Writes happen ONLY from completed async fetches or window events (never
 * synchronously inside an effect body). A null snapshot means "not fetched
 * yet" — consumers render nothing instead of inventing state.
 */

export interface AgentSnapshot {
  // The canonical five-tier ladder; the server maps any stored legacy value
  // (PILOT) through the alias at read time — the client never sees "PILOT".
  mode: "OFF" | "OBSERVER" | "ADVISOR" | "COPILOT" | "OPERATOR" | "SUPERVISOR";
  killed: boolean;
  killReason: string;
  killPreviousMode: string;
  killedAt: string | null;
  lastTickAt: string | null;
  actionsUsedToday: number;
  prefsRaw: string;
}

export const AGENT_STATE_EVENT = "fos:agent-state";

let snapshot: AgentSnapshot | null = null;
const listeners = new Set<() => void>();

/** Stable getSnapshot for useSyncExternalStore (identity-stable between writes). */
export function getAgentSnapshot(): AgentSnapshot | null {
  return snapshot;
}

export function subscribeAgentState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Single write path — updates the snapshot and notifies every subscriber. */
export function setAgentSnapshot(next: AgentSnapshot): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

/**
 * Cross-tab/window broadcast (keeps the /agent console and the shell chip in
 * sync inside the same document). Pure dispatch — safe anywhere.
 */
export function broadcastAgentSnapshot(next: AgentSnapshot | null): void {
  if (typeof window === "undefined" || !next) return;
  window.dispatchEvent(new CustomEvent(AGENT_STATE_EVENT, { detail: next }));
  setAgentSnapshot(next);
}
