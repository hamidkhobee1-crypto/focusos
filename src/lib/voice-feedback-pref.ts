/**
 * Per-device preference for spoken feedback (decision #23): audio output
 * capability is inherent to the DEVICE (a phone may carry a Persian TTS
 * voice, a desktop may not; headphones vs speaker), so unlike account
 * settings (theme, capacity — synced across devices via the server) this
 * preference is stored locally via localStorage.
 *
 * Scope guard: the pre-generated MP3 guides are the CORE voice contract
 * (decisions #15-#21) and are NOT affected by this flag — it only gates
 * the runtime spoken announcements of dynamic feedback (decision #22).
 *
 * Pure and node-testable: a Storage-like interface is injected instead of
 * touching window; the DOM callers wire window.localStorage.
 *
 * Stored value: "on" | "off". Anything else (corrupted or absent) means
 * "unknown" — the default (ON, per the voice contract) applies.
 */

export const VOICE_FEEDBACK_STORAGE_KEY = "focusos.voiceFeedback";

export interface PrefStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** "on" -> true, "off" -> false, anything else -> null (unknown). */
export function parseVoiceFeedbackPref(value: string | null): boolean | null {
  if (value === "on") return true;
  if (value === "off") return false;
  return null;
}

export function writeVoiceFeedbackPref(
  storage: PrefStorage,
  enabled: boolean,
): void {
  storage.setItem(VOICE_FEEDBACK_STORAGE_KEY, enabled ? "on" : "off");
}

/**
 * Read the stored preference and apply it through the setter. Returns the
 * applied value — true when the pref is absent/corrupted (default ON) or
 * explicitly "on", false only for an explicit "off".
 */
export function applyVoiceFeedbackPref(
  storage: PrefStorage,
  setEnabled: (enabled: boolean) => void,
): boolean {
  const stored = parseVoiceFeedbackPref(
    storage.getItem(VOICE_FEEDBACK_STORAGE_KEY),
  );
  const applied = stored ?? true;
  setEnabled(applied);
  return applied;
}
