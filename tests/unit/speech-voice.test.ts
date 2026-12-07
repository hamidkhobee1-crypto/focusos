import { describe, expect, it } from "vitest";
import { pickPersianVoice, type SpeechVoiceInfo } from "@/lib/speech-synthesis";

/**
 * Voice-selection contract for runtime spoken feedback (decision #22).
 * Dynamic toast text is spoken with the platform TTS engine; which voice
 * gets picked decides whether a user hears Persian or gibberish. Pure
 * function — pinned in node env:
 *
 *  1. an explicit fa-IR voice wins, then any fa-* voice
 *  2. a voice whose NAME advertises Persian (Edge neural voices, e.g.
 *     "fa-IR-DilaraNeural" or "Microsoft Dilara") is found even when its
 *     lang tag is odd
 *  3. otherwise the engine default — the utterance still carries
 *     lang="fa-IR" so the engine may resolve it at speak time
 *  4. empty voice list -> null (caller falls back to lang-only utterance)
 */

const v = (name: string, lang: string, def = false): SpeechVoiceInfo => ({
  name,
  lang,
  default: def,
});

describe("pickPersianVoice", () => {
  it("prefers an explicit fa-IR voice", () => {
    const picked = pickPersianVoice([
      v("Microsoft English", "en-US", true),
      v("Google فارسی", "fa-IR"),
      v("Arabic", "ar-SA"),
    ]);
    expect(picked?.lang).toBe("fa-IR");
  });

  it("falls back to any fa-* voice", () => {
    const picked = pickPersianVoice([
      v("English", "en-US", true),
      v("Dari", "fa-AF"),
    ]);
    expect(picked?.lang).toBe("fa-AF");
  });

  it("matches a Persian voice by NAME when lang tags are odd", () => {
    const picked = pickPersianVoice([
      v("English", "en-US", true),
      v("Microsoft Dilara Online (Natural)", "en-US"),
    ]);
    expect(picked?.name).toContain("Dilara");
  });

  it("falls back to the engine default when nothing Persian exists", () => {
    const picked = pickPersianVoice([
      v("Other", "de-DE"),
      v("Default", "en-US", true),
    ]);
    expect(picked?.name).toBe("Default");
  });

  it("uses the first voice when the list has neither Persian nor default", () => {
    const picked = pickPersianVoice([v("A", "fr-FR"), v("B", "de-DE")]);
    expect(picked?.name).toBe("A");
  });

  it("returns null for an empty voice list", () => {
    expect(pickPersianVoice([])).toBeNull();
  });
});
