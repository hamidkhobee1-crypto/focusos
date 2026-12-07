import { describe, expect, it, vi } from "vitest";
import {
  ANNOUNCE_DEDUPE_MS,
  createVoiceAnnouncer,
  hasPersianScript,
} from "@/lib/voice-announce";

/**
 * Contract for the announcement layer behind DYNAMIC app feedback (decision
 * #22). The 190+ toast.error/success/info call sites are the app's only
 * action-feedback channel; their text is dynamic (server messages,
 * per-form validation) so it cannot ship as pre-generated MP3 clips and is
 * spoken at runtime instead. This module is the pure state machine — the
 * rules below are what make spoken feedback safe to bolt onto every call
 * site in the app:
 *
 *  1. silent no-op when disabled / unsupported / blank — no side effects
 *  2. Latin-only technical strings are NOT spoken (toast stays visual)
 *  3. the same sentence inside the dedupe window is spoken once
 *  4. a new announcement cancels the previous speech (last feedback wins)
 *  5. an announcement halts a playing voice guide FIRST — one voice at a
 *     time, action feedback is action-critical
 */

function makeSpeaker() {
  return { speak: vi.fn(), cancel: vi.fn() };
}

const PERSIAN = "عنوان تصمیم الزامی است";

describe("hasPersianScript", () => {
  it("detects Persian letters (ZWNJ alone is not a letter)", () => {
    expect(hasPersianScript(PERSIAN)).toBe(true);
    expect(hasPersianScript("ایده‌ها ثبت شد")).toBe(true);
    expect(hasPersianScript("خطای شبکه — دوباره تلاش کنید")).toBe(true);
  });

  it("rejects Latin-only technical strings and empty text", () => {
    expect(hasPersianScript("Unauthorized")).toBe(false);
    expect(hasPersianScript("ECONNRESET")).toBe(false);
    expect(hasPersianScript("12345")).toBe(false);
    expect(hasPersianScript("")).toBe(false);
    expect(hasPersianScript("\u200c")).toBe(false); // ZWNJ only
  });
});

describe("voice announcer (decision #22)", () => {
  it("speaks Persian feedback through the injected speaker", () => {
    const speaker = makeSpeaker();
    const announcer = createVoiceAnnouncer({ speaker });

    announcer.announce(PERSIAN);
    expect(speaker.speak).toHaveBeenCalledTimes(1);
    expect(speaker.speak).toHaveBeenCalledWith(PERSIAN);
  });

  it("silent no-op when disabled, unsupported, or text is blank", () => {
    const enabled = { value: true };
    const speaker = makeSpeaker();
    const beforeSpeak = vi.fn();
    const announcer = createVoiceAnnouncer({
      speaker,
      isEnabled: () => enabled.value,
      beforeSpeak,
    });

    // disabled: nothing — no speak, no cancel, no halt
    enabled.value = false;
    announcer.announce(PERSIAN);
    expect(speaker.speak).not.toHaveBeenCalled();
    expect(speaker.cancel).not.toHaveBeenCalled();
    expect(beforeSpeak).not.toHaveBeenCalled();

    // unsupported platform (speaker = null): silent, no crash
    const silent = createVoiceAnnouncer({ speaker: null });
    expect(() => silent.announce(PERSIAN)).not.toThrow();

    // blank text: silent
    enabled.value = true;
    announcer.announce("   ");
    expect(speaker.speak).not.toHaveBeenCalled();
    expect(beforeSpeak).not.toHaveBeenCalled();
  });

  it("does not speak Latin-only strings — toast stays visual", () => {
    const speaker = makeSpeaker();
    const beforeSpeak = vi.fn();
    const announcer = createVoiceAnnouncer({ speaker, beforeSpeak });

    announcer.announce("Request failed with status 500");
    expect(speaker.speak).not.toHaveBeenCalled();
    expect(beforeSpeak).not.toHaveBeenCalled();
    expect(speaker.cancel).not.toHaveBeenCalled();
  });

  it("dedupes the same sentence inside the window, repeats after it", () => {
    const speaker = makeSpeaker();
    let clock = 0;
    const announcer = createVoiceAnnouncer({ speaker, now: () => clock });

    announcer.announce(PERSIAN);
    clock = ANNOUNCE_DEDUPE_MS - 1;
    announcer.announce(PERSIAN); // double-fired submit event — skipped
    expect(speaker.speak).toHaveBeenCalledTimes(1);

    clock = ANNOUNCE_DEDUPE_MS;
    announcer.announce(PERSIAN); // window passed — spoken again
    expect(speaker.speak).toHaveBeenCalledTimes(2);
  });

  it("a different sentence always speaks (dedupe never swallows new feedback)", () => {
    const speaker = makeSpeaker();
    let clock = 0;
    const announcer = createVoiceAnnouncer({ speaker, now: () => clock });

    announcer.announce(PERSIAN);
    clock = 1;
    announcer.announce("ثبت نتیجه واقعی الزامی است");
    expect(speaker.speak).toHaveBeenCalledTimes(2);
  });

  it("a new announcement cancels the current speech (last feedback wins)", () => {
    const speaker = makeSpeaker();
    const announcer = createVoiceAnnouncer({ speaker });

    announcer.announce("ایده ثبت شد");
    announcer.announce(PERSIAN);
    // each announce cancels whatever was in flight BEFORE its own speak
    const speakOrder = speaker.speak.mock.invocationCallOrder;
    const cancelOrder = speaker.cancel.mock.invocationCallOrder;
    expect(speakOrder).toHaveLength(2);
    expect(cancelOrder[cancelOrder.length - 1]).toBeLessThan(speakOrder[1]);
    expect(speaker.speak).toHaveBeenLastCalledWith(PERSIAN);
  });

  it("halts a playing voice guide BEFORE speaking — one voice at a time", () => {
    const speaker = makeSpeaker();
    const beforeSpeak = vi.fn();
    const announcer = createVoiceAnnouncer({ speaker, beforeSpeak });

    announcer.announce(PERSIAN);
    expect(beforeSpeak).toHaveBeenCalledTimes(1);
    // halt must run before the utterance starts, never after
    expect(beforeSpeak.mock.invocationCallOrder[0]).toBeLessThan(
      speaker.speak.mock.invocationCallOrder[0],
    );
  });

  it("cancel() stops speech and clears the dedupe memory", () => {
    const speaker = makeSpeaker();
    let clock = 0;
    const announcer = createVoiceAnnouncer({ speaker, now: () => clock });

    announcer.announce(PERSIAN);
    announcer.cancel(); // e.g. the user started a voice guide
    // one cancel from the announce, one from cancel() itself
    expect(speaker.cancel).toHaveBeenCalledTimes(2);

    clock = ANNOUNCE_DEDUPE_MS - 1;
    announcer.announce(PERSIAN); // dedupe memory cleared — spoken again
    expect(speaker.speak).toHaveBeenCalledTimes(2);
  });
});
