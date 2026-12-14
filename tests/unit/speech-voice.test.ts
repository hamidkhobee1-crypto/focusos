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

/**
 * Wave #66 — the speaker preference («انتخاب گویندهٔ حرفه‌ای»): choosing
 * «فرید» steers the name match toward a Farid-named neural voice BEFORE the
 * generic order, while the default (dilara) keeps the original behavior.
 * Degrades honestly: without the requested voice the original order still
 * guarantees a Persian voice — never silence.
 */
describe("pickPersianVoice speaker preference (wave #66)", () => {
  it("prefers a Farid-named voice when the user chose the male speaker", () => {
    const picked = pickPersianVoice(
      [v("Google فارسی", "fa-IR"), v("Microsoft Farid Online (Natural)", "en-US")],
      "farid",
    );
    expect(picked?.name).toContain("Farid");
  });

  it("prefers a Dilara-named voice for the default female speaker", () => {
    const picked = pickPersianVoice(
      [v("Google فارسی", "fa-IR"), v("Microsoft Dilara Online (Natural)", "en-US")],
      "dilara",
    );
    expect(picked?.name).toContain("Dilara");
  });

  it("falls back to the fa-IR voice when the chosen speaker is unavailable", () => {
    const picked = pickPersianVoice([v("Google فارسی", "fa-IR")], "farid");
    expect(picked?.lang).toBe("fa-IR");
  });

  it("falls back to the generic Persian-name match for an unknown speaker request", () => {
    const picked = pickPersianVoice(
      [v("Microsoft Persian", "en-US"), v("Other", "de-DE")],
      "farid",
    );
    expect(picked?.name).toBe("Microsoft Persian");
  });
});
