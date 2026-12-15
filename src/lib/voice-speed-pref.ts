/**
 * Per-device playback SPEED of the Persian voice guides (wave #70 — «گویش‌های
 * دیگر» answered honestly: the studio TTS provider offers exactly TWO real
 * Persian voices, Dilara and Farid, both in standard Persian; regional
 * dialect voices do not exist in ANY accessible neural provider, and voices
 * of other languages (Azerbaijani, Pashto…) reading Persian text are
 * wrong-language audio, NOT an accent — FocusOS never fabricates one. The
 * closest REAL voice customization is therefore the playback speed: the
 * owner tunes how fast the same professional studio voice reads.
 *
 * Device-local by the same reasoning as the speaker choice and the caption
 * visibility (decisions #23/#66/#68): how fast audio should play is a
 * property of the device and the listener, so it is stored via localStorage,
 * NOT as an account setting.
 *
 * Four discrete rates, stored as exact strings; anything else (corrupted or
 * absent) means "unknown" — the studio-mastered pace (1×, decision #62)
 * applies. Pure and node-testable: a Storage-like interface is injected,
 * and a tiny live store (the voice-speaker-pref DNA) links the Settings
 * card, every guide player and the runtime announcer.
 */

import type { PrefStorage } from "./voice-feedback-pref";

export const VOICE_SPEED_STORAGE_KEY = "focusos.voiceSpeed";

export type VoiceSpeedId = "0.75" | "1" | "1.25" | "1.5";

/** The exact ids that may be stored; anything else is unknown. */
const VALID_SPEEDS: readonly VoiceSpeedId[] = ["0.75", "1", "1.25", "1.5"];

/** The studio-mastered pace (decision #62) until the device says otherwise. */
export const DEFAULT_VOICE_SPEED: VoiceSpeedId = "1";

/** Numeric rate for the HTMLMediaElement / SpeechSynthesis APIs. */
export function voiceSpeedNumber(id: VoiceSpeedId): number {
  return Number(id);
}

/** Only the four exact ids pass; anything else (or absent) is unknown. */
export function parseVoiceSpeedPref(value: string | null): VoiceSpeedId | null {
  for (const valid of VALID_SPEEDS) {
    if (value === valid) return valid;
  }
  return null;
}

export function writeVoiceSpeedPref(storage: PrefStorage, speed: VoiceSpeedId): void {
  storage.setItem(VOICE_SPEED_STORAGE_KEY, speed);
}

/* ------------------------- in-memory live store ------------------------- */

type SpeedListener = (speed: VoiceSpeedId) => void;

const listeners = new Set<SpeedListener>();
let current: VoiceSpeedId | null = null;
let initDone = false;

/**
 * Self-initialization on the FIRST client read (useSyncExternalStore's
 * getSnapshot) — the same lazy pattern as the speaker store: no mount
 * effect, no setState-in-effect. SSR never initializes (no window) and
 * renders the studio pace; on hydration the client snapshot re-reads and
 * React re-renders if the device chose differently.
 */
function ensureInit(): void {
  if (initDone || typeof window === "undefined") return;
  initDone = true;
  const parsed = parseVoiceSpeedPref(window.localStorage.getItem(VOICE_SPEED_STORAGE_KEY));
  if (parsed) current = parsed;
}

/** The active speed id; "1" (the studio pace) until explicitly changed. */
export function getVoiceSpeed(): VoiceSpeedId {
  ensureInit();
  return current ?? DEFAULT_VOICE_SPEED;
}

/** The active speed as a number for the audio/utterance APIs. */
export function getVoiceSpeedNumber(): number {
  return voiceSpeedNumber(getVoiceSpeed());
}

/**
 * Change the active speed, broadcast to subscribers and (when a storage is
 * given) persist. Idempotent: no broadcast when the value is unchanged.
 */
export function setVoiceSpeed(speed: VoiceSpeedId, persist?: PrefStorage): void {
  if (persist) writeVoiceSpeedPref(persist, speed);
  initDone = true;
  // Compare against the EFFECTIVE value: an explicit "1" when the store was
  // still untouched did not change what anyone hears — no broadcast, no
  // spurious re-renders.
  if ((current ?? DEFAULT_VOICE_SPEED) === speed) {
    current = speed;
    return;
  }
  current = speed;
  for (const listener of [...listeners]) {
    try {
      listener(speed);
    } catch {
      // Isolated: one bad subscriber must never desync the speed store.
    }
  }
}

export function subscribeVoiceSpeed(listener: SpeedListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Read the stored preference into the live store. Returns the applied value —
 * "1" when absent/corrupted (the studio pace), else the stored id.
 */
export function applyVoiceSpeedPref(storage: PrefStorage): VoiceSpeedId {
  const stored = parseVoiceSpeedPref(storage.getItem(VOICE_SPEED_STORAGE_KEY));
  const applied = stored ?? DEFAULT_VOICE_SPEED;
  setVoiceSpeed(applied);
  return applied;
}

/** Test-only reset so node tests never leak store state between cases. */
export function resetVoiceSpeedForTests(): void {
  current = null;
  initDone = false;
  listeners.clear();
}
