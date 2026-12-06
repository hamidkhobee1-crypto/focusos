"use client";

/**
 * Persian voice guide player — pre-generated neural TTS clips shipped as
 * static assets (/audio/guides/<clip>.mp3). One shared Audio instance app-wide
 * so guides never overlap (starting a new guide stops the previous one).
 * Works on every device (plain MP3 playback), no runtime TTS dependency.
 */

import * as React from "react";
import { Square, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { voiceGuidePlayback } from "@/lib/voice-guide-playback";
import { cn } from "@/lib/utils";

// Single source of truth lives in the pure data module; re-exported here for
// backward compatibility with existing imports.
export { VOICE_GUIDE_CLIPS } from "@/lib/voice-guide-clips";
export type { VoiceGuideClip } from "@/lib/voice-guide-clips";

import type { VoiceGuideClip } from "@/lib/voice-guide-clips";

let sharedAudio: HTMLAudioElement | null = null;

function getAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!sharedAudio) {
    sharedAudio = new Audio();
    sharedAudio.preload = "none";
  }
  return sharedAudio;
}

interface VoiceGuideProps {
  clip: VoiceGuideClip;
  /** Icon-only mode for dialogs and tight spaces. */
  compact?: boolean;
  className?: string;
}

export function VoiceGuide({ clip, compact = false, className }: VoiceGuideProps) {
  const [playing, setPlaying] = React.useState(false);
  // Ownership token: several VoiceGuide instances can render at once (page
  // header + dialog forms, tabs, help index…) — often with the same clip id —
  // so ownership must be per component INSTANCE, not per clip.
  const instanceId = React.useId();

  // Stay in sync with the shared playback owner: when another instance starts
  // or stops a guide, this button flips immediately instead of drifting into
  // a stale "playing" visual state (decision #20).
  React.useEffect(() => {
    return voiceGuidePlayback.subscribe((owner) => {
      setPlaying(owner === instanceId);
    });
  }, [instanceId]);

  // If THIS instance owns playback and unmounts (e.g. its dialog closed), stop
  // the sound so it doesn't linger. A non-owning instance's unmount must never
  // interrupt a guide another instance is playing (decision #20).
  React.useEffect(() => {
    return () => {
      if (!voiceGuidePlayback.canStop(instanceId)) return;
      const audio = getAudio();
      if (audio && !audio.paused) {
        audio.pause();
        audio.currentTime = 0;
      }
      voiceGuidePlayback.stop(instanceId);
    };
  }, [instanceId]);

  const toggle = () => {
    const audio = getAudio();
    if (!audio) return;
    if (voiceGuidePlayback.isPlaying(instanceId)) {
      audio.pause();
      audio.currentTime = 0;
      voiceGuidePlayback.stop(instanceId);
      return;
    }
    voiceGuidePlayback.start(instanceId);
    audio.src = `/audio/guides/${clip}.mp3`;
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
