/**
 * Honest degradation screen (wave #63 — «چرا خطا: Internal Server Error می دهد»).
 *
 * Root cause of the reported bare "Internal Server Error": the ONLY two
 * server components that read the database (the root page and the dashboard
 * layout) ran UNBOUNDED against the documented Turso degradation windows.
 * Their DbTimeoutError escaped withApi (API routes only) into a render path
 * with NO error boundary anywhere in the app, so the OpenNext runtime
 * answered its own bare English "Internal Server Error" page.
 *
 * This screen is the honest in-place answer for that known failure mode:
 * no fabricated state (it never pretends the visitor is logged out), no
 * fake data, no crash — the truthful Persian copy mirrors the API contract
 * wording (DB_TIMEOUT), plus a real retry link and the locked creator
 * attribution (decision #47, same wording as the auth layout).
 */

import { Button } from "@/components/ui/button";

const DB_UNAVAILABLE_MESSAGE =
  "پایگاه داده موقتاً پاسخگو نیست؛ چند لحظه بعد دوباره تلاش کنید.";

const DB_UNAVAILABLE_HINT =
  "این وضعیت گذراست و نیازی به اقدام شما نیست. با کلیک روی «تلاش دوباره» همین صفحه دوباره بارگذاری می‌شود.";

export function DegradationNotice({ retryHref }: { retryHref: string }) {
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
          <p className="text-sm font-medium leading-6">{DB_UNAVAILABLE_MESSAGE}</p>
          <p className="text-xs leading-5 text-muted-foreground">{DB_UNAVAILABLE_HINT}</p>
          <Button asChild className="mt-3 h-11 w-full">
            <a href={retryHref}>تلاش دوباره</a>
          </Button>
        </div>
        {/* Creator attribution (decision #47) — locked by
            tests/unit/attribution.test.ts; same wording as the auth layout. */}
        <p className="text-xs text-muted-foreground">
          ساختهٔ <span className="font-medium text-foreground/70" dir="ltr">Dr.Hamid</span>
        </p>
      </div>
    </div>
  );
}
