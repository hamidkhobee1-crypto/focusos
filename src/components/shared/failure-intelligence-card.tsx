"use client";

/**
 * Failure Intelligence card — the dashboard's honest mirror. Renders the
 * cross-source failure report from /api/insights/failures: the miss rate of
 * past plan days (with its definition + data source written inline — the
 * wave 0.27.0-D contract: no naked numbers), the two-half trend direction,
 * and the derived patterns, each with severity badge, real evidence and one
 * actionable recommendation.
 *
 * Wave 0.27.1 — the card is NEVER silently invisible anymore (the audit
 * finding: a failed fetch used to leave a null forever, and the card sat at
 * 84% page depth where nobody sees it):
 *  - state="loading" → a real skeleton shell at the SAME spot (the user
 *    always knows the card exists and is loading);
 *  - state="error" → an honest compact card with a retry Button — a
 *    transient failure is one click from recovery, not an invisible void;
 *  - state="ready" → the full report (or null data → nothing, safety only).
 *
 * Wave 0.39.0 — the silent CUT is pinned shut. The ready card USED to render
 * patterns.slice(0, 4) with no disclosure: after §5.4 (wave 0.38.0) the
 * engine carries 15 detectors + HEALTHY, and a struggling-but-active account
 * can genuinely co-fire 6–9 patterns — the card dropped the rest WITHOUT A
 * WORD, the same "lie by omission" class the engine itself just stopped
 * rendering (silence instead of health). From now on the first 4 patterns
 * (engine priority order) show by default and every remaining finding sits
 * behind an explicit count disclosure — the count is real, the toggle is
 * user-controlled, nothing is silently unreachable. The sibling
 * completion-register card already followed exactly this disclosed-slice
 * pattern («و N مورد دیگر …»); the honesty mirror does too now.
 */

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Lightbulb, RefreshCw, TrendingDown, TrendingUp, Minus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatFa } from "@/components/shared/format";
import { cn } from "@/lib/utils";
import type { FailureIntelligenceDto, FailureSeverity } from "@/modules/execution/failure-intelligence";

const severityClasses: Record<FailureSeverity, string> = {
  HIGH: "bg-destructive/10 text-destructive border-destructive/30",
  MEDIUM: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30",
  LOW: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30",
  INFO: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
};

const severityLabels: Record<FailureSeverity, string> = {
  HIGH: "بحرانی",
  MEDIUM: "متوسط",
  LOW: "کم",
  INFO: "سلامت",
};

const trendView = {
  IMPROVING: { icon: TrendingUp, text: "روند بهبود", classes: "text-emerald-600 dark:text-emerald-400" },
  WORSENING: { icon: TrendingDown, text: "روند افت", classes: "text-destructive" },
  STABLE: { icon: Minus, text: "پایدار", classes: "text-muted-foreground" },
} as const;

const pct = (r: number): string => `${Math.round(r * 100)}٪`;

export type FailureIntelState = "loading" | "error" | "ready";

/**
 * Patterns shown while the disclosure is collapsed. The engine pushes in
 * priority order, so the first 4 are the highest-priority findings — and
 * the disclosure below the list names the real remaining count.
 */
const PATTERN_PREVIEW_COUNT = 4;

const DEFINITION_LINE =
  "نرخ عدم انجام = آیتم‌های انجام‌نشدهٔ روزهای گذشته ÷ کل آیتم‌های برنامه‌ریزی‌شده — منبع داده: برنامهٔ روزانه، تسک‌ها، ثبت‌های زمان، دفتر تلاش‌ها و اکشن‌های ایجنت";

function CardShell({ children }: { children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">هوش شکست</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function FailureIntelligenceCard({
  data,
  state,
  onRetry,
}: {
  data: FailureIntelligenceDto | null;
  state: FailureIntelState;
  onRetry?: () => void;
}) {
  // Wave 0.39.0 — the disclosure state. Default collapsed: the 4 highest-
  // priority patterns; everything else is one honest click away, never gone.
  const [showAllPatterns, setShowAllPatterns] = React.useState(false);

  if (state === "loading") {
    return (
      <CardShell>
        <div className="space-y-3" aria-busy="true" aria-label="در حال بارگذاری گزارش هوش شکست">
          <div className="grid grid-cols-3 gap-2">
            <Skeleton className="h-16 rounded-lg" />
            <Skeleton className="h-16 rounded-lg" />
            <Skeleton className="h-16 rounded-lg" />
          </div>
          <Skeleton className="h-20 rounded-lg" />
          <Skeleton className="h-12 rounded-lg" />
        </div>
      </CardShell>
    );
  }

  if (state === "error") {
    return (
      <CardShell>
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm leading-5">
            گزارش هوش شکست اکنون در دسترس نیست — این بخش با یک خطای گذرا بارگذاری نشد.
          </p>
          <p className="text-xs text-muted-foreground leading-5">{DEFINITION_LINE}</p>
          {onRetry ? (
            <Button variant="outline" size="sm" className="mt-1" onClick={onRetry}>
              <RefreshCw className="size-3.5" aria-hidden />
              تلاش دوباره
            </Button>
          ) : null}
        </div>
      </CardShell>
    );
  }

  if (!data) return null;
  const trend = trendView[data.trend.direction];
  const TrendIcon = trend.icon;
  const shownPatterns = showAllPatterns
    ? data.patterns
    : data.patterns.slice(0, PATTERN_PREVIEW_COUNT);
  const remainingCount = data.patterns.length - PATTERN_PREVIEW_COUNT;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">هوش شکست</CardTitle>
          <div className={cn("flex items-center gap-1 text-xs font-medium", trend.classes)}>
            <TrendIcon className="size-3.5" aria-hidden />
            <span>{trend.text}</span>
          </div>
        </div>
        <p className="text-xs text-muted-foreground leading-5">
          {DEFINITION_LINE} (بازهٔ {data.windowDays} روز).
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border bg-muted/40 p-2">
            <div className="text-lg font-bold tabular-nums">{pct(data.plans.missRate)}</div>
            <div className="text-[11px] text-muted-foreground">نرخ عدم انجام</div>
          </div>
          <div className="rounded-lg border bg-muted/40 p-2">
            <div className="text-lg font-bold tabular-nums">
              {data.plans.missed}
              <span className="text-xs font-normal text-muted-foreground"> / {data.plans.planned}</span>
            </div>
            <div className="text-[11px] text-muted-foreground">جا مانده / برنامه‌ریزی‌شده</div>
          </div>
          <div className="rounded-lg border bg-muted/40 p-2">
            <div className="text-lg font-bold tabular-nums">
              {data.tasks.blocked}
              <span className="text-xs font-normal text-muted-foreground"> / {data.tasks.overdue}</span>
            </div>
            <div className="text-[11px] text-muted-foreground">مسدود / گذشته‌ازمهلت</div>
          </div>
        </div>

        <ul className="space-y-2" aria-label="الگوهای شکست">
          {shownPatterns.map((p) => (
            <li key={p.id} className={cn("rounded-lg border p-3", severityClasses[p.severity])}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold leading-5">{p.title}</span>
                <Badge variant="outline" className="shrink-0 border-current text-[10px]">
                  {severityLabels[p.severity]}
                </Badge>
              </div>
              <p className="mt-1 text-xs leading-5 opacity-80">{p.evidence}</p>
              <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-5">
                <Lightbulb className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>{p.recommendation}</span>
              </p>
            </li>
          ))}
        </ul>

        {remainingCount > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-full text-muted-foreground"
            aria-expanded={showAllPatterns}
            onClick={() => setShowAllPatterns((v) => !v)}
          >
            {showAllPatterns
              ? "بستن — فقط الگوهای نخست نمایش داده شوند"
              : `و ${formatFa(remainingCount)} الگوی دیگر در همین گزارش — نمایش همهٔ یافته‌ها`}
          </Button>
        ) : null}

        <Link
          href="/adaptive"
          className="flex items-center justify-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          جزئیات کامل در بخش اجرای تطبیقی
          <ArrowLeft className="size-3.5" aria-hidden />
        </Link>
      </CardContent>
    </Card>
  );
}
