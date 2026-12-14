"use client";

/**
 * Dashboard-segment error boundary (wave #63). The dashboard layout's OWN
 * errors are caught one level up (app/error.tsx); THIS boundary keeps the
 * shell alive for errors thrown by the pages INSIDE the dashboard, so a
 * single broken page never takes the whole app down to a bare runtime
 * error. Honest Persian copy, real retry, no internals leaked.
 */

import { Button } from "@/components/ui/button";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  console.error("[dashboard-error-boundary]", error.digest ?? error.message, error);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 py-10">
      <div
        role="alert"
        className="w-full max-w-md space-y-2 rounded-lg border border-border/60 bg-card p-6 text-center"
      >
        <p className="text-sm font-medium leading-6">
          این بخش با خطای غیرمنتظره مواجه شد.
        </p>
        <p className="text-xs leading-5 text-muted-foreground">
          بقیهٔ FocusOS همچنان کار می‌کند؛ با «تلاش دوباره» همین بخش بازخوانی می‌شود.
        </p>
        <Button onClick={reset} className="mt-3 h-11 w-full">
          تلاش دوباره
        </Button>
      </div>
    </div>
  );
}
