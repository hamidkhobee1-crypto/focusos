/**
 * Per-device choice of the Persian voice-guide speaker (wave #66 —
 * «انتخاب گویندهٔ حرفه‌ای»). FocusOS ships TWO pre-generated neural speaker
 * packs (public/audio/guides for Dilara — female, and public/audio/guides-farid
 * for Farid — male); this preference decides which pack plays AND which
 * platform voice the runtime spoken feedback prefers. Audio capability is
 * inherent to the DEVICE, so like the spoken-feedback flag (decision #23)
 * this is stored locally via localStorage — NOT an account setting.
 *
 * The pre-generated MP3 packs are the core voice contract (decisions #15-21);
 * this preference only switches BETWEEN them — it can never turn the guides
 * off, and a corrupted/absent value always falls back to the original
 * Dilara pack.
 *
 * Two layers, both pure and node-testable:
 *   1. storage helpers (parse/write/apply) — the same shape as
 *      voice-feedback-pref, Storage-like injected;
 *   2. a tiny in-memory store with subscribe() — the live link between the
 *      Settings card, the guide player (next play uses the new pack) and the
 *      runtime announcer (reads the store at speak time).
 */

export const VOICE_SPEAKER_STORAGE_KEY = "focusos.voiceSpeaker";

export type VoiceSpeakerId = "dilara" | "farid";

import type { PrefStorage } from "./voice-feedback-pref";

/** "dilara" | "farid" pass through; anything else (or absent) is unknown. */
export function parseVoiceSpeakerPref(value: string | null): VoiceSpeakerId | null {
  if (value === "dilara" || value === "farid") return value;
  return null;
}

export function writeVoiceSpeakerPref(storage: PrefStorage, speaker: VoiceSpeakerId): void {
  storage.setItem(VOICE_SPEAKER_STORAGE_KEY, speaker);
}

/* ------------------------- in-memory live store ------------------------- */

type SpeakerListener = (speaker: VoiceSpeakerId) => void;

const listeners = new Set<SpeakerListener>();
let current: VoiceSpeakerId | null = null;
let initDone = false;

/**
 * Self-initialization on the FIRST client read (useSyncExternalStore's
 * getSnapshot): the stored device choice is loaded lazily — no mount effect,
 * no setState-in-effect. SSR never initializes (no window) and renders the
 * original Dilara pack; on hydration the client snapshot re-reads and React
 * re-renders if the device chose differently — the designed uSES flow.
 */
function ensureInit(): void {
  if (initDone || typeof window === "undefined") return;
  initDone = true;
  const parsed = parseVoiceSpeakerPref(window.localStorage.getItem(VOICE_SPEAKER_STORAGE_KEY));
  if (parsed) current = parsed;
}

/** The active speaker; "dilara" until explicitly changed (original contract). */
export function getVoiceSpeaker(): VoiceSpeakerId {
  ensureInit();
  return current ?? "dilara";
}

/**
 * Change the active speaker, broadcast to subscribers and (when a storage is
 * given) persist. Idempotent: no broadcast when the value is unchanged.
 */
export function setVoiceSpeaker(
  speaker: VoiceSpeakerId,
  persist?: PrefStorage,
): void {
  if (persist) writeVoiceSpeakerPref(persist, speaker);
  initDone = true;
  // Compare against the EFFECTIVE value: an explicit "dilara" when the store
  // was still untouched (null) did not change what anyone hears — no
  // broadcast, no spurious re-renders.
  if ((current ?? "dilara") === speaker) {
    current = speaker;
    return;
  }
  current = speaker;
  for (const listener of [...listeners]) {
    try {
      listener(speaker);
    } catch {
      // Isolated: one bad subscriber must never desync the speaker store.
    }
  }
}

export function subscribeVoiceSpeaker(listener: SpeakerListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Read the stored preference into the live store. Returns the applied value —
 * "dilara" when absent/corrupted (the original contract), else the stored id.
 */
export function applyVoiceSpeakerPref(storage: PrefStorage): VoiceSpeakerId {
  const stored = parseVoiceSpeakerPref(storage.getItem(VOICE_SPEAKER_STORAGE_KEY));
  const applied = stored ?? "dilara";
  setVoiceSpeaker(applied);
  return applied;
}

/** Test-only reset so node tests never leak store state between cases. */
export function resetVoiceSpeakerForTests(): void {
  current = null;
  initDone = false;
  listeners.clear();
}
