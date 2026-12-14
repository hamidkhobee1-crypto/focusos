"use client";

/**
 * Last-resort error boundary (wave #63): catches what even app/error.tsx
 * cannot — errors thrown by the ROOT LAYOUT itself. Renders its own
 * <html>/<body> (RTL, Persian, dark-first like the rest of the app) so the
 * visitor always sees the honest Persian retry screen instead of the bare
 * English "Internal Server Error" the runtime used to answer. No internals
 * are leaked; details stay in the server logs.
 */

import "./globals.css";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  console.error("[global-error-boundary]", error.digest ?? error.message, error);

  return (
    <html lang="fa" dir="rtl" className="dark">
      <body className="bg-background text-foreground">
        <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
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
              <button
                onClick={reset}
                className="bg-primary text-primary-foreground hover:bg-primary/90 mt-3 inline-flex h-11 w-full items-center justify-center rounded-md px-4 text-sm font-medium"
              >
                تلاش دوباره
              </button>
            </div>
            {/* Creator attribution (decision #47) — same wording as the auth layout. */}
            <p className="text-xs text-muted-foreground">
              ساختهٔ <span className="font-medium text-foreground/70" dir="ltr">Dr.Hamid</span>
            </p>
          </div>
        </div>
      </body>
    </html>
  );
}
