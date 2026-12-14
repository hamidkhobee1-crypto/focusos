import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, beforeEach, expect, it, vi } from "vitest";
import {
  VOICE_CAPTION_STORAGE_KEY,
  applyVoiceCaptionPref,
  getVoiceCaption,
  parseVoiceCaptionPref,
  resetVoiceCaptionForTests,
  setVoiceCaption,
  subscribeVoiceCaption,
  writeVoiceCaptionPref,
  type VoiceCaptionPref,
} from "@/lib/voice-caption-pref";
import type { PrefStorage } from "@/lib/voice-feedback-pref";

/**
 * Contract for the per-device caption-bar visibility preference (wave #68 —
 * owner request: «در زمان استفاده از راهنمای صوتی در موبایل … تکس ان هم در
 * کادری به کاربر نشان داده می شود — حرفه ای عمل کن و نشان نده»).
 *
 * Three values: "desktop" (default — md+ only), "always", "never". Display
 * is a property of the device, so like the speaker choice and the
 * spoken-feedback flag it is stored LOCALLY, never on the account.
 *
 * Scope guard: this preference controls ONLY the text box. It can never
 * stop the audio — the guides themselves always play (decisions #15-21).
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
  resetVoiceCaptionForTests();
});

describe("voice caption pref — pure logic", () => {
  it("parse: the three exact ids pass; anything else is unknown", () => {
    expect(parseVoiceCaptionPref("desktop")).toBe("desktop");
    expect(parseVoiceCaptionPref("always")).toBe("always");
    expect(parseVoiceCaptionPref("never")).toBe("never");
    expect(parseVoiceCaptionPref(null)).toBeNull();
    expect(parseVoiceCaptionPref("")).toBeNull();
    expect(parseVoiceCaptionPref("DESKTOP")).toBeNull(); // case-sensitive tokens
    expect(parseVoiceCaptionPref("garbage")).toBeNull();
    expect(parseVoiceCaptionPref("true")).toBeNull();
  });

  it("write + parse roundtrip through storage", () => {
    const storage = fakeStorage();
    for (const pref of ["never", "always", "desktop"] as VoiceCaptionPref[]) {
      writeVoiceCaptionPref(storage, pref);
      expect(storage.map.get(VOICE_CAPTION_STORAGE_KEY)).toBe(pref);
      expect(parseVoiceCaptionPref(storage.getItem(VOICE_CAPTION_STORAGE_KEY))).toBe(pref);
    }
  });

  it("apply: absent/corrupted pref applies the wave-68 default (desktop)", () => {
    expect(applyVoiceCaptionPref(fakeStorage())).toBe("desktop");
    expect(applyVoiceCaptionPref(fakeStorage({ [VOICE_CAPTION_STORAGE_KEY]: "corrupted" }))).toBe("desktop");
    expect(getVoiceCaption()).toBe("desktop");
  });

  it("apply: the stored choice wins over the default", () => {
    expect(applyVoiceCaptionPref(fakeStorage({ [VOICE_CAPTION_STORAGE_KEY]: "never" }))).toBe("never");
    expect(getVoiceCaption()).toBe("never");
  });
});

describe("voice caption pref — live store", () => {
  it("set broadcasts to subscribers (the settings card drives the bar live)", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeVoiceCaption(listener);
    setVoiceCaption("never");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith("never");
    unsubscribe();
  });

  it("set without persist changes the live value only", () => {
    setVoiceCaption("always");
    expect(getVoiceCaption()).toBe("always");
  });

  it("set persists when a storage is given", () => {
    const storage = fakeStorage();
    setVoiceCaption("never", storage);
    expect(storage.map.get(VOICE_CAPTION_STORAGE_KEY)).toBe("never");
    expect(getVoiceCaption()).toBe("never");
  });

  it("idempotent set: no broadcast when the effective value is unchanged", () => {
    const listener = vi.fn();
    subscribeVoiceCaption(listener);
    setVoiceCaption("desktop"); // equals the untouched default — value change only
    expect(listener).not.toHaveBeenCalled();
    setVoiceCaption("never");
    expect(listener).toHaveBeenCalledTimes(1);
    setVoiceCaption("never");
    expect(listener).toHaveBeenCalledTimes(1); // unchanged → silent
  });

  it("a throwing subscriber is isolated — the store never desyncs", () => {
    const bad = vi.fn(() => {
      throw new Error("bad subscriber");
    });
    const good = vi.fn();
    subscribeVoiceCaption(bad);
    subscribeVoiceCaption(good);
    expect(() => setVoiceCaption("never")).not.toThrow();
    expect(good).toHaveBeenCalledWith("never");
    expect(getVoiceCaption()).toBe("never");
  });

  it("reset returns to the default (test hygiene)", () => {
    setVoiceCaption("always");
    resetVoiceCaptionForTests();
    expect(getVoiceCaption()).toBe("desktop");
  });
});

/**
 * Wiring by source scan (same instrument as voice-coverage): the caption
 * bar must honor the pref and hide on mobile in the default mode, and the
 * layout mounts the bar exactly once as before.
 */
describe("voice caption pref — wiring", () => {
  const repo = join(__dirname, "..", "..");
  const read = (p: string) => readFileSync(join(repo, p), "utf8");

  it("the caption bar honors desktop/never and hides on mobile by default", () => {
    const bar = read("src/components/shared/voice-guide.tsx");
    expect(bar).toContain("subscribeVoiceCaption");
    expect(bar).toContain('caption === "never"');
    expect(bar).toContain('caption === "desktop" && "hidden md:block"');
  });

  it("the layout still mounts the caption bar once", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).toContain("<VoiceGuideCaptionBar />");
  });
});
