import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { VOICE_GUIDE_CLIPS } from "@/lib/voice-guide-clips";

/**
 * Regression guard for the Persian voice guides: the play buttons shown in
 * the UI point at /audio/guides/<clip>.mp3 static assets. If the component
 * list and the shipped files ever drift, users get a play button that 404s
 * (or an orphan MP3 nobody can play). This test pins the two together and
 * verifies every file is a real, non-trivial MP3 payload — a placeholder or
 * truncated clip must fail the build, per the no-mocks rule.
 */

const GUIDES_DIR = path.resolve(__dirname, "../../public/audio/guides");

function mp3HeaderOk(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  // Raw MPEG audio frame sync (0xFF 0b111xxxxx) — matches edge-tts output.
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return true;
  // ID3v2-tagged MP3 would also be acceptable.
  return buf.subarray(0, 3).toString("latin1") === "ID3";
}

describe("shipped Persian voice guides", () => {
  const shipped = readdirSync(GUIDES_DIR).filter((f) => f.endsWith(".mp3")).sort();
  const declared = [...VOICE_GUIDE_CLIPS].map((c) => `${c}.mp3`).sort();

  it("declares exactly the clips that exist on disk (no 404 buttons, no orphan files)", () => {
    expect(declared.length, "component clip list must not be empty").toBeGreaterThan(0);
    expect(shipped).toEqual(declared);
  });

  it("every clip is a real, non-trivial MP3 payload (not a placeholder)", () => {
    for (const file of shipped) {
      const full = path.join(GUIDES_DIR, file);
      expect(statSync(full).isFile(), file).toBe(true);
      const buf = readFileSync(full);
      // Full narrations are ~50-70s (>=300KB); short intro clips were >=80KB.
      // 15KB is a generous floor well below any real clip.
      expect(buf.length, `${file} too small to be a real narration`).toBeGreaterThan(15_000);
      expect(mp3HeaderOk(buf), `${file} lacks MP3 frame sync/ID3 magic`).toBe(true);
    }
  });
});
