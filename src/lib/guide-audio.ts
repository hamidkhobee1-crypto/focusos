/**
 * App-wide handle for the ONE shared Audio element behind the VoiceGuide
 * player (guides are static MP3 assets, decisions #16/#20/#21).
 *
 * Extracted from the component so the announcement layer (voice-announce,
 * decision #22) can halt a playing guide without importing the React
 * component — no import cycle: the component imports this module, the
 * announcer imports this module, never the reverse.
 *
 * haltSharedGuide() is the system-level interrupt behind the "one voice at
 * a time" rule: it pauses the shared audio and releases playback ownership,
 * so every subscribed button resets and the global caption bar closes.
 */

import { voiceGuidePlayback } from "./voice-guide-playback";

let sharedAudio: HTMLAudioElement | null = null;

export function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!sharedAudio) {
    sharedAudio = new Audio();
    sharedAudio.preload = "none";
  }
  return sharedAudio;
}

export function haltSharedGuide(): void {
  const audio = getSharedAudio();
  if (audio) {
    audio.pause();
    audio.currentTime = 0;
  }
  voiceGuidePlayback.reset();
}
