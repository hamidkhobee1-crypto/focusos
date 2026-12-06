import { describe, expect, it, vi } from "vitest";
import { voiceGuidePlayback } from "@/lib/voice-guide-playback";

/**
 * Regression guard for the shared playback-ownership module behind the
 * VoiceGuide player (decisions #20 + #21). All instances drive ONE app-wide
 * Audio element, so ownership must behave like a strict single-owner lock:
 *
 *  1. Starting guide B must visually reset guide A — the old per-instance
 *     `playing` flag left A stuck in "playing" while B's audio actually ran.
 *  2. Pressing the stale A button must not stop B's audio (A believed it was
 *     the one playing and called stop()).
 *  3. A non-owning instance's unmount cleanup must never pause the shared
 *     audio — closing one dialog used to cut off the page-header guide
 *     mid-play (project-detail mounts 3+ VoiceGuide instances at once).
 *  4. The broadcast carries the playing CLIP id too — that is what lets the
 *     global caption bar (VoiceGuideCaptionBar, decision #21) show the right
 *     transcript no matter which button started the guide.
 *
 * The module is pure (no DOM), so these semantics are pinned in node env.
 */

interface Token {
  token: string;
  clip: string;
}

// The singleton is shared across tests; unique tokens keep cases isolated.
function freshOwner(clip = "decisions"): Token {
  return {
    token: `instance-${Math.random().toString(36).slice(2)}`,
    clip,
  };
}

describe("voice guide playback ownership (decisions #20 + #21)", () => {
  it("single owner: start claims token+clip, stop by owner releases", () => {
    const a = freshOwner();
    voiceGuidePlayback.start(a.token, a.clip);
    expect(voiceGuidePlayback.current).toEqual({ token: a.token, clip: a.clip });
    expect(voiceGuidePlayback.isPlaying(a.token)).toBe(true);

    voiceGuidePlayback.stop(a.token);
    expect(voiceGuidePlayback.current).toBeNull();
    expect(voiceGuidePlayback.isPlaying(a.token)).toBe(false);
  });

  it("bug 1 — starting guide B resets guide A's visual state via broadcast", () => {
    const a = freshOwner();
    const b = freshOwner("decisions-form");
    const seen: Array<{ token: string; clip: string } | null> = [];
    const unsub = voiceGuidePlayback.subscribe((state) => seen.push(state));

    voiceGuidePlayback.start(a.token, a.clip);
    voiceGuidePlayback.start(b.token, b.clip);

    // A's subscriber received the handover: A is NOT playing anymore, and the
    // broadcast carries B's clip so the caption bar follows the real audio.
    expect(voiceGuidePlayback.isPlaying(a.token)).toBe(false);
    expect(voiceGuidePlayback.isPlaying(b.token)).toBe(true);
    expect(seen).toEqual([
      { token: a.token, clip: a.clip },
      { token: b.token, clip: b.clip },
    ]);

    unsub();
    voiceGuidePlayback.stop(b.token);
  });

  it("bug 2 — stop by a non-owner is a no-op (stale button can't kill real audio)", () => {
    const a = freshOwner();
    const b = freshOwner();
    voiceGuidePlayback.start(a.token, a.clip);

    // B's stale toggle path calls stop with its own token — must not touch A.
    voiceGuidePlayback.stop(b.token);
    expect(voiceGuidePlayback.current?.token).toBe(a.token);
    expect(voiceGuidePlayback.isPlaying(a.token)).toBe(true);
    voiceGuidePlayback.stop(a.token);
    expect(voiceGuidePlayback.current).toBeNull();
  });

  it("bug 3 — canStop scopes unmount cleanup: non-owner must not pause audio", () => {
    const a = freshOwner();
    const b = freshOwner();
    voiceGuidePlayback.start(a.token, a.clip);

    // B (dialog instance) unmounts while A (page header) owns playback.
    expect(voiceGuidePlayback.canStop(b.token)).toBe(false);
    // Only the owning instance may run the pause+release cleanup path.
    expect(voiceGuidePlayback.canStop(a.token)).toBe(true);

    voiceGuidePlayback.stop(a.token);
  });

  it("caption contract — every broadcast carries the clip the bar must caption", () => {
    const a = freshOwner("tasks-form");
    const b = freshOwner("planner");
    const clips: Array<string | null> = [];
    const unsub = voiceGuidePlayback.subscribe((state) =>
      clips.push(state ? state.clip : null),
    );

    voiceGuidePlayback.start(a.token, a.clip);
    voiceGuidePlayback.start(b.token, b.clip);
    voiceGuidePlayback.stop(b.token);

    expect(clips).toEqual(["tasks-form", "planner", null]);
    unsub();
  });

  it("reset clears any owner and broadcasts null (audio element failure / caption stop)", () => {
    const a = freshOwner();
    const seen: Array<{ token: string; clip: string } | null> = [];
    const unsub = voiceGuidePlayback.subscribe((state) => seen.push(state));

    voiceGuidePlayback.start(a.token, a.clip);
    voiceGuidePlayback.reset();
    expect(voiceGuidePlayback.current).toBeNull();
    expect(seen).toEqual([{ token: a.token, clip: a.clip }, null]);
    unsub();
  });

  it("stop when nothing plays and reset with no owner are silent no-ops", () => {
    const seen: Array<{ token: string; clip: string } | null> = [];
    const unsub = voiceGuidePlayback.subscribe((state) => seen.push(state));
    const orphan = freshOwner();

    voiceGuidePlayback.stop(orphan.token);
    voiceGuidePlayback.reset();
    expect(voiceGuidePlayback.current).toBeNull();
    expect(seen).toEqual([]);
    unsub();
  });

  it("unsubscribe removes the listener; every live subscriber is notified", () => {
    const a = freshOwner();
    const first = vi.fn();
    const second = vi.fn();
    const unsub1 = voiceGuidePlayback.subscribe(first);
    const unsub2 = voiceGuidePlayback.subscribe(second);

    unsub1();
    voiceGuidePlayback.start(a.token, a.clip);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith({ token: a.token, clip: a.clip });

    unsub2();
    voiceGuidePlayback.stop(a.token);
  });

  it("a throwing listener is isolated — others still get the broadcast", () => {
    const a = freshOwner();
    const bad = vi.fn(() => {
      throw new Error("bad subscriber");
    });
    const good = vi.fn();
    const unsubBad = voiceGuidePlayback.subscribe(bad);
    const unsubGood = voiceGuidePlayback.subscribe(good);

    expect(() => voiceGuidePlayback.start(a.token, a.clip)).not.toThrow();
    expect(bad).toHaveBeenCalledTimes(1);
    expect(good).toHaveBeenCalledTimes(1);

    unsubBad();
    unsubGood();
    voiceGuidePlayback.stop(a.token);
  });
});
