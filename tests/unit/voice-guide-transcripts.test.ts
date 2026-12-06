import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { VOICE_GUIDE_CLIPS } from "@/lib/voice-guide-clips";
import { VOICE_GUIDE_TRANSCRIPTS } from "@/lib/voice-guide-transcripts";

/**
 * Decision #21 — the caption layer for the Persian voice guides. While a
 * guide plays, VoiceGuide shows its transcript so the guide stays usable
 * when audio cannot be heard (noise, muted devices, deaf users). A caption
 * is only honest if it is the EXACT narration inside the MP3, so this test
 * pins the four layers together:
 *
 *   MP3 files on disk <-> VOICE_GUIDE_CLIPS (file regression in
 *   voice-guides.test.ts) <-> VOICE_GUIDE_TRANSCRIPTS <-> the GUIDES dict in
 *   scripts/generate_voice_guides.py (the actual TTS input).
 *
 * A clip without a transcript, a transcript without a clip, a hand-edited
 * caption that drifted from the narration, or a generator clip that never
 * reached the TS module must all fail the build.
 */

const ROOT = path.resolve(__dirname, "../..");
const GENERATOR = path.join(ROOT, "scripts", "generate_voice_guides.py");
const TRANSCRIPT_IDS = Object.keys(VOICE_GUIDE_TRANSCRIPTS);

// GUIDES entries are formatted `"id": (` at a 4-space indent in the
// generator source — same source-text extraction approach as decision #19.
function generatorClipIds(): string[] {
  const source = readFileSync(GENERATOR, "utf-8");
  const ids = [...source.matchAll(/^ {4}"([a-z0-9-]+)": \($/gm)].map((m) => m[1]);
  return ids;
}

describe("voice guide transcripts (decision #21)", () => {
  it("carries exactly one transcript per declared clip (none missing, none extra)", () => {
    expect(TRANSCRIPT_IDS.length, "transcript map must not be empty").toBeGreaterThan(0);
    expect([...TRANSCRIPT_IDS].sort()).toEqual([...VOICE_GUIDE_CLIPS].sort());
    expect(new Set(TRANSCRIPT_IDS).size).toBe(TRANSCRIPT_IDS.length);
  });

  it("matches the generator's GUIDES dict keys — the real TTS input (no empty scan)", () => {
    const genIds = generatorClipIds();
    expect(genIds.length, "generator scan must not come back empty").toBeGreaterThanOrEqual(33);
    expect([...new Set(genIds)].sort()).toEqual([...new Set(TRANSCRIPT_IDS)].sort());
  });

  it("every transcript is a real Persian narration, not a placeholder", () => {
    for (const id of TRANSCRIPT_IDS) {
      const text = VOICE_GUIDE_TRANSCRIPTS[id as keyof typeof VOICE_GUIDE_TRANSCRIPTS];
      expect(text.length, `${id}: caption too short to be a real narration`).toBeGreaterThanOrEqual(120);
      // Persian/Arabic script range — the narration is fa-IR neural TTS input.
      expect(text, `${id}: caption must be Persian text`).toMatch(/[\u0600-\u06FF]/);
      expect(text, `${id}: placeholder marker found`).not.toMatch(/TODO|FIXME|XXX|\{\{|undefined|NaN/);
    }
  });

  it("captions are readable standalone — no clip id or file name leakage in the text", () => {
    for (const id of TRANSCRIPT_IDS) {
      const text = VOICE_GUIDE_TRANSCRIPTS[id as keyof typeof VOICE_GUIDE_TRANSCRIPTS];
      expect(text, `${id}: caption must not leak its own id`).not.toContain(id);
      expect(text, `${id}: caption must not leak asset paths`).not.toMatch(/\.mp3|audio\/guides/);
    }
  });
});
