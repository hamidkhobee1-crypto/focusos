/**
 * Browser speech-synthesis speaker for DYNAMIC Persian feedback (decision
 * #22): validation/API toasts cannot ship as pre-generated MP3 clips
 * because their text is dynamic (server messages, per-form validation
 * sentences), so they are spoken at runtime with the platform TTS engine.
 *
 * The pre-generated neural MP3 guides (scripts/generate_voice_guides.py,
 * fa-IR-DilaraNeural) remain the system for guides; this module only serves
 * spoken feedback where the text is not known at build time.
 *
 * Graceful degradation is explicit and honest: on platforms without
 * speechSynthesis (or without a Persian voice) the toast simply stays
 * visual — nothing is spoken, nothing breaks. Pure parts are exported for
 * node-env tests.
 */

import type { AnnouncerSpeaker } from "./voice-announce";
import { getVoiceSpeaker } from "./voice-speaker-pref";
import { getVoiceSpeedNumber } from "./voice-speed-pref";

export interface SpeechVoiceInfo {
  name: string;
  lang: string;
  default?: boolean;
}

/**
 * Pick the best available voice for Persian speech (pure, node-testable):
 * an explicit fa-IR voice first, then any fa-* voice, then a voice whose
 * NAME advertises Persian (Edge neural voices are matched this way), then
 * the engine default — the utterance still carries lang="fa-IR" so the
 * engine may resolve it at speak time.
 *
 * Wave #66 — the speaker preference steers the name match BEFORE the
 * generic order: choosing «فرید» prefers a Farid-named neural voice and
 * «دلارا» (the default) a Dilara-named one. When the platform has no such
 * voice the original order still guarantees a Persian voice — the choice
 * degrades honestly to the device's best Persian voice, never to silence.
 */
export function pickPersianVoice(
  voices: SpeechVoiceInfo[],
  speaker: "dilara" | "farid" = "dilara",
): SpeechVoiceInfo | null {
  if (voices.length === 0) return null;
  const wanted = speaker === "farid" ? /farid/i : /dilara/i;
  const preferred = voices.find((v) => wanted.test(v.name));
  if (preferred) return preferred;
  const fa = voices.filter((v) => v.lang.toLowerCase().startsWith("fa"));
  const faIR = fa.find((v) => v.lang.toLowerCase().startsWith("fa-ir")) ?? fa[0];
  if (faIR) return faIR;
  const byName = voices.find((v) => /dilara|farid|persian|فارسی/i.test(v.name));
  if (byName) return byName;
  return voices.find((v) => v.default) ?? voices[0];
}

/** null = this platform cannot speak; the announcer will no-op silently. */
export function createSpeechSpeaker(): AnnouncerSpeaker | null {
  if (typeof window === "undefined") return null;
  const synth = window.speechSynthesis;
  if (!synth) return null;
  return {
    speak(text: string): void {
      try {
        // Wave #66: the speaker preference is read at SPEAK time (not once at
        // creation) so changing it in Settings applies to the next message
        // without a reload.
        const voice = pickPersianVoice(synth.getVoices(), getVoiceSpeaker());
        const utterance = new SpeechSynthesisUtterance(text);
        const voiceLang = voice?.lang ?? "";
        utterance.lang =
          voice && voiceLang.toLowerCase().startsWith("fa") ? voiceLang : "fa-IR";
        if (voice) utterance.voice = voice as SpeechSynthesisVoice;
        // Decision #62: the pre-generated guides were re-mastered at a
        // gently fluent pace; runtime feedback follows at 0.95 — calmer and
        // easier to follow than the browser default of 1.0.
        // Wave #70: the device-local speed ratio (سرعت پخش) rides on top of
        // that calm baseline — the SAME knob steers guides and announcements.
        utterance.rate = 0.95 * getVoiceSpeedNumber();
        synth.speak(utterance);
      } catch {
        // Speech is an enhancement — never break the toast flow over it.
      }
    },
    cancel(): void {
      try {
        synth.cancel();
      } catch {
        // Nothing speaking (or the engine is gone) — nothing to do.
      }
    },
  };
}
