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
  "project-detail",
  "project-detail-form",
  "post-launch",
  "tasks",
  "tasks-form",
  "planner",
  "planner-form",
  "focus",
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
  "profile",
  "risks",
  "risks-form",
  "assistant",
  "settings",
  "ai-status",
  "help",
  "login",
  "register",
] as const;

export type VoiceGuideClip = (typeof VOICE_GUIDE_CLIPS)[number];
