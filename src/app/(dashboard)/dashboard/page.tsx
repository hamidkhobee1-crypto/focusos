"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FolderKanban,
  Lightbulb,
  ListChecks,
  RefreshCw,
  Sparkles,
  Timer,
  Wallet,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { StatCard } from "@/components/shared/stat-card";
import { PageHeader } from "@/components/shared/page-header";
import { api } from "@/components/shared/api-client";
import { FocusTrendChart, type TrendsDto } from "@/components/shared/trend-charts";
import { extractPlan } from "@/components/shared/plan-utils";
import { useSettings } from "@/components/shared/settings-context";
import { formatFa, formatMinutes } from "@/components/shared/format";
import type { DailyPlan, FocusStateDto, Report } from "@/components/shared/api-types";

interface DashboardData {
  report: Report;
  plan: DailyPlan | null;
  focus: FocusStateDto;
}

function DashboardSkeleton() {
  return (
    <div className="space-y-4">
      <PageHeader title="داشبورد" voiceClip="dashboard" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="pb-2">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-4 w-40" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { settings } = useSettings();
  const [data, setData] = React.useState<DashboardData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [generateBusy, setGenerateBusy] = React.useState(false);
  // Decision #43 — sample-workspace seeding from the empty dashboard.
  const [seedBusy, setSeedBusy] = React.useState(false);
  // Decision #40 — 14-day focus trend for the professional dashboard chart.
  const [trends, setTrends] = React.useState<TrendsDto | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [report, planRaw, focus] = await Promise.all([
        api<Report>("/api/reports/summary"),
        api<unknown>("/api/planner/today"),
        api<FocusStateDto>("/api/focus"),
      ]);
      setData({ report, plan: extractPlan(planRaw), focus });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
    // Additive chart data — its failure never blocks the dashboard.
    void api<TrendsDto>("/api/reports/trends")
      .then((t) => setTrends(t))
      .catch(() => setTrends(null));
  }, [load]);

  const togglePlanItem = async (itemId: string, done: boolean) => {
    try {
      await api(`/api/planner/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ done }),
      });
      setData((prev) =>
        prev && prev.plan
          ? {
              ...prev,
              plan: {
                ...prev.plan,
                items: prev.plan.items.map((it) => (it.id === itemId ? { ...it, done } : it)),
              },
            }
          : prev
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const generatePlan = async () => {
    setGenerateBusy(true);
    try {
      const res = await api<{ plan: DailyPlan | null }>("/api/planner/generate", {
        method: "POST",
        body: JSON.stringify({ replacePending: false }),
      });
      setData((prev) => (prev ? { ...prev, plan: extractPlan(res.plan) } : prev));
      toast.success("پیشنهاد امروز ساخته شد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setGenerateBusy(false);
    }
  };

  // Decision #43 — one call fills the account with the coherent sample
  // workspace, so an empty dashboard still teaches the product.
  const seedDemo = async () => {
    if (seedBusy) return;
    setSeedBusy(true);
    try {
      const res = await api<{ message: string }>("/api/demo/seed", { method: "POST" });
      toast.success(res.message ?? "دادهٔ نمونه بارگذاری شد");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setSeedBusy(false);
    }
  };

  if (loading && !data) {
    return <DashboardSkeleton />;
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <PageHeader title="داشبورد" voiceClip="dashboard" />
        <EmptyState
          icon={AlertTriangle}
          title="دریافت اطلاعات ناموفق بود"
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

  const { report, plan, focus } = data;
  const tz = settings?.timezone ?? report.timezone ?? "Asia/Tehran";
  const currency = settings?.currency ?? "IRR";
  const topItems = plan
    ? plan.items
        .filter((it) => !it.done)
        .sort((a, b) => a.order - b.order)
        .slice(0, 3)
    : [];
  const hasPrimary = report.execution.primaryProject !== null;
  const hasOverdue = report.warnings.some((w) => w.includes("از موعدش گذشته"));
  const hasPlanItems = (plan?.items.length ?? 0) > 0;

  const suggestion = (() => {
    if (!hasPrimary) {
      return { text: "پروژه اصلی انتخاب کنید", href: "/projects", label: "رفتن به پروژه‌ها" };
    }
    if (hasOverdue) {
      return { text: "وظایف عقب‌افتاده را بازبینی کنید", href: "/tasks", label: "بازبینی وظایف" };
    }
    if (!hasPlanItems) {
      return { text: "برنامه امروز را بسازید", href: "/planner", label: "ساخت برنامه" };
    }
    if (focus.session) {
      return { text: "جلسه تمرکز فعال دارید — ادامه دهید", href: "/focus", label: "ادامه تمرکز" };
    }
    return { text: "تمرکز را روی اقدام بعدی شروع کنید", href: "/focus", label: "شروع تمرکز" };
  })();

  return (
    <div className="space-y-6">
      <PageHeader
        title="داشبورد"
        description="نمای کلی اجرای امروز و وضعیت پروژه‌ها"
        voiceClip="dashboard"
        actions={
          <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
            <RefreshCw className="size-4" aria-hidden="true" />
            به‌روزرسانی
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {/* Primary project */}
        <Card className="md:col-span-2 xl:col-span-1">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">پروژه اصلی</CardTitle>
          </CardHeader>
          <CardContent>
            {hasPrimary && report.execution.primaryProject ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/projects/${report.execution.primaryProject.id}`}
                    className="truncate font-medium underline-offset-4 hover:underline"
                  >
                    {report.execution.primaryProject.title}
                  </Link>
                  <StatusBadge status={report.execution.primaryProject.status} />
                </div>
                <Progress value={report.execution.progressPercent} aria-label="پیشرفت پروژه اصلی" />
                <p className="text-sm text-muted-foreground">
                  پیشرفت: {formatFa(report.execution.progressPercent)}٪ — تعداد Milestoneهای باز:{" "}
                  {formatFa(report.execution.milestones.length)}
                </p>
              </div>
            ) : (
              <EmptyState
                icon={FolderKanban}
                title="پروژه‌ی اصلی فعالی ندارید"
                hint="از میان ایده‌های تحلیل‌شده یک پروژه اصلی انتخاب کنید، یا با دادهٔ نمونه محصول را بشناسید."
                action={
                  <div className="flex flex-col items-center gap-2">
                    <Button asChild className="h-11">
                      <Link href="/projects">انتخاب پروژه اصلی</Link>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void seedDemo()}
                      disabled={seedBusy}
                      className="h-9"
                    >
                      <Sparkles className="size-4" aria-hidden="true" />
                      {seedBusy ? "در حال بارگذاری…" : "بارگذاری دادهٔ نمونه"}
                    </Button>
                  </div>
                }
              />
            )}
          </CardContent>
        </Card>

        {/* Top 3 actions today */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">سه اقدام مهم امروز</CardTitle>
          </CardHeader>
          <CardContent>
            {topItems.length > 0 ? (
              <ul className="space-y-3">
                {topItems.map((item) => (
                  <li key={item.id} className="flex items-start gap-2">
                    <Checkbox
                      id={`dash-item-${item.id}`}
                      className="mt-0.5"
                      checked={item.done}
                      onCheckedChange={(v) => void togglePlanItem(item.id, v === true)}
                      aria-label={`علامت‌گذاری ${item.title}`}
                    />
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor={`dash-item-${item.id}`}
                        className="block cursor-pointer text-sm font-medium leading-5"
                      >
                        {item.title}
                      </label>
                      <p className="text-xs text-muted-foreground">{formatMinutes(item.plannedMinutes)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={ListChecks}
                title="برنامه‌ای برای امروز ثبت نشده"
                hint="پیشنهادهای امروز را از وظایف باز تولید کنید."
                action={
                  <Button onClick={() => void generatePlan()} disabled={generateBusy} className="h-11">
                    <Sparkles className="size-4" aria-hidden="true" />
                    تولید پیشنهاد امروز
                  </Button>
                }
              />
            )}
          </CardContent>
        </Card>

        {/* Focus time */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">زمان تمرکز</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <StatCard label="امروز" value={formatMinutes(report.time.focusMinutesToday)} />
              <StatCard label="این هفته" value={formatMinutes(report.time.focusMinutesWeek)} />
            </div>
            {/* Decision #40 — 14-day real focus trend, honest zeros. */}
            {trends ? <FocusTrendChart data={trends.focusDaily} /> : null}
            {focus.session ? (
              <Button asChild variant="secondary" className="h-11 w-full">
                <Link href="/focus">
                  جلسه تمرکز فعال است — ادامه
                  <ArrowLeft className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <Button asChild variant="outline" className="h-11 w-full">
                <Link href="/focus">
                  <Timer className="size-4" aria-hidden="true" />
                  شروع جلسه تمرکز
                </Link>
              </Button>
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
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
                همه‌چیز تحت کنترل است
              </p>
            ) : (
              <ul className="space-y-2">
                {report.warnings.map((w, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Ideas summary */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">ایده‌ها</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <StatCard label="در صندوق" value={formatFa(report.ideas.backlog)} icon={Lightbulb} />
              <StatCard label="تحلیل‌شده" value={formatFa(report.ideas.scored)} tone="accent" />
            </div>
            <Button asChild variant="outline" className="h-11 w-full">
              <Link href="/ideas">مشاهده ایده‌ها</Link>
            </Button>
          </CardContent>
        </Card>

        {/* Validation — omitted entirely while NOT_STARTED */}
        {report.validation.status !== "NOT_STARTED" ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">وضعیت اعتبارسنجی</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                وضعیت فعلی: {report.validation.status === "IN_PROGRESS"
                  ? "در حال اعتبارسنجی"
                  : report.validation.status === "VALIDATED"
                    ? "اعتبارسنجی‌شده"
                    : report.validation.status === "FAILED"
                      ? "اعتبارسنجی ناموفق"
                      : report.validation.status}
              </p>
            </CardContent>
          </Card>
        ) : null}

        {/* Finance — only with real transactions */}
        {report.finance.hasTransactions ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">خلاصه مالی</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3">
              <StatCard
                label="دریافت‌شده"
                value={`${formatFa(report.finance.receivedRevenue)} ${currency}`}
                icon={Wallet}
                tone="primary"
              />
              <StatCard
                label="سود خالص"
                value={`${formatFa(report.finance.netProfit)} ${currency}`}
                icon={Wallet}
                tone={report.finance.netProfit >= 0 ? "primary" : "destructive"}
              />
            </CardContent>
          </Card>
        ) : null}

        {/* Next action suggestion */}
        <Card className="border-primary/40">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">پیشنهاد اقدام بعدی</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm">{suggestion.text}</p>
            <Button asChild className="h-11 w-full">
              <Link href={suggestion.href}>
                {suggestion.label}
                <ArrowLeft className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
