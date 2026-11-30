"use client";

import * as React from "react";
import Link from "next/link";
import {
  BarChart3,
  CalendarClock,
  FolderKanban,
  Lightbulb,
  ListChecks,
  RefreshCw,
  Timer,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { api } from "@/components/shared/api-client";
import { useSettings } from "@/components/shared/settings-context";
import { currencyLabel, formatDayStringFa, formatFa, formatMinutes } from "@/components/shared/format";
import type { Report } from "@/components/shared/api-types";

export default function ReportsPage() {
  const { settings } = useSettings();
  const [report, setReport] = React.useState<Report | null>(null);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<Report>("/api/reports/summary");
      setReport(data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (loading && !report) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-40" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-56 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="space-y-4">
        <PageHeader title="گزارش‌ها" voiceClip="reports" />
        <EmptyState
          icon={BarChart3}
          title="دریافت گزارش ناموفق بود"
          hint="اتصال را بررسی کنید و دوباره تلاش کنید."
          action={
            <Button onClick={() => void load()} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              تلاش دوباره
            </Button>
          }
        />
      </div>
    );
  }

  const currency = settings?.currency ?? "IRR";
  const money = (n: number) => `${formatFa(n)} ${currencyLabel(currency)}`;
  const est = report.time.estimatedMinutes;
  const act = report.time.actualMinutes;
  const timeMax = Math.max(est, act, 1);

  return (
    <div className="space-y-6">
      <PageHeader
        title="گزارش‌ها"
        description={`گزارش تولیدشده برای تاریخ ${formatDayStringFa(report.today, settings?.timezone ?? report.timezone ?? "Asia/Tehran")}`}
        voiceClip="reports"
        actions={
          <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
            <RefreshCw className="size-4" aria-hidden="true" />
            به‌روزرسانی
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Execution indicator */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ListChecks className="size-4" aria-hidden="true" />
              شاخص اجرا
            </CardTitle>
            <CardDescription>پیشرفت واقعی پروژه اصلی</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {report.execution.primaryProject ? (
              <Link
                href={`/projects/${report.execution.primaryProject.id}`}
                className="block truncate font-medium underline-offset-4 hover:underline"
              >
                {report.execution.primaryProject.title}
              </Link>
            ) : (
              <p className="text-sm text-muted-foreground">پروژه اصلی انتخاب نشده است.</p>
            )}
            <Progress value={report.execution.progressPercent} aria-label="درصد پیشرفت اجرا" />
            <p className="text-sm text-muted-foreground">پیشرفت: {formatFa(report.execution.progressPercent)}٪</p>
            <div className="grid grid-cols-3 gap-2">
              <StatCard label="انجام‌شده" value={formatFa(report.execution.doneTasks)} />
              <StatCard label="باز" value={formatFa(report.execution.openTasks)} />
              <StatCard label="این هفته" value={formatFa(report.execution.doneThisWeek)} />
            </div>
          </CardContent>
        </Card>

        {/* Time indicator */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Timer className="size-4" aria-hidden="true" />
              شاخص زمان
            </CardTitle>
            <CardDescription>تمرکز واقعی در برابر تخمین</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <StatCard label="تمرکز امروز" value={formatMinutes(report.time.focusMinutesToday)} />
              <StatCard label="تمرکز هفته" value={formatMinutes(report.time.focusMinutesWeek)} />
            </div>
            <div className="space-y-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span>زمان تخمینی پروژه اصلی</span>
                  <span className="text-muted-foreground">{formatMinutes(est)}</span>
                </div>
                <Progress value={(est / timeMax) * 100} aria-label="زمان تخمینی" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span>زمان واقعی ثبت‌شده</span>
                  <span className="text-muted-foreground">{formatMinutes(act)}</span>
                </div>
                <Progress value={(act / timeMax) * 100} aria-label="زمان واقعی" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Financial indicator — independent, real data only */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Wallet className="size-4" aria-hidden="true" />
              شاخص مالی
            </CardTitle>
            <CardDescription>فقط با تراکنش واقعی نمایش داده می‌شود</CardDescription>
          </CardHeader>
          <CardContent>
            {report.finance.hasTransactions ? (
              <div className="grid grid-cols-2 gap-2">
                <StatCard label="دریافت‌شده" value={money(report.finance.receivedRevenue)} />
                <StatCard label="در انتظار دریافت" value={money(report.finance.pendingReceivables)} tone="muted" />
                <StatCard label="هزینه واقعی" value={money(report.finance.actualExpenses)} tone="destructive" />
                <StatCard
                  label="سود خالص"
                  value={money(report.finance.netProfit)}
                  tone={report.finance.netProfit >= 0 ? "primary" : "destructive"}
                />
              </div>
            ) : (
              <EmptyState
                icon={Wallet}
                title="تراکنش مالی ثبت نشده"
                hint="ماژول مالی در نسخه‌ی بعد فعال می‌شود؛ این کارت فقط با داده‌ی واقعی نمایش داده می‌شود."
              />
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Milestones */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarClock className="size-4" aria-hidden="true" />
              Milestoneهای باز
            </CardTitle>
          </CardHeader>
          <CardContent>
            {report.execution.milestones.length === 0 ? (
              <p className="text-sm text-muted-foreground">Milestone بازی وجود ندارد.</p>
            ) : (
              <ul className="space-y-2">
                {report.execution.milestones.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 text-sm">
                    <Link
                      href={`/projects/${report.execution.primaryProject?.id ?? ""}`}
                      className="min-w-0 truncate underline-offset-4 hover:underline"
                    >
                      {m.title}
                    </Link>
                    {m.overdue ? (
                      <Badge variant="destructive">عقب‌افتاده</Badge>
                    ) : (
                      <span className="shrink-0 text-xs text-muted-foreground">سر موعد</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Warnings */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">هشدارها</CardTitle>
          </CardHeader>
          <CardContent>
            {report.warnings.length === 0 ? (
              <p className="text-sm text-muted-foreground">هشدار فعالی وجود ندارد.</p>
            ) : (
              <ul className="space-y-2">
                {report.warnings.map((w, i) => (
                  <li key={i} className="text-sm text-destructive">
                    {w}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Ideas summary */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Lightbulb className="size-4" aria-hidden="true" />
              خلاصه ایده‌ها
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2">
            <StatCard label="در صندوق" value={formatFa(report.ideas.backlog)} icon={FolderKanban} />
            <StatCard label="آرشیو" value={formatFa(report.ideas.archived)} tone="muted" />
            <StatCard label="امتیازگرفته" value={formatFa(report.ideas.scored)} tone="accent" />
          </CardContent>
        </Card>
      </div>

      <p className="border-t pt-4 text-center text-xs text-muted-foreground">
        سه شاخص اجرا، اعتبارسنجی بازار و مالی مستقل‌اند و هرگز به یک درصد واحد تبدیل نمی‌شوند.
      </p>
    </div>
  );
}
