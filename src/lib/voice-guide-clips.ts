/**
 * Source of truth for the Persian voice-guide clips shipped as static assets
 * (public/audio/guides/<clip>.mp3). Kept in sync with
 * scripts/generate_voice_guides.py — the regression test
 * tests/unit/voice-guides.test.ts pins this list to the files actually on
 * disk, so a missing MP3 can never ship behind a play button.
 *
 * Pure data module: no UI imports, safe to use from server components,
 * client components and node-env tests.
 */
export const VOICE_GUIDE_CLIPS = [
  "dashboard",
  "ideas",
  "ideas-form",
  "scoring",
  "projects",
  "projects-form",
  "objectives",
  "objectives-form",
  "project-detail",
  "project-detail-form",
  "post-launch",
  "tasks",
  "tasks-form",
  "planner",
  "planner-form",
  "focus",
  "pauses",
  "adaptive",
  "agent",
  "reports",
  "weekly-review",
  "experiments",
  "experiments-form",
  "decisions",
  "decisions-form",
  "evidence",
  "evidence-form",
  "finance",
  "finance-form",
  "opportunities",
  "opportunities-form",
  // P1-W3 wave 0.32.0 — the customers desk (third tab of /finance) with the
  // structured post-sale feedback loop. Clip generated with the same
  // edge-tts pipeline (both speaker packs) and pinned by the guides test.
  "customers",
  "profile",
  "risks",
  "risks-form",
  "search",
  "assistant",
  "settings",
  "ai-status",
  "help",
  "login",
  "register",
  // Wave 0.28.0 — password recovery surfaces (pages /forgot + /reset and
  // the Settings recovery-codes card). Each id must exist in BOTH speaker
  // packs on disk (tests/unit/voice-guides.test.ts) and carry a transcript
  // generated from the generator's GUIDES dict.
  "forgot",
  "reset",
  "recovery-codes",
] as const;

export type VoiceGuideClip = (typeof VOICE_GUIDE_CLIPS)[number];

/**
 * Wave #66 — the professional speaker choice («انتخاب گویندهٔ حرفه‌ای»).
 * Every clip exists in TWO pre-generated packs rendered with the same
 * segmented + EBU R128 loudness pipeline:
 *   dilara → public/audio/guides/<clip>.mp3       (fa-IR-DilaraNeural, female)
 *   farid  → public/audio/guides-farid/<clip>.mp3 (fa-IR-FaridNeural, male)
 * The settings card previews each speaker from the short sample clips before
 * the user commits. tests/unit/voice-guides.test.ts pins BOTH packs on disk
 * so a missing file can never ship behind a play button.
 */
export interface VoiceSpeakerOption {
  id: "dilara" | "farid";
  /** Persian display label for the settings card. */
  label: string;
  description: string;
  /** Microsoft neural voice the pack was rendered with (honest provenance). */
  neural: string;
  packDir: string;
}

export const VOICE_SPEAKERS: readonly VoiceSpeakerOption[] = [
  {
    id: "dilara",
    label: "دلارا (صدای زن)",
    description: "صدای اصلی راهنماهای فوکوس‌او‌اس — گرم و شمرده.",
    neural: "fa-IR-DilaraNeural",
    packDir: "guides",
  },
  {
    id: "farid",
    label: "فرید (صدای مرد)",
    description: "گویندهٔ مردانهٔ حرفه‌ای — همان متن‌ها با لحن آرام‌تر و بم‌تر.",
    neural: "fa-IR-FaridNeural",
    packDir: "guides-farid",
  },
] as const;

export function guideSrc(clip: VoiceGuideClip, speaker: "dilara" | "farid"): string {
  const dir = speaker === "farid" ? "guides-farid" : "guides";
  return `/audio/${dir}/${clip}.mp3`;
}

/** Short preview clip per speaker (public/audio/voice-samples/<id>.mp3). */
export function voiceSampleSrc(speaker: "dilara" | "farid"): string {
  return `/audio/voice-samples/${speaker}.mp3`;
}
