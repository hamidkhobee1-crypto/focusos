"use client";

/**
 * Persian voice guide player — pre-generated neural TTS clips shipped as
 * static assets (/audio/guides/<clip>.mp3). One shared Audio instance app-wide
 * so guides never overlap. Works on every device (plain MP3 playback), no
 * runtime TTS dependency.
 */

import * as React from "react";
import { Square, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Clips shipped in public/audio/guides — keep in sync with generate_voice_guides.py. */
export const VOICE_GUIDE_CLIPS = [
  "dashboard",
  "ideas",
  "ideas-form",
  "scoring",
  "projects",
  "tasks",
  "planner",
  "focus",
  "reports",
  "settings",
  "help",
] as const;

export type VoiceGuideClip = (typeof VOICE_GUIDE_CLIPS)[number];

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

  const stop = React.useCallback(() => {
    const audio = getAudio();
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    setPlaying(false);
  }, []);

  // If this clip is playing in the shared element and the component unmounts
  // (e.g. dialog closed), stop playback so sound doesn't linger.
  React.useEffect(() => {
    return () => {
      const audio = getAudio();
      if (audio && !audio.paused) {
        audio.pause();
        audio.currentTime = 0;
      }
    };
  }, []);

  const toggle = () => {
    const audio = getAudio();
    if (!audio) return;
    if (playing) {
      stop();
      return;
    }
    audio.src = `/audio/guides/${clip}.mp3`;
    audio.onended = () => setPlaying(false);
    audio.onerror = () => {
      setPlaying(false);
      toast.error("پخش راهنمای صوتی ممکن نشد — اتصال اینترنت را بررسی کنید.");
    };
    void audio
      .play()
      .then(() => setPlaying(true))
      .catch(() => {
        setPlaying(false);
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
