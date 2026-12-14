import { beforeEach, describe, expect, it } from "vitest";
import {
  VOICE_SPEAKER_STORAGE_KEY,
  applyVoiceSpeakerPref,
  getVoiceSpeaker,
  parseVoiceSpeakerPref,
  resetVoiceSpeakerForTests,
  setVoiceSpeaker,
  subscribeVoiceSpeaker,
  writeVoiceSpeakerPref,
  type VoiceSpeakerId,
} from "@/lib/voice-speaker-pref";

/**
 * Wave #66 — the per-device speaker choice («انتخاب گویندهٔ حرفه‌ای»).
 * Same contract family as voice-feedback-pref (decision #23): device-local
 * via an injected Storage-like, corrupted/absent values fall back to the
 * ORIGINAL Dilara pack, and the live store broadcasts changes so every
 * mounted guide player + the runtime announcer stay in sync.
 */

class MemStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe("parseVoiceSpeakerPref", () => {
  it("passes both known ids through", () => {
    expect(parseVoiceSpeakerPref("dilara")).toBe("dilara");
    expect(parseVoiceSpeakerPref("farid")).toBe("farid");
  });

  it("returns null for absent or corrupted values (never guesses)", () => {
    expect(parseVoiceSpeakerPref(null)).toBeNull();
    expect(parseVoiceSpeakerPref("")).toBeNull();
    expect(parseVoiceSpeakerPref("male")).toBeNull();
    expect(parseVoiceSpeakerPref("Dilara")).toBeNull();
  });
});

describe("write/apply round-trip", () => {
  it("writes the id and applies it back", () => {
    const storage = new MemStorage();
    writeVoiceSpeakerPref(storage, "farid");
    expect(storage.getItem(VOICE_SPEAKER_STORAGE_KEY)).toBe("farid");
    expect(applyVoiceSpeakerPref(storage)).toBe("farid");
  });

  it("applies the default dilara when nothing is stored", () => {
    expect(applyVoiceSpeakerPref(new MemStorage())).toBe("dilara");
  });

  it("applies the default dilara when the stored value is corrupted", () => {
    const storage = new MemStorage();
    storage.setItem(VOICE_SPEAKER_STORAGE_KEY, "some-other-voice");
    expect(applyVoiceSpeakerPref(storage)).toBe("dilara");
  });
});

describe("live store", () => {
  beforeEach(() => {
    resetVoiceSpeakerForTests();
  });

  it("defaults to dilara before any explicit choice", () => {
    expect(getVoiceSpeaker()).toBe("dilara");
  });

  it("setVoiceSpeaker updates the store and persists when storage is given", () => {
    const storage = new MemStorage();
    const seen: VoiceSpeakerId[] = [];
    subscribeVoiceSpeaker((s) => seen.push(s));
    setVoiceSpeaker("farid", storage);
    expect(getVoiceSpeaker()).toBe("farid");
    expect(storage.getItem(VOICE_SPEAKER_STORAGE_KEY)).toBe("farid");
    expect(seen).toEqual(["farid"]);
  });

  it("does not broadcast an unchanged value (no spurious renders)", () => {
    const seen: VoiceSpeakerId[] = [];
    subscribeVoiceSpeaker((s) => seen.push(s));
    setVoiceSpeaker("dilara");
    expect(seen).toEqual([]);
  });

  it("subscribe returns an unsubscribe; throwing listeners are isolated", () => {
    const seen: VoiceSpeakerId[] = [];
    const throwing = (): void => {
      throw new Error("bad subscriber must not desync the store");
    };
    subscribeVoiceSpeaker(throwing);
    const off = subscribeVoiceSpeaker((s) => seen.push(s));
    setVoiceSpeaker("farid");
    expect(getVoiceSpeaker()).toBe("farid");
    expect(seen).toEqual(["farid"]);
    off();
    resetVoiceSpeakerForTests();
    setVoiceSpeaker("dilara");
    expect(seen).toEqual(["farid"]);
  });
});
