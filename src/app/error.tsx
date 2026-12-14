"use client";

/**
 * Root error boundary (wave #63). Before this file existed, ANY unexpected
 * error inside a server render — e.g. a non-DB exception from the root page
 * or the dashboard layout — had nowhere to go and the OpenNext runtime
 * answered its own bare English "Internal Server Error" page (the exact
 * user-reported symptom). Now the app answers honestly, in Persian, with a
 * real retry: no fabricated state, no raw internals leaked to the visitor
 * (details stay in the server logs), and the retry actually remounts the
 * failed segment instead of leaving the page dead.
 *
 * Deliberately NOT used for the known DB degradation mode: the two DB-reading
 * server components pre-empt it with the honest DegradationNotice screen.
 * This boundary is the catch-all behind them.
 */

import { Button } from "@/components/ui/button";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // Keep server logs (and the digest for support) — never rendered to the UI.
  console.error("[app-error-boundary]", error.digest ?? error.message, error);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-8 text-center">
        <div className="flex flex-col items-center gap-3">
          <img src="/icon.svg" alt="FocusOS" className="size-14" />
          <p className="text-2xl font-bold tracking-tight">FocusOS</p>
          <p className="text-sm text-muted-foreground">از ایده تا نتیجه واقعی</p>
        </div>
        <div
          role="alert"
          className="space-y-2 rounded-lg border border-border/60 bg-card p-6"
        >
          <p className="text-sm font-medium leading-6">
            خطای غیرمنتظره‌ای رخ داد. صفحه بازخوانی شدنی است.
          </p>
          <p className="text-xs leading-5 text-muted-foreground">
            اگر مشکل ادامه یافت، چند لحظه بعد دوباره تلاش کنید.
          </p>
          <Button onClick={reset} className="mt-3 h-11 w-full">
            تلاش دوباره
          </Button>
        </div>
        {/* Creator attribution (decision #47) — same wording as the auth layout. */}
        <p className="text-xs text-muted-foreground">
          ساختهٔ <span className="font-medium text-foreground/70" dir="ltr">Dr.Hamid</span>
        </p>
      </div>
    </div>
  );
}
