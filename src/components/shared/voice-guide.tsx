"use client";

/**
 * Persian voice guide player — pre-generated neural TTS clips shipped as
 * static assets (/audio/guides/<clip>.mp3). One shared Audio instance app-wide
 * so guides never overlap (starting a new guide stops the previous one).
 * Works on every device (plain MP3 playback); the guides themselves have no
 * runtime TTS dependency — runtime TTS serves only the DYNAMIC feedback
 * announcements (decision #22), never the guides.
 *
 * Caption (decision #21): while ANY guide plays, <VoiceGuideCaptionBar/> —
 * mounted once in the root layout — shows that clip's exact narration text
 * in a fixed bar at the bottom of the screen, so the guide stays usable when
 * audio cannot be heard (noise, muted devices, deaf users) and the user can
 * keep working while listening. The caption follows the shared playback
 * owner, not the button that started it; a popover anchored to the button
 * was tried first and REJECTED in real-browser verification — a 320px panel
 * anchored next to the header covers the neighboring primary action (the
 * "ثبت تصمیم" button became unclickable while playing).
 *
 * Coordination with spoken feedback (decision #22): starting a guide cancels
 * any in-flight announcement, and the announcement layer halts this player
 * before speaking — one voice at a time, in both directions. The shared
 * Audio handle lives in lib/guide-audio.ts so the announcer can halt it
 * without importing this component (no import cycle).
 */

import * as React from "react";
import { Square, Volume2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { getSharedAudio, haltSharedGuide } from "@/lib/guide-audio";
import { voiceAnnouncer } from "@/lib/voice-announce";
import {
  voiceGuidePlayback,
  type PlaybackState,
} from "@/lib/voice-guide-playback";
import { VOICE_GUIDE_TRANSCRIPTS } from "@/lib/voice-guide-transcripts";
import { guideSrc } from "@/lib/voice-guide-clips";
import {
  getVoiceSpeaker,
  subscribeVoiceSpeaker,
} from "@/lib/voice-speaker-pref";
import {
  getVoiceSpeed,
  getVoiceSpeedNumber,
  subscribeVoiceSpeed,
} from "@/lib/voice-speed-pref";
import {
  getVoiceCaption,
  subscribeVoiceCaption,
} from "@/lib/voice-caption-pref";
import { cn } from "@/lib/utils";

// Single source of truth lives in the pure data module; re-exported here for
// backward compatibility with existing imports.
export { VOICE_GUIDE_CLIPS } from "@/lib/voice-guide-clips";
export type { VoiceGuideClip } from "@/lib/voice-guide-clips";

import type { VoiceGuideClip } from "@/lib/voice-guide-clips";

interface VoiceGuideProps {
  clip: VoiceGuideClip;
  /** Icon-only mode for dialogs and tight spaces. */
  compact?: boolean;
  className?: string;
}

export function VoiceGuide({ clip, compact = false, className }: VoiceGuideProps) {
  const [playing, setPlaying] = React.useState(false);
  // Wave #66 — the device-local speaker choice decides which pre-generated
  // pack plays. An external store (voice-speaker-pref) read through
  // useSyncExternalStore: changing the speaker in Settings re-renders every
  // mounted player; the NEXT play uses the new speaker (playback in flight
  // is not hijacked). No setState-in-effect, no hydration mismatch: SSR
  // renders the Dilara snapshot, the client re-reads its stored choice.
  const speaker = React.useSyncExternalStore(
    subscribeVoiceSpeaker,
    getVoiceSpeaker,
    () => "dilara" as const,
  );
  // Wave #70 — the device-local playback speed («سرعت پخش»). Read through the
  // same external-store pattern: changing it in Settings applies to the next
  // play AND — via the effect below — live to a guide that is already
  // playing, without stopping it.
  const speed = React.useSyncExternalStore(
    subscribeVoiceSpeed,
    getVoiceSpeed,
    () => "1" as const,
  );
  React.useEffect(() => {
    const audio = getSharedAudio();
    if (audio) audio.playbackRate = getVoiceSpeedNumber();
  }, [speed]);
  // Ownership token: several VoiceGuide instances can render at once (page
  // header + dialog forms, tabs, help index…) — often with the same clip id —
  // so ownership must be per component INSTANCE, not per clip.
  const instanceId = React.useId();

  // Stay in sync with the shared playback owner: when another instance starts
  // or stops a guide, this button flips immediately instead of drifting into
  // a stale "playing" visual state (decision #20).
  React.useEffect(() => {
    return voiceGuidePlayback.subscribe((state) => {
      setPlaying(state?.token === instanceId);
    });
  }, [instanceId]);

  // If THIS instance owns playback and unmounts (e.g. its dialog closed), stop
  // the sound so it doesn't linger. A non-owning instance's unmount must never
  // interrupt a guide another instance is playing (decision #20).
  React.useEffect(() => {
    return () => {
      if (!voiceGuidePlayback.canStop(instanceId)) return;
      const audio = getSharedAudio();
      if (audio && !audio.paused) {
        audio.pause();
        audio.currentTime = 0;
      }
      voiceGuidePlayback.stop(instanceId);
    };
  }, [instanceId]);

  const toggle = () => {
    const audio = getSharedAudio();
    if (!audio) return;
    if (voiceGuidePlayback.isPlaying(instanceId)) {
      audio.pause();
      audio.currentTime = 0;
      voiceGuidePlayback.stop(instanceId);
      return;
    }
    // One voice at a time (decision #22): a starting guide cancels any
    // in-flight spoken announcement before its own audio begins.
    voiceAnnouncer.cancel();
    voiceGuidePlayback.start(instanceId, clip);
    audio.src = guideSrc(clip, speaker);
    // Wave #70 — the device-local speed is applied at every play (a stale
    // playbackRate from a previous session must never survive).
    audio.playbackRate = getVoiceSpeedNumber();
    audio.onended = () => voiceGuidePlayback.stop(instanceId);
    audio.onerror = () => {
      voiceGuidePlayback.stop(instanceId);
      toast.error("پخش راهنمای صوتی ممکن نشد — اتصال اینترنت را بررسی کنید.");
    };
    void audio.play().catch(() => {
      voiceGuidePlayback.stop(instanceId);
      toast.error("پخش راهنمای صوتی ممکن نشد — دوباره تلاش کنید.");
    });
  };

  const label = playing ? "توقف راهنمای صوتی" : "پخش راهنمای صوتی";

  return (
    <Button
      type="button"
      variant={playing ? "default" : "outline"}
      size={compact ? "icon" : "default"}
      onClick={toggle}
      aria-label={label}
      aria-pressed={playing}
      title={label}
      className={cn(!playing && "text-primary", compact && "size-8 shrink-0", className)}
    >
      {playing ? (
        <Square className={compact ? "size-3.5" : "size-4"} aria-hidden="true" />
      ) : (
        <Volume2 className={compact ? "size-3.5" : "size-4"} aria-hidden="true" />
      )}
      {!compact ? <span className="text-sm">راهنمای صوتی</span> : null}
    </Button>
  );
}

/**
 * Global "now playing" caption bar (decision #21) — mount ONCE in the root
 * layout. Follows the shared playback owner wherever a guide was started
 * (page header, dialog form, help index, auth cards), shows the exact
 * narration transcript of the playing clip, and offers a stop button.
 * Fixed to the viewport bottom so it never covers neighboring controls;
 * z-index sits above Radix overlays (z-50) so the caption remains readable
 * while a dialog is open, below Sonner toasts.
 *
 * Wave #68 — visibility is a per-device preference (voice-caption-pref):
 *   "desktop" (default) — shown on md+ screens only. On a phone the owner
 *     found the text box unprofessional («حرفه‌ای عمل کن و نشان نده») so on
 *     mobile the bar does not appear; `hidden md:block` also removes it from
 *     the accessibility tree there, while the AUDIO itself never changes.
 *   "always" — every device (accessibility kept for deaf/muted contexts).
 *   "never"  — the bar renders nothing anywhere.
 */
export function VoiceGuideCaptionBar() {
  const [state, setState] = React.useState<PlaybackState | null>(null);
  const caption = React.useSyncExternalStore(
    subscribeVoiceCaption,
    getVoiceCaption,
    () => "desktop" as const,
  );

  React.useEffect(() => {
    return voiceGuidePlayback.subscribe(setState);
  }, []);

  const stop = React.useCallback(() => {
    haltSharedGuide();
  }, []);

  if (!state) return null;
  if (caption === "never") return null;
  const text = VOICE_GUIDE_TRANSCRIPTS[state.clip as VoiceGuideClip];

  return (
    <div
      role="status"
      aria-live="polite"
      dir="rtl"
      className={cn(
        "fixed inset-x-0 bottom-0 z-[60] border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85",
        caption === "desktop" && "hidden md:block",
      )}
    >
      <div className="mx-auto flex w-full max-w-3xl items-start gap-3 px-4 py-2.5">
        <Volume2 className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">
            راهنمای صوتی در حال پخش — متن
          </p>
          <p className="mt-0.5 max-h-24 overflow-y-auto text-sm leading-6">{text}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={stop}
          aria-label="توقف راهنمای صوتی"
          className="shrink-0"
        >
          <Square className="size-3.5" aria-hidden="true" />
          توقف
        </Button>
      </div>
    </div>
  );
}
