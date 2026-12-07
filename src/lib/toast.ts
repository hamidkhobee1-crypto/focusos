/**
 * App-wide toast wrapper (decision #22): the toast is the app's ONLY action
 * feedback channel, and the "voice guide everywhere, no exceptions"
 * contract extends to it — feedback must be HEARD as well as seen. Every
 * announced message is spoken with Persian speech before it renders.
 *
 * Direct "sonner" imports are forbidden outside this wrapper and
 * src/components/ui/sonner.tsx (the Toaster renderer); the rule is pinned
 * by tests/unit/toast-imports.test.ts, so a new call site can never
 * silently bypass the announcement layer.
 *
 * Announced (action feedback): success, info, warning, error, message —
 * plus the base call. Pass-through (no announcement): loading, promise,
 * custom, dismiss, getHistory, getToasts — transient or non-textual states
 * with no stable Persian sentence to speak.
 */

import { toast as baseToast } from "sonner";
import { voiceAnnouncer } from "./voice-announce";

type Title = Parameters<typeof baseToast.success>[0];
type Data = Parameters<typeof baseToast.success>[1];

function announceTitle(title: Title): void {
  // ReactNode titles have no plain-text form here; the toast stays visual —
  // the same honest degradation as unsupported platforms.
  if (typeof title === "string") voiceAnnouncer.announce(title);
}

export const toast = Object.assign(
  (title: Title, data?: Data) => {
    announceTitle(title);
    return baseToast(title as Parameters<typeof baseToast>[0], data as Parameters<typeof baseToast>[1]);
  },
  {
    success(title: Title, data?: Data) {
      announceTitle(title);
      return baseToast.success(title, data);
    },
    info(title: Title, data?: Data) {
      announceTitle(title);
      return baseToast.info(title, data);
    },
    warning(title: Title, data?: Data) {
      announceTitle(title);
      return baseToast.warning(title, data);
    },
    error(title: Title, data?: Data) {
      announceTitle(title);
      return baseToast.error(title, data);
    },
    message(title: Title, data?: Data) {
      announceTitle(title);
      return baseToast.message(title, data);
    },
    loading(title: Title, data?: Data) {
      return baseToast.loading(title, data);
    },
    custom: baseToast.custom,
    promise: baseToast.promise,
    dismiss: baseToast.dismiss,
    getHistory: baseToast.getHistory,
    getToasts: baseToast.getToasts,
  },
);
