"use client";

import * as React from "react";
import Link from "next/link";
import {
  BarChart3,
  CalendarCheck,
  CalendarClock,
  FileDown,
  FolderKanban,
  GitBranch,
  Lightbulb,
  ListChecks,
  RefreshCw,
  Timer,
  Wallet,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { printFocusOsPdf, textToBullets, textToParagraphs } from "@/lib/print-pdf";
import { PAUSE_CATEGORY_LABELS } from "@/lib/pause-constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { AiInsightButton } from "@/components/shared/ai-insight-button";
import { StatCard } from "@/components/shared/stat-card";
import { api } from "@/components/shared/api-client";
import { FinanceTrendChart, FocusTrendChart, TaskWeeklyChart, type TrendsDto } from "@/components/shared/trend-charts";
import { useSettings } from "@/components/shared/settings-context";
import { currencyLabel, formatDayStringFa, formatFa, formatMinutes } from "@/components/shared/format";
import type { Report, WeeklyReview } from "@/components/shared/api-types";

const EMPTY_WEEK_FORM = {
  builtWhat: "",
  evidenceSummary: "",
  hypothesesConfirmed: "",
  hypothesesRejected: "",
  timeSpentMinutes: "",
  costNotes: "",
  blockers: "",
  nextKeyAction: "",
};

export default function ReportsPage() {
  const { settings } = useSettings();
  const [report, setReport] = React.useState<Report | null>(null);
  const [loading, setLoading] = React.useState(true);
  // Weekly review — one record per week, upserted on save.
  const [reviews, setReviews] = React.useState<WeeklyReview[]>([]);
  const [weekStart, setWeekStart] = React.useState<string>("");
  const [weekForm, setWeekForm] = React.useState({ ...EMPTY_WEEK_FORM });
  const [weekLoading, setWeekLoading] = React.useState(true);
  const [weekSaving, setWeekSaving] = React.useState(false);
  // Decision #40 — professional trend charts (real data, additive on failure).
  const [trends, setTrends] = React.useState<TrendsDto | null>(null);

  const loadReviews = React.useCallback(async () => {
    setWeekLoading(true);
    try {
      const data = await api<{ reviews: WeeklyReview[] }>('/api/weekly-review?limit=12');
      setReviews(Array.isArray(data?.reviews) ? data.reviews : []);
    } catch {
      setReviews([]); // the report itself stays usable…
      // …but the failure is never silent — a fake «empty week» would lie
      // (decision #37 honest-error contract, same as settings).
      toast.error("بارگیری مرورهای هفتگی ناموفق بود — دوباره تلاش کنید");
    } finally {
      setWeekLoading(false);
    }
  }, []);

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
    // Charts are additive — their failure never blocks the report.
    void api<TrendsDto>("/api/reports/trends")
      .then((t) => setTrends(t))
      .catch(() => setTrends(null));
  }, []);

  React.useEffect(() => {
    void load();
    void loadReviews();
  }, [load, loadReviews]);

  // When the report arrives, seed the review form with the current week:
  // an existing record is pre-filled (editing), an empty week starts blank.
  React.useEffect(() => {
    if (!report?.weekStart) return;
    setWeekStart(report.weekStart);
    setWeekLoading(true);
    void (async () => {
      try {
        const data = await api<{ reviews: WeeklyReview[] }>(
          `/api/weekly-review?limit=12`
        );
        const list = Array.isArray(data?.reviews) ? data.reviews : [];
        setReviews(list);
        const current = list.find((r) => r.weekStart === report.weekStart);
        if (current) {
          setWeekForm({
            builtWhat: current.builtWhat,
            evidenceSummary: current.evidenceSummary,
            hypothesesConfirmed: current.hypothesesConfirmed,
            hypothesesRejected: current.hypothesesRejected,
            timeSpentMinutes: current.timeSpentMinutes > 0 ? String(current.timeSpentMinutes) : "",
            costNotes: current.costNotes,
            blockers: current.blockers,
            nextKeyAction: current.nextKeyAction,
          });
        } else {
          setWeekForm({ ...EMPTY_WEEK_FORM });
        }
      } finally {
        setWeekLoading(false);
      }
    })();
  }, [report?.weekStart]);

  const saveWeeklyReview = async () => {
    if (!weekStart || weekSaving) return;
    setWeekSaving(true);
    try {
      const minutes = weekForm.timeSpentMinutes.trim();
      await api<{ review: WeeklyReview }>("/api/weekly-review", {
        method: "POST",
        body: JSON.stringify({
          weekStart,
          builtWhat: weekForm.builtWhat,
          evidenceSummary: weekForm.evidenceSummary,
          hypothesesConfirmed: weekForm.hypothesesConfirmed,
          hypothesesRejected: weekForm.hypothesesRejected,
          timeSpentMinutes: minutes ? Number(minutes) : 0,
          costNotes: weekForm.costNotes,
          blockers: weekForm.blockers,
          nextKeyAction: weekForm.nextKeyAction,
        }),
      });
      toast.success("مرور هفته ذخیره شد — حافظه‌ی تصمیم‌های شما کامل‌تر شد.");
      await loadReviews();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setWeekSaving(false);
    }
  };

  if (loading && !report) {
    return (
      <div className="space-y-4">
        <PageHeader title="گزارش‌ها" voiceClip="reports" />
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

  const currency = settings?.currency ?? "TOMAN"; // wave #85 — Toman, never Rial
  const money = (n: number) => `${formatFa(n)} ${currencyLabel(currency)}`;
  const est = report.time.estimatedMinutes;
  const act = report.time.actualMinutes;
  const timeMax = Math.max(est, act, 1);

  // Decision #43 — «دریافت PDF» for the full report: the same honest numbers
  // the page renders, handed to the browser's own print pipeline (no
  // server-side PDF fabrication). Sections mirror the on-screen cards.
  const exportReportPdf = () => {
    if (!report) return;
    const tz = settings?.timezone ?? report.timezone ?? "Asia/Tehran";
    const exec = report.execution;
    const fin = report.finance;
    const bullets = (items: readonly string[]) =>
      items.length > 0 ? textToBullets(items) : textToParagraphs("موردی ثبت نشده است.");
    printFocusOsPdf("گزارش وضعیت FocusOS", [
      {
        heading: "شاخص اجرا",
        html:
          textToParagraphs(
            `پروژهٔ اصلی: ${exec.primaryProject?.title ?? "انتخاب نشده"} — پیشرفت ${formatFa(exec.progressPercent)}٪`
          ) +
          bullets([
            `وظایف انجام‌شده: ${formatFa(exec.doneTasks)}`,
            `وظایف باز: ${formatFa(exec.openTasks)}`,
            `انجام‌شده این هفته: ${formatFa(exec.doneThisWeek)}`,
            ...exec.milestones.map(
              (m) => `نقطهٔ عطف: ${m.title} — ${m.overdue ? "عقب‌افتاده" : "سر موعد"}`
            ),
          ]),
      },
      {
        heading: "شاخص زمان",
        html: bullets([
          `تمرکز امروز: ${formatMinutes(report.time.focusMinutesToday)}`,
          `تمرکز این هفته: ${formatMinutes(report.time.focusMinutesWeek)}`,
          `زمان تخمینی پروژهٔ اصلی: ${formatMinutes(est)}`,
          `زمان واقعی ثبت‌شده: ${formatMinutes(act)}`,
        ]),
      },
      {
        heading: "شاخص مالی",
        html: fin.hasTransactions
          ? bullets([
              `دریافت‌شده: ${money(fin.receivedRevenue)}`,
              `در انتظار دریافت: ${money(fin.pendingReceivables)}`,
              `هزینهٔ واقعی: ${money(fin.actualExpenses)}`,
              `سود خالص: ${money(fin.netProfit)}`,
            ])
          : textToParagraphs("تراکنش مالی واقعی ثبت نشده است."),
      },
      // Wave #81 — the performance indicator joins the PDF honestly: the
      // rate line appears ONLY when real plan items exist; deltas are
      // absolute numbers, never a growth percentage against zero.
      ...(report.performance
        ? [
            {
              heading: "شاخص عملکرد (این هفته در برابر هفتهٔ قبل)",
              html: bullets([
                `روزهای فعال (تمرکز واقعی): ${formatFa(report.performance.weeklyConsistency.activeDays)} از ${formatFa(report.performance.weeklyConsistency.daysElapsed)} روز سپری‌شده`,
                ...(report.performance.weeklyConsistency.goalMetDays !== null
                  ? [
                      `روزهای رسیده به هدف روزانه: ${formatFa(report.performance.weeklyConsistency.goalMetDays)} (هدف ${formatFa(report.performance.weeklyConsistency.dailyGoalMinutes)} دقیقه)`,
                    ]
                  : []),
                ...(report.performance.planCompletionRate !== null
                  ? [
                      `نرخ تکمیل برنامهٔ روز: ${formatFa(report.performance.planCompletionRate)}٪ (${formatFa(report.performance.planItems.done)} از ${formatFa(report.performance.planItems.planned)} آیتم)`,
                    ]
                  : []),
                `تمرکز: این هفته ${formatMinutes(report.performance.crossPeriod.focusMinutes.thisWeek)} — هفتهٔ قبل ${formatMinutes(report.performance.crossPeriod.focusMinutes.previousWeek)} (اختلاف ${formatFa(report.performance.crossPeriod.focusMinutes.delta)} دقیقه)`,
                `وظایف تکمیل‌شده: این هفته ${formatFa(report.performance.crossPeriod.tasksDone.thisWeek)} — هفتهٔ قبل ${formatFa(report.performance.crossPeriod.tasksDone.previousWeek)} (اختلاف ${formatFa(report.performance.crossPeriod.tasksDone.delta)})`,
                `وقفه‌ها: این هفته ${formatFa(report.performance.crossPeriod.interruptions.thisWeek)} — هفتهٔ قبل ${formatFa(report.performance.crossPeriod.interruptions.previousWeek)} (اختلاف ${formatFa(report.performance.crossPeriod.interruptions.delta)})`,
                ...(() => {
                  const attrs = Object.entries(report.performance.pauseAttribution).filter(([, n]) => n > 0);
                  return attrs.length > 0
                    ? [
                        `توقفات این هفته به تفکیک دلیل: ${attrs
                          .map(([k, n]) => `${PAUSE_CATEGORY_LABELS[k as keyof typeof PAUSE_CATEGORY_LABELS]} ${formatFa(n)}`)
                          .join("، ")}`,
                      ]
                    : [];
                })(),
              ]),
            },
          ]
        : []),
      {
        heading: "ایده‌ها و حافظهٔ تصمیم‌ها",
        html: bullets([
          `ایده‌های در صندوق: ${formatFa(report.ideas.backlog)}`,
          `آرشیو: ${formatFa(report.ideas.archived)}`,
          `امتیازگرفته: ${formatFa(report.ideas.scored)}`,
          `تصمیم‌های باز: ${formatFa(report.decisionMemory?.openCount ?? 0)}`,
          ...(report.decisionMemory?.latestEvaluated ?? []).map(
            (d) => `ارزیابی‌شده: ${d.title} — پیش‌بینی: ${d.expectedOutcome || "ثبت نشده"} / واقعیت: ${d.actualOutcome || "ثبت نشده"}`
          ),
        ]),
      },
      ...(trends
        ? [
            {
              heading: "روندها (دادهٔ ثبت‌شدهٔ واقعی)",
              html: bullets([
                `تمرکز ۱۴ روز اخیر: ${formatMinutes(trends.focusDaily.reduce((s, d) => s + (d.minutes ?? 0), 0))}`,
                `دریافت واقعی ۸ هفتهٔ اخیر: ${money(trends.financeWeekly.reduce((s, w) => s + (w.income ?? 0), 0))}`,
                `هزینهٔ واقعی ۸ هفتهٔ اخیر: ${money(trends.financeWeekly.reduce((s, w) => s + (w.expense ?? 0), 0))}`,
                `وظایف تکمیل‌شدهٔ ۶ هفتهٔ اخیر: ${formatFa(trends.taskWeekly.reduce((s, w) => s + (w.count ?? 0), 0))}`,
              ]),
            },
          ]
        : []),
      {
        heading: "هشدارها",
        html: bullets(report.warnings),
      },
      {
        heading: `مرور هفتهٔ ${formatDayStringFa(report.weekStart ?? report.today, tz)}`,
        html: bullets([
          `چه ساختم: ${weekForm.builtWhat || "ثبت نشده"}`,
          `جمع‌بندی شواهد: ${weekForm.evidenceSummary || "ثبت نشده"}`,
          `فرضیه‌های تأییدشده: ${weekForm.hypothesesConfirmed || "ثبت نشده"}`,
          `فرضیه‌های ردشده: ${weekForm.hypothesesRejected || "ثبت نشده"}`,
          `زمان واقعی: ${weekForm.timeSpentMinutes ? `${weekForm.timeSpentMinutes} دقیقه` : "ثبت نشده"}`,
          `اقدام بعدی: ${weekForm.nextKeyAction || "ثبت نشده"}`,
        ]),
      },
    ]);
    toast.success("پنجرهٔ چاپ باز شد — برای ذخیرهٔ PDF مقصد را «ذخیره به‌صورت PDF» بگذار.");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="گزارش‌ها"
        description={`گزارش تولیدشده برای تاریخ ${formatDayStringFa(report.today, settings?.timezone ?? report.timezone ?? "Asia/Tehran")}`}
        voiceClip="reports"
        actions={
          <>
            <AiInsightButton section="reports" />
            <Button variant="outline" onClick={exportReportPdf} className="h-11">
              <FileDown className="size-4" aria-hidden="true" />
              دریافت PDF
            </Button>
            <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              به‌روزرسانی
            </Button>
          </>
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
              <StatCard
                label="انجام‌شده"
                value={formatFa(report.execution.doneTasks)}
                definition={{
                  formula: "وظایف با وضعیت «انجام‌شده» از کل وظایفِ لغو‌نشدهٔ پروژهٔ اصلی — درصد پیشرفت همین نسبت است، گرد‌شده.",
                  source: "Task (پروژهٔ اصلی، بدون CANCELLED)",
                }}
              />
              <StatCard
                label="باز"
                value={formatFa(report.execution.openTasks)}
                definition={{
                  formula: "وظایف در وضعیت‌های TODO، در‌حال‌انجام، BLOCKED یا REVIEW — هر چیز که هنوز بسته نشده.",
                  source: "Task (وضعیت‌های باز)",
                }}
              />
              <StatCard
                label="این هفته"
                value={formatFa(report.execution.doneThisWeek)}
                definition={{
                  formula: "وظایف بسته‌شدهٔ این هفته (از شنبه) در پروژهٔ اصلی — مبنای مقایسه با هفتهٔ قبل.",
                  source: "Task (completedAt در هفتهٔ جاری)",
                }}
              />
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
              <StatCard
                label="تمرکز امروز"
                value={formatMinutes(report.time.focusMinutesToday)}
                definition={{
                  formula: "مجموع دقیقه‌های ثبت‌شدهٔ واقعی از آغاز روزِ منطقهٔ زمانی شما — فقط جلسات تمرکز، نه حدس.",
                  source: "TimeEntry",
                }}
              />
              <StatCard
                label="تمرکز هفته"
                value={formatMinutes(report.time.focusMinutesWeek)}
                definition={{
                  formula: "مجموع دقیقه‌های واقعی از شنبه تا امروز — مبنای مقایسه با زمان تخمینی پروژهٔ اصلی.",
                  source: "TimeEntry (هفتهٔ شنبه‌آغاز)",
                }}
              />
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
                <StatCard
                  label="دریافت‌شده"
                  value={money(report.finance.receivedRevenue)}
                  definition={{
                    formula: "جمع درآمدهای واقعیِ COMPLETED — پولی که واقعاً به دست شما رسیده؛ تخمینی/بالقوه هرگز اینجا نمی‌آیند.",
                    source: "FinancialTransaction (INCOME + ACTUAL + COMPLETED)",
                  }}
                />
                <StatCard
                  label="در انتظار دریافت"
                  value={money(report.finance.pendingReceivables)}
                  tone="muted"
                  definition={{
                    formula: "درآمدهای واقعی هنوز PENDING — وعده‌های داده‌شده، نه پول.",
                    source: "FinancialTransaction (INCOME + ACTUAL + PENDING)",
                  }}
                />
                <StatCard
                  label="هزینه واقعی"
                  value={money(report.finance.actualExpenses)}
                  tone="destructive"
                  definition={{
                    formula: "جمع هزینه‌های واقعی COMPLETED — فقط هزینه‌هایی که انجام شده‌اند.",
                    source: "FinancialTransaction (EXPENSE + ACTUAL + COMPLETED)",
                  }}
                />
                <StatCard
                  label="سود خالص"
                  value={money(report.finance.netProfit)}
                  tone={report.finance.netProfit >= 0 ? "primary" : "destructive"}
                  definition={{
                    formula: "دریافت‌شده منهای هزینهٔ واقعی — هرگز تخمینی و بالقوه در آن دخالت نمی‌کنند (جدا‌سازی شش‌سویهٔ اکید).",
                    source: "فرمول حساب‌شده در src/modules/finance/calc.ts",
                  }}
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

        {/* Wave #81 — performance indicator: real arithmetic over the user's
            own rows; the plan rate line appears only when real plan items
            exist; cross-period deltas are absolute numbers. Additive — a
            server without the block renders nothing here. */}
        {report.performance ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <BarChart3 className="size-4" aria-hidden="true" />
                شاخص عملکرد
              </CardTitle>
              <CardDescription>ثبات هفتگی، برنامهٔ واقعی و مقایسهٔ دو هفته</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <StatCard
                  label="روزهای فعال"
                  value={`${formatFa(report.performance.weeklyConsistency.activeDays)} از ${formatFa(report.performance.weeklyConsistency.daysElapsed)}`}
                  hint="روزهای با تمرکز ثبت‌شدهٔ واقعی"
                />
                <StatCard
                  label="وظایف تکمیل‌شده"
                  value={formatFa(report.performance.crossPeriod.tasksDone.thisWeek)}
                  tone={report.performance.crossPeriod.tasksDone.delta > 0 ? "primary" : "muted"}
                />
              </div>
              <div className="space-y-2 text-xs">
                {report.performance.planCompletionRate !== null ? (
                  <p className="text-muted-foreground">
                    نرخ تکمیل برنامهٔ روز: {formatFa(report.performance.planCompletionRate)}٪ (
                    {formatFa(report.performance.planItems.done)} از {formatFa(report.performance.planItems.planned)} آیتم این هفته)
                  </p>
                ) : (
                  <p className="text-muted-foreground">
                    هنوز آیتم برنامهٔ روزی این هفته ثبت نشده — نرخ تکمیل فقط وقتی معنا دارد که برنامه‌ای وجود داشته باشد.
                  </p>
                )}
                {report.performance.weeklyConsistency.goalMetDays !== null ? (
                  <p className="text-muted-foreground">
                    روزهای رسیده به هدف روزانه ({formatFa(report.performance.weeklyConsistency.dailyGoalMinutes)} دقیقه):{" "}
                    {formatFa(report.performance.weeklyConsistency.goalMetDays)}
                  </p>
                ) : null}
                <p className="text-muted-foreground">
                  مقایسه با هفتهٔ قبل — تمرکز: {formatMinutes(report.performance.crossPeriod.focusMinutes.previousWeek)} →{" "}
                  {formatMinutes(report.performance.crossPeriod.focusMinutes.thisWeek)} (اختلاف{" "}
                  {report.performance.crossPeriod.focusMinutes.delta > 0 ? "+" : ""}
                  {formatFa(report.performance.crossPeriod.focusMinutes.delta)} دقیقه)؛ وقفه‌ها: {formatFa(report.performance.crossPeriod.interruptions.previousWeek)} →{" "}
                  {formatFa(report.performance.crossPeriod.interruptions.thisWeek)} (اختلاف{" "}
                  {report.performance.crossPeriod.interruptions.delta > 0 ? "+" : ""}
                  {formatFa(report.performance.crossPeriod.interruptions.delta)})
                </p>
                {(() => {
                  const attrs = Object.entries(report.performance.pauseAttribution).filter(([, n]) => n > 0);
                  if (attrs.length === 0) return null;
                  return (
                    <p className="text-muted-foreground">
                      توقفات این هفته به تفکیک دلیل: {" "}
                      {attrs
                        .map(([k, n]) => `${PAUSE_CATEGORY_LABELS[k as keyof typeof PAUSE_CATEGORY_LABELS]} ${formatFa(n)}`)
                        .join("، ")}
                    </p>
                  );
                })()}
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>

      {/* Decision #40 — professional trend charts (real recorded data; zero = real zero). */}
      {trends ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Timer className="size-4" aria-hidden="true" />
                روند تمرکز — ۱۴ روز اخیر
              </CardTitle>
              <CardDescription>دقیقهٔ ثبت‌شدهٔ واقعی هر روز؛ روز بی‌تمرکز صادقانه صفر است.</CardDescription>
            </CardHeader>
            <CardContent>
              <FocusTrendChart data={trends.focusDaily} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Wallet className="size-4" aria-hidden="true" />
                درآمد و هزینه — ۸ هفتهٔ اخیر
              </CardTitle>
              <CardDescription>فقط تراکنش‌های تأییدشده؛ مبالغ تخمینی/بالقوه اینجا نمی‌آیند.</CardDescription>
            </CardHeader>
            <CardContent>
              <FinanceTrendChart data={trends.financeWeekly} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <ListChecks className="size-4" aria-hidden="true" />
                وظایف تکمیل‌شده — ۶ هفتهٔ اخیر
              </CardTitle>
              <CardDescription>روند اتمام کار واقعی به‌تفکیک هفته (شنبه‌محور).</CardDescription>
            </CardHeader>
            <CardContent>
              <TaskWeeklyChart data={trends.taskWeekly} />
            </CardContent>
          </Card>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Milestones */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarClock className="size-4" aria-hidden="true" />
              نقاط عطف باز
            </CardTitle>
          </CardHeader>
          <CardContent>
            {report.execution.milestones.length === 0 ? (
              <p className="text-sm text-muted-foreground">نقطهٔ عطف باز وجود ندارد.</p>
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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Decision memory & learning — prediction vs. reality, honest counts */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <GitBranch className="size-4" aria-hidden="true" />
              حافظه‌ی تصمیم‌ها
            </CardTitle>
            <CardDescription>
              {report.decisionMemory && report.decisionMemory.openCount > 0
                ? `${formatFa(report.decisionMemory.openCount)} تصمیم باز — بعد از ارزیابی، پیش‌بینی ↔ واقعیت را مقایسه کنید.`
                : "تصمیم بازی وجود ندارد؛ هر تصمیم مهم را در «تاریخچه تصمیم‌ها» ثبت کنید."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {report.decisionMemory && report.decisionMemory.latestEvaluated.length > 0 ? (
              <ul className="space-y-3">
                {report.decisionMemory.latestEvaluated.map((d) => (
                  <li key={d.id} className="rounded-lg border p-3 text-sm">
                    <p className="font-medium">{d.title}</p>
                    <p className="mt-1 text-muted-foreground">
                      پیش‌بینی: {d.expectedOutcome || "ثبت نشده"}
                    </p>
                    <p className="text-muted-foreground">
                      واقعیت: {d.actualOutcome || "ثبت نشده"}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                هنوز تصمیمی ارزیابی نشده است؛ پیش‌بینی‌های ارزیابی‌شده این‌جا برای یادگیری نمایش داده می‌شوند.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Weekly review — one honest record per week */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarCheck className="size-4" aria-hidden="true" />
              مرور هفتگی
            </CardTitle>
            <CardDescription>
              {weekStart
                ? `هفته‌ی ${formatDayStringFa(weekStart, settings?.timezone ?? report.timezone ?? "Asia/Tehran")} — ${weekLoading ? "در حال بارگذاری…" : "بازنویسی همین هفته، هفته‌های دیگر را تغییر نمی‌دهد."}`
                : "در حال آماده‌سازی…"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="wr-built">این هفته چه ساختم؟</Label>
                <Textarea
                  id="wr-built"
                  rows={2}
                  value={weekForm.builtWhat}
                  onChange={(e) => setWeekForm((p) => ({ ...p, builtWhat: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wr-evidence">جمع‌بندی شواهد</Label>
                <Textarea
                  id="wr-evidence"
                  rows={2}
                  value={weekForm.evidenceSummary}
                  onChange={(e) => setWeekForm((p) => ({ ...p, evidenceSummary: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wr-conf">فرضیه‌های تأییدشده</Label>
                <Textarea
                  id="wr-conf"
                  rows={2}
                  value={weekForm.hypothesesConfirmed}
                  onChange={(e) => setWeekForm((p) => ({ ...p, hypothesesConfirmed: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wr-rej">فرضیه‌های ردشده</Label>
                <Textarea
                  id="wr-rej"
                  rows={2}
                  value={weekForm.hypothesesRejected}
                  onChange={(e) => setWeekForm((p) => ({ ...p, hypothesesRejected: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wr-minutes">زمان واقعی این هفته (دقیقه)</Label>
                <Input
                  id="wr-minutes"
                  type="number"
                  min={0}
                  max={10080}
                  inputMode="numeric"
                  value={weekForm.timeSpentMinutes}
                  onChange={(e) => setWeekForm((p) => ({ ...p, timeSpentMinutes: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wr-cost">یادداشت هزینه</Label>
                <Input
                  id="wr-cost"
                  value={weekForm.costNotes}
                  onChange={(e) => setWeekForm((p) => ({ ...p, costNotes: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wr-blockers">بازدارنده‌ها</Label>
                <Textarea
                  id="wr-blockers"
                  rows={2}
                  value={weekForm.blockers}
                  onChange={(e) => setWeekForm((p) => ({ ...p, blockers: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wr-next">کلیدواژه‌ی اقدام بعدی</Label>
                <Input
                  id="wr-next"
                  value={weekForm.nextKeyAction}
                  onChange={(e) => setWeekForm((p) => ({ ...p, nextKeyAction: e.target.value }))}
                />
              </div>
            </div>
            <Button onClick={() => void saveWeeklyReview()} disabled={weekSaving || !weekStart} className="h-11">
              {weekSaving ? "در حال ذخیره…" : "ذخیره مرور هفته"}
            </Button>
            {reviews.length > 1 ? (
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs text-muted-foreground">مرورهای قبلی:</p>
                <ul className="max-h-40 space-y-2 overflow-y-auto">
                  {reviews
                    .filter((r) => r.weekStart !== weekStart)
                    .slice(0, 6)
                    .map((r) => (
                      <li key={r.id} className="rounded-md border p-2 text-xs">
                        <span className="font-medium">{formatDayStringFa(r.weekStart, settings?.timezone ?? report.timezone ?? "Asia/Tehran")}</span>
                        {r.builtWhat ? <span className="text-muted-foreground"> — {r.builtWhat.slice(0, 80)}</span> : null}
                      </li>
                    ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <p className="border-t pt-4 text-center text-xs text-muted-foreground">
        سه شاخص اجرا، اعتبارسنجی بازار و مالی مستقل‌اند و هرگز به یک درصد واحد تبدیل نمی‌شوند.
      </p>
    </div>
  );
}
