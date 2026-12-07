/**
 * Announcement layer for DYNAMIC app feedback (decision #22): the 190+
 * toast.error/success/info call sites are the app's ONLY action-feedback
 * channel and they were visual-only — the real gap in the "voice guide
 * everywhere, no exceptions" contract, because their text is dynamic
 * (server messages, per-form validation sentences) and cannot ship as
 * pre-generated MP3 clips. This module is the pure, node-testable state
 * machine; DOM plumbing lives in speech-synthesis.ts (speaker) and
 * guide-audio.ts (halting a playing guide).
 *
 * Rules (each pinned by tests):
 *   - disabled, unsupported platform or blank text -> silent no-op
 *   - text without any Persian (Arabic-script) characters is NOT spoken —
 *     a technical/English string would be gibberish in a fa-IR utterance;
 *     the toast stays visual, the same honest degradation as unsupported
 *     platforms
 *   - the same text repeated inside ANNOUNCE_DEDUPE_MS is spoken once —
 *     double-fired submit events must not machine-gun the same sentence
 *   - a new announcement CANCELS the current one (last feedback wins) and
 *     first halts a playing voice guide — one voice at a time, and action
 *     feedback is action-critical enough to interrupt a narration
 */

import { haltSharedGuide } from "./guide-audio";
import { createSpeechSpeaker } from "./speech-synthesis";

export interface AnnouncerSpeaker {
  speak(text: string): void;
  cancel(): void;
}

export interface VoiceAnnouncerOptions {
  /** null = platform cannot speak — the announcer no-ops silently. */
  speaker: AnnouncerSpeaker | null;
  /** Master flag (future settings toggle; default on per the voice contract). */
  isEnabled?: () => boolean;
  /** Called before speak() when an announcement actually starts. */
  beforeSpeak?: () => void;
  /** Injectable clock for the dedupe window (tests). */
  now?: () => number;
}

export const ANNOUNCE_DEDUPE_MS = 2000;

export interface VoiceAnnouncer {
  announce(text: string): void;
  /** Stop current speech and clear the dedupe memory (e.g. a guide started). */
  cancel(): void;
}

/** True iff the string contains any Arabic-script (Persian) letter. */
export function hasPersianScript(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

export function createVoiceAnnouncer(options: VoiceAnnouncerOptions): VoiceAnnouncer {
  const {
    speaker,
    isEnabled = () => true,
    beforeSpeak,
    now = () => Date.now(),
  } = options;

  let lastText: string | null = null;
  let lastAt = -Infinity;

  return {
    announce(text: string): void {
      if (!isEnabled()) return;
      if (!speaker) return;
      const trimmed = text.trim();
      if (!trimmed) return;
      if (!hasPersianScript(trimmed)) return;
      const at = now();
      if (trimmed === lastText && at - lastAt < ANNOUNCE_DEDUPE_MS) return;
      lastText = trimmed;
      lastAt = at;
      speaker.cancel();
      beforeSpeak?.();
      speaker.speak(trimmed);
    },

    cancel(): void {
      lastText = null;
      lastAt = -Infinity;
      speaker?.cancel();
    },
  };
}

// --- app-wide singleton -------------------------------------------------

const feedbackFlag = { value: true };

/** Master switch for spoken feedback (default ON — the voice contract). */
export function setVoiceFeedbackEnabled(enabled: boolean): void {
  feedbackFlag.value = enabled;
}

export function isVoiceFeedbackEnabled(): boolean {
  return feedbackFlag.value;
}

/**
 * Singleton wired for the browser: platform speaker (null on the server /
 * unsupported browsers), the master flag, and the guide halt so spoken
 * feedback and MP3 guides never talk over each other. Import-time safe for
 * SSR: createSpeechSpeaker() and haltSharedGuide() guard the DOM access.
 */
export const voiceAnnouncer = createVoiceAnnouncer({
  speaker: createSpeechSpeaker(),
  isEnabled: () => feedbackFlag.value,
  beforeSpeak: haltSharedGuide,
});
