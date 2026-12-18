import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, beforeEach, expect, it } from "vitest";
import {
  DEFAULT_VOICE_SPEED,
  VOICE_SPEED_STORAGE_KEY,
  applyVoiceSpeedPref,
  getVoiceSpeed,
  getVoiceSpeedNumber,
  parseVoiceSpeedPref,
  resetVoiceSpeedForTests,
  setVoiceSpeed,
  subscribeVoiceSpeed,
  voiceSpeedNumber,
  writeVoiceSpeedPref,
  type VoiceSpeedId,
} from "@/lib/voice-speed-pref";
import type { PrefStorage } from "@/lib/voice-feedback-pref";

/**
 * Contract for the per-device playback-speed preference (wave #70 — the
 * honest answer to «گویش‌های دیگر»).
 *
 * The studio TTS provider offers exactly TWO real Persian voices (Dilara and
 * Farid, both standard Persian); regional dialect voices do not exist in any
 * accessible neural provider and other-language voices reading Persian text
 * are wrong-language audio, NOT an accent — FocusOS never fabricates one.
 * The closest REAL voice customization is therefore the playback speed:
 * four discrete rates ("0.75" | "1" | "1.25" | "1.5"), default "1" (the
 * decision-#62 studio pace), stored LOCALLY like the speaker choice and the
 * caption visibility.
 */

function fakeStorage(initial: Record<string, string> = {}): PrefStorage & { map: Map<string, string> } {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

beforeEach(() => {
  resetVoiceSpeedForTests();
});

describe("voice speed pref — pure logic", () => {
  it("parse: the four exact ids pass; anything else is unknown", () => {
    expect(parseVoiceSpeedPref("0.75")).toBe("0.75");
    expect(parseVoiceSpeedPref("1")).toBe("1");
    expect(parseVoiceSpeedPref("1.25")).toBe("1.25");
    expect(parseVoiceSpeedPref("1.5")).toBe("1.5");
    expect(parseVoiceSpeedPref(null)).toBeNull();
    expect(parseVoiceSpeedPref("")).toBeNull();
    expect(parseVoiceSpeedPref("0.9")).toBeNull(); // not one of the four
    expect(parseVoiceSpeedPref("2")).toBeNull(); // beyond the offered set
    expect(parseVoiceSpeedPref("0.75 ")).toBeNull(); // no trimming — strict tokens
    expect(parseVoiceSpeedPref("۱")).toBeNull(); // Persian digits are not the stored token
    expect(parseVoiceSpeedPref("1.0")).toBeNull(); // canonical strings only
  });

  it("voiceSpeedNumber maps ids to the numeric rates", () => {
    expect(voiceSpeedNumber("0.75")).toBeCloseTo(0.75);
    expect(voiceSpeedNumber("1")).toBeCloseTo(1);
    expect(voiceSpeedNumber("1.25")).toBeCloseTo(1.25);
    expect(voiceSpeedNumber("1.5")).toBeCloseTo(1.5);
  });

  it("write + parse roundtrip for every speed", () => {
    const storage = fakeStorage();
    const speeds: VoiceSpeedId[] = ["0.75", "1", "1.25", "1.5"];
    for (const speed of speeds) {
      writeVoiceSpeedPref(storage, speed);
      expect(storage.getItem(VOICE_SPEED_STORAGE_KEY)).toBe(speed);
      expect(parseVoiceSpeedPref(storage.getItem(VOICE_SPEED_STORAGE_KEY))).toBe(speed);
    }
  });

  it("store: defaults to the studio pace (1) before any explicit choice", () => {
    expect(getVoiceSpeed()).toBe("1");
    expect(DEFAULT_VOICE_SPEED).toBe("1");
    expect(getVoiceSpeedNumber()).toBeCloseTo(1);
  });

  it("store: set changes the live value; idempotent sets do not rebroadcast", () => {
    const seen: VoiceSpeedId[] = [];
    const unsubscribe = subscribeVoiceSpeed((s) => seen.push(s));
    setVoiceSpeed("1.25");
    expect(getVoiceSpeed()).toBe("1.25");
    expect(seen).toEqual(["1.25"]);
    setVoiceSpeed("1.25"); // unchanged — no broadcast, no spurious re-render
    expect(seen).toEqual(["1.25"]);
    setVoiceSpeed("1"); // back to the default token still broadcasts — it IS a change of the stored choice
    expect(getVoiceSpeed()).toBe("1");
    expect(seen).toEqual(["1.25", "1"]);
    unsubscribe();
    setVoiceSpeed("1.5");
    expect(seen).toEqual(["1.25", "1"]); // unsubscribed — no leak
  });

  it("store: a throwing subscriber is isolated, others still get the event", () => {
    const seen: VoiceSpeedId[] = [];
    subscribeVoiceSpeed(() => {
      throw new Error("bad subscriber");
    });
    subscribeVoiceSpeed((s) => seen.push(s));
    setVoiceSpeed("0.75");
    expect(getVoiceSpeed()).toBe("0.75");
    expect(seen).toEqual(["0.75"]);
  });

  it("apply: absent value → default applied; corrupted value → default; explicit value wins", () => {
    const absent = fakeStorage();
    expect(applyVoiceSpeedPref(absent)).toBe("1");
    expect(getVoiceSpeed()).toBe("1");

    const corrupted = fakeStorage({ [VOICE_SPEED_STORAGE_KEY]: "garbage" });
    expect(applyVoiceSpeedPref(corrupted)).toBe("1");
    expect(getVoiceSpeed()).toBe("1");

    const explicit = fakeStorage({ [VOICE_SPEED_STORAGE_KEY]: "1.5" });
    expect(applyVoiceSpeedPref(explicit)).toBe("1.5");
    expect(getVoiceSpeed()).toBe("1.5");
    expect(getVoiceSpeedNumber()).toBeCloseTo(1.5);
  });

  it("set with storage persists (device-local contract)", () => {
    const storage = fakeStorage();
    setVoiceSpeed("0.75", storage);
    expect(storage.getItem(VOICE_SPEED_STORAGE_KEY)).toBe("0.75");
    expect(getVoiceSpeed()).toBe("0.75");
  });
});

/* ------------------- source pins — the wiring cannot drift ------------------- */

const repoRoot = process.cwd();

function readSource(rel: string): string {
  return readFileSync(join(repoRoot, rel), "utf8");
}

describe("voice speed pref — source pins (wave #70 wiring)", () => {
  it("the guide player applies the speed at every play and live on change", () => {
    const src = readSource("src/components/shared/voice-guide.tsx");
    expect(src).toContain('subscribeVoiceSpeed');
    expect(src).toContain('getVoiceSpeedNumber');
    expect(src).toContain("audio.playbackRate = getVoiceSpeedNumber();");
    // The effect keeps a playing guide live-tuned (no restart needed).
    expect(src).toMatch(/useEffect\(\(\) => \{[\s\S]*?playbackRate[\s\S]*?\}, \[speed\]\)/);
  });

  it("the runtime announcer rides the same ratio on its calm baseline", () => {
    const src = readSource("src/lib/speech-synthesis.ts");
    expect(src).toContain("utterance.rate = 0.95 * getVoiceSpeedNumber();");
  });

  it("the settings card exists with all four speeds and persists per device", () => {
    const src = readSource("src/app/(dashboard)/settings/sections/settings-main.tsx");
    expect(src).toContain("سرعت پخش راهنمای صوتی");
    expect(src).toContain('id="settings-voice-speed"');
    expect(src).toContain('value="0.75"');
    expect(src).toContain('value="1.5"');
    expect(src).toContain("setVoiceSpeed(id, window.localStorage)");
    expect(src).toContain("applyVoiceSpeedPref(window.localStorage)");
    // The sample preview honors the speed too — the user judges at real pace.
    expect(src).toMatch(/audio\.playbackRate = getVoiceSpeedNumber\(\);/);
  });

  it("the honest «گویش‌های دیگر» boundary is stated in the UI — never fabricated", () => {
    const src = readSource("src/app/(dashboard)/settings/sections/settings-main.tsx");
    expect(src).toContain("پاسخ صادقانه دربارهٔ «گویش‌های دیگر»");
    expect(src).toContain("دقیقاً دو صدای واقعی فارسی دارد");
    expect(src).toContain("اجازه نمی‌دهد گویش جعلی بسازیم");
  });
});
