import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  VOICE_FEEDBACK_STORAGE_KEY,
  applyVoiceFeedbackPref,
  parseVoiceFeedbackPref,
  writeVoiceFeedbackPref,
  type PrefStorage,
} from "@/lib/voice-feedback-pref";

/**
 * Contract for the per-device spoken-feedback preference (decision #23).
 * Audio output capability is inherent to the device, so the preference is
 * stored locally, not on the server account. Two layers are pinned:
 *
 *  1. the pure pref logic (parse / write / apply) in node env
 *  2. the wiring by source scan (#15/#18 style): the settings toggle must
 *     exist with its aria label and honest scope text, the layout must
 *     mount the pref sync on every route (guest pages included), and the
 *     toggle must announce BEFORE the flag flips so turning it off speaks
 *     one final confirmation.
 *
 * Scope guard: this preference must never claim to gate the MP3 guides —
 * they are the core voice contract and stay always available.
 */

function fakeStorage(initial: Record<string, string> = {}): PrefStorage & { map: Map<string, string> } {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

describe("voice feedback pref — pure logic (decision #23)", () => {
  it("parse: on/off are explicit, anything else is unknown", () => {
    expect(parseVoiceFeedbackPref("on")).toBe(true);
    expect(parseVoiceFeedbackPref("off")).toBe(false);
    expect(parseVoiceFeedbackPref(null)).toBeNull();
    expect(parseVoiceFeedbackPref("")).toBeNull();
    expect(parseVoiceFeedbackPref("OFF")).toBeNull(); // case-sensitive tokens
    expect(parseVoiceFeedbackPref("garbage")).toBeNull();
    expect(parseVoiceFeedbackPref("true")).toBeNull();
  });

  it("write + parse roundtrip through storage", () => {
    const storage = fakeStorage();
    writeVoiceFeedbackPref(storage, false);
    expect(storage.map.get(VOICE_FEEDBACK_STORAGE_KEY)).toBe("off");
    expect(parseVoiceFeedbackPref(storage.getItem(VOICE_FEEDBACK_STORAGE_KEY))).toBe(false);
    writeVoiceFeedbackPref(storage, true);
    expect(parseVoiceFeedbackPref(storage.getItem(VOICE_FEEDBACK_STORAGE_KEY))).toBe(true);
  });

  it("apply: absent/corrupted pref applies the default ON (voice contract)", () => {
    const setter = vi.fn();
    expect(applyVoiceFeedbackPref(fakeStorage(), setter)).toBe(true);
    expect(setter).toHaveBeenCalledWith(true);

    const setter2 = vi.fn();
    expect(applyVoiceFeedbackPref(fakeStorage({ [VOICE_FEEDBACK_STORAGE_KEY]: "corrupted" }), setter2)).toBe(true);
    expect(setter2).toHaveBeenCalledWith(true);
  });

  it("apply: an explicit off is honored — the user's device wins", () => {
    const setter = vi.fn();
    const applied = applyVoiceFeedbackPref(
      fakeStorage({ [VOICE_FEEDBACK_STORAGE_KEY]: "off" }),
      setter,
    );
    expect(applied).toBe(false);
    expect(setter).toHaveBeenCalledWith(false);
  });
});

describe("voice feedback pref — wiring pins (decision #23)", () => {
  const settingsPath = "src/app/(dashboard)/settings/sections/settings-main.tsx";
  const settingsSource = readFileSync(join(process.cwd(), settingsPath), "utf-8");

  it("the settings toggle exists with its aria label and honest scope text", () => {
    expect(settingsSource).toContain('aria-label="پاسخ صوتی پیام‌ها"');
    expect(settingsSource).toContain("onCheckedChange={changeVoiceFeedback}");
    // scope honesty: the toggle must never claim to silence the page guides
    expect(settingsSource).toContain("همیشه فعال‌اند");
  });

  it("the toggle applies the stored pref and persists changes", () => {
    expect(settingsSource).toContain("applyVoiceFeedbackPref(window.localStorage");
    expect(settingsSource).toContain("writeVoiceFeedbackPref(window.localStorage");
    expect(settingsSource).toContain("setVoiceFeedbackEnabled(enabled)");
  });

  it("toast is announced BEFORE the flag flips (final goodbye when turning off)", () => {
    const handler = settingsSource.slice(
      settingsSource.indexOf("const changeVoiceFeedback"),
      settingsSource.indexOf("const saveTimezone"),
    );
    const toastAt = handler.indexOf("toast.success(");
    const flagAt = handler.indexOf("setVoiceFeedbackEnabled(enabled)");
    expect(toastAt).toBeGreaterThan(-1);
    expect(flagAt).toBeGreaterThan(toastAt);
  });

  it("the layout mounts the pref sync so guest pages honor the device pref", () => {
    const layout = readFileSync(join(process.cwd(), "src/app/layout.tsx"), "utf-8");
    expect(layout).toContain("VoiceFeedbackPrefSync");
  });

  it("the pref sync component really applies the pref through the flag", () => {
    const syncPath = "src/components/shared/voice-feedback-pref-sync.tsx";
    const full = join(process.cwd(), syncPath);
    expect(statSync(full).isFile(), `${syncPath} must exist`).toBe(true);
    const source = readFileSync(full, "utf-8");
    expect(source).toContain("applyVoiceFeedbackPref");
    expect(source).toContain("setVoiceFeedbackEnabled");
    expect(source).toContain('"use client"');
  });
});
