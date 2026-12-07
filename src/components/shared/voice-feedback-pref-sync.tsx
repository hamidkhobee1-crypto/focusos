"use client";

/**
 * Applies the per-device spoken-feedback preference (decision #23) once on
 * every page — mounted in the root layout next to VoiceGuideCaptionBar, so
 * guest pages (login/register) honor the device preference too, not just
 * the authed app shell. Renders nothing.
 */

import * as React from "react";
import { applyVoiceFeedbackPref } from "@/lib/voice-feedback-pref";
import { setVoiceFeedbackEnabled } from "@/lib/voice-announce";

export function VoiceFeedbackPrefSync() {
  React.useEffect(() => {
    applyVoiceFeedbackPref(window.localStorage, setVoiceFeedbackEnabled);
  }, []);
  return null;
}
