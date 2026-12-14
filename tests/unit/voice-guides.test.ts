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
 *
 * Wave #66 — the professional speaker choice ships TWO full packs with the
 * SAME clip list (Dilara in guides/, Farid in guides-farid/) plus a short
 * sample clip per speaker (voice-samples/dilara.mp3, voice-samples/farid.mp3)
 * for the Settings preview. A missing Farid clip would make the speaker
 * switch break mid-clip, so BOTH packs are pinned identically and loudly.
 */

const PUBLIC_AUDIO = path.resolve(__dirname, "../../public/audio");
const SPEAKER_DIRS = [
  path.join(PUBLIC_AUDIO, "guides"),
  path.join(PUBLIC_AUDIO, "guides-farid"),
];

function mp3HeaderOk(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  // Raw MPEG audio frame sync (0xFF 0b111xxxxx) — matches edge-tts output.
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return true;
  // ID3v2-tagged MP3 would also be acceptable.
  return buf.subarray(0, 3).toString("latin1") === "ID3";
}

describe("shipped Persian voice guides (both speaker packs)", () => {
  const declared = [...VOICE_GUIDE_CLIPS].map((c) => `${c}.mp3`).sort();

  for (const dir of SPEAKER_DIRS) {
    const packName = path.basename(dir);
    describe(`pack: ${packName}`, () => {
      const shipped = readdirSync(dir).filter((f) => f.endsWith(".mp3")).sort();

      it("declares exactly the clips that exist on disk (no 404 buttons, no orphan files)", () => {
        expect(declared.length, "component clip list must not be empty").toBeGreaterThan(0);
        expect(shipped).toEqual(declared);
      });

      it("every clip is a real, non-trivial MP3 payload (not a placeholder)", () => {
        for (const file of shipped) {
          const full = path.join(dir, file);
          expect(statSync(full).isFile(), file).toBe(true);
          const buf = readFileSync(full);
          // Full narrations are ~50-70s (>=300KB); short intro clips were >=80KB.
          // 15KB is a generous floor well below any real clip.
          expect(buf.length, `${file} too small to be a real narration`).toBeGreaterThan(15_000);
          expect(mp3HeaderOk(buf), `${file} lacks MP3 frame sync/ID3 magic`).toBe(true);
        }
      });
    });
  }
});

/**
 * Wave #66 — the Settings speaker card previews each voice from a short
 * sample clip (public/audio/voice-samples/<speaker>.mp3). Exactly the two
 * shipped speakers, both real MP3 payloads — a broken preview must fail the
 * build, not the user's ears.
 */
describe("shipped speaker sample clips (wave #66)", () => {
  const samplesDir = path.join(PUBLIC_AUDIO, "voice-samples");
  const shipped = readdirSync(samplesDir).filter((f) => f.endsWith(".mp3")).sort();

  it("has exactly one sample per shipped speaker (dilara + farid)", () => {
    expect(shipped).toEqual(["dilara.mp3", "farid.mp3"]);
  });

  it("every sample is a real MP3 payload", () => {
    for (const file of shipped) {
      const buf = readFileSync(path.join(samplesDir, file));
      expect(buf.length, `${file} too small to be a real sample`).toBeGreaterThan(5_000);
      expect(mp3HeaderOk(buf), `${file} lacks MP3 frame sync/ID3 magic`).toBe(true);
    }
  });
});

/**
 * The in-app voice-guide index — the «فهرست کامل راهنماهای صوتی» table on the
 * help page — reads from a local literal list (VOICE_GUIDE_SECTIONS) whose
 * unknown ids are compile-guarded by `as const satisfies`, but whose
 * completeness is not: a clip added to the module would silently stay out of
 * the index and users would never find its guide (decision #18's class of
 * silent drift, index flavour). This pins the two together (decision #19):
 * the help page must list exactly the declared clips — none missing, none
 * duplicated. Unknown ids already fail typecheck; this test keeps that true
 * at runtime too, so both halves of the contract hold.
 */
const HELP_PAGE = path.resolve(__dirname, "../../src/app/(dashboard)/help/page.tsx");

describe("in-app voice-guide index stays in lockstep with the clip list (decision #19)", () => {
  const source = readFileSync(HELP_PAGE, "utf8");
  const listed = [...source.matchAll(/clip: "([a-z0-9-]+)"/g)].map((m) => m[1]);

  it("the help page still declares its voice-guide index (guards against refactor drift)", () => {
    expect(listed.length, "no clip entries found on the help page — did VOICE_GUIDE_SECTIONS move?").toBeGreaterThan(0);
  });

  it("lists exactly the declared clips — none missing, none duplicated", () => {
    expect(new Set(listed).size, "duplicate entries in the help voice-guide index").toBe(listed.length);
    expect([...listed].sort()).toEqual([...VOICE_GUIDE_CLIPS].sort());
  });
});
