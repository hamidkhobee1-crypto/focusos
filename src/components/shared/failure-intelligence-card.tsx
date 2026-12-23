"use client";

/**
 * Failure Intelligence card — the dashboard's honest mirror. Renders the
 * cross-source failure report from /api/insights/failures: the miss rate of
 * past plan days (with its definition + data source written inline — the
 * wave 0.27.0-D contract: no naked numbers), the two-half trend direction,
 * and the derived patterns, each with severity badge, real evidence and one
 * actionable recommendation. A failure of this ENDPOINT never blocks the
 * dashboard: the parent passes null and this card simply does not render
 * (the same additive contract the trends/projects cards follow).
 */

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Lightbulb, TrendingDown, TrendingUp, Minus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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

export function FailureIntelligenceCard({ data }: { data: FailureIntelligenceDto | null }) {
  if (!data) return null;
  const trend = trendView[data.trend.direction];
  const TrendIcon = trend.icon;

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
          نرخ عدم انجام = آیتم‌های انجام‌نشدهٔ روزهای گذشته ÷ کل آیتم‌های برنامه‌ریزی‌شده — منبع داده:
          برنامهٔ روزانه، تسک‌ها، دفتر تلاش‌ها و اکشن‌های ایجنت (بازهٔ {data.windowDays} روز).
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
          {data.patterns.slice(0, 4).map((p) => (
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
