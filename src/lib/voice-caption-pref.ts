/**
 * Per-device visibility of the voice-guide caption bar (wave #68 — owner
 * request: «در موبایل … متن آن هم در کادری به کاربر نشان داده می‌شود —
 * حرفه‌ای عمل کن و نشان نده»).
 *
 * The caption bar (decision #21) was mounted once in the root layout and
 * always showed the playing guide's transcript in a fixed bar at the bottom
 * of the screen. On a phone that bar eats a whole strip of the viewport for
 * the duration of the guide — the owner asked for it to be gone there.
 *
 * New contract, three values stored LOCALLY (display is a property of the
 * device, exactly like the speaker choice and the spoken-feedback flag):
 *   "desktop" (default) — caption shows on md+ screens only; hidden on
 *                         mobile where it was reported as unprofessional.
 *   "always"            — every device (accessibility: deaf users, noisy or
 *                         muted devices can still keep the transcript).
 *   "never"             — the caption bar never renders at all.
 *
 * Nothing here can stop the AUDIO: only the text box is controlled. The
 * guides themselves always play (decisions #15-21 remain intact).
 *
 * Two layers, both pure and node-testable — the same shape as
 * voice-feedback-pref / voice-speaker-pref:
 *   1. storage helpers (parse/write) — Storage-like injected;
 *   2. a tiny in-memory store with subscribe() — the live link between the
 *      Settings card and the layout-mounted caption bar.
 */

export const VOICE_CAPTION_STORAGE_KEY = "focusos.voiceCaption";

export type VoiceCaptionPref = "desktop" | "always" | "never";

import type { PrefStorage } from "./voice-feedback-pref";

/** Only the three exact ids pass; anything else (or absent) is unknown. */
export function parseVoiceCaptionPref(value: string | null): VoiceCaptionPref | null {
  if (value === "desktop" || value === "always" || value === "never") return value;
  return null;
}

export function writeVoiceCaptionPref(storage: PrefStorage, pref: VoiceCaptionPref): void {
  storage.setItem(VOICE_CAPTION_STORAGE_KEY, pref);
}

/* ------------------------- in-memory live store ------------------------- */

type CaptionListener = (pref: VoiceCaptionPref) => void;

const listeners = new Set<CaptionListener>();
let current: VoiceCaptionPref | null = null;
let initDone = false;

function ensureInit(): void {
  if (initDone || typeof window === "undefined") return;
  initDone = true;
  const parsed = parseVoiceCaptionPref(window.localStorage.getItem(VOICE_CAPTION_STORAGE_KEY));
  if (parsed) current = parsed;
}

/** The active caption preference; "desktop" until explicitly changed. */
export function getVoiceCaption(): VoiceCaptionPref {
  ensureInit();
  return current ?? "desktop";
}

/**
 * Change the caption preference, broadcast to subscribers and (when a
 * storage is given) persist. Idempotent: no broadcast when unchanged.
 */
export function setVoiceCaption(pref: VoiceCaptionPref, persist?: PrefStorage): void {
  if (persist) writeVoiceCaptionPref(persist, pref);
  initDone = true;
  if ((current ?? "desktop") === pref) {
    current = pref;
    return;
  }
  current = pref;
  for (const listener of [...listeners]) {
    try {
      listener(pref);
    } catch {
      // Isolated: one bad subscriber must never desync the caption store.
    }
  }
}

export function subscribeVoiceCaption(listener: CaptionListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Read the stored preference into the live store. Returns the applied value —
 * "desktop" when absent/corrupted (the wave-#68 default).
 */
export function applyVoiceCaptionPref(storage: PrefStorage): VoiceCaptionPref {
  const stored = parseVoiceCaptionPref(storage.getItem(VOICE_CAPTION_STORAGE_KEY));
  const applied = stored ?? "desktop";
  setVoiceCaption(applied);
  return applied;
}

/** Test-only reset so node tests never leak store state between cases. */
export function resetVoiceCaptionForTests(): void {
  current = null;
  initDone = false;
  listeners.clear();
}
