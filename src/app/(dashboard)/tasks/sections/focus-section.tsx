"use client";

/**
 * Wave #68 — the focus section goes professional (owner request):
 *  «بخش تمرکز حرفه‌ای تر باشد و در کنار ساعت یک ویجت ایجاد کنند و در موبایل
 *   هم حرفه ای تایمر زیبا و کاربردی و واکنش گرا ایجاد کنند و در بخش تنظیمات
 *   قابل تغییر و ویرایش باشد».
 *
 * What changed (everything else — honest history, honest stats, the server
 * round-trip — is the same contract as waves #40/#53):
 *  - THE CLOCK: a bigger responsive ring (size-44 → sm:size-56) with a
 *    gradient stroke; the big digits show the REMAINING time while inside
 *    the plan and switch to the honest elapsed overshoot after it.
 *  - THE WIDGET NEXT TO THE CLOCK («در یک نگاه»): a bordered panel beside
 *    the ring on md+ (stacked under the clock on mobile) with the live
 *    Tehran-time clock, session start (Jalali), progress bar, remaining /
 *    overshoot, and today's focus against the daily goal — every number is
 *    real (stats module), never invented; an unset goal says so honestly.
 *  - SETTINGS-DRIVEN durations: session-length chips come from the account
 *    settings (focusDurations / focusDefaultMinutes — editable in تنظیمات),
 *    parsed through src/lib/focus-prefs.ts with the original [15,25,45,60]
 *    fallback; a corrupted row can never break the page.
 */

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlarmClock,
  CalendarClock,
  CheckCircle2,
  Clock,
  Gauge,
  Hourglass,
  Loader2,
  Play,
  RefreshCw,
  Square,
  Target,
  Timer,
  XCircle,
  XOctagon,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { Badge } from "@/components/ui/badge";
import { SmartFillButton } from "@/components/shared/smart-fill-button";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { AiInsightButton } from "@/components/shared/ai-insight-button";
import { PauseDialog } from "@/components/shared/pause-dialog";
import type { PauseCategory } from "@/lib/pause-constants";
import { StatCard } from "@/components/shared/stat-card";
import { Pager } from "@/components/shared/pager";
import { api } from "@/components/shared/api-client";
import { useSettings } from "@/components/shared/settings-context";
import {
  formatDateTimeFa,
  formatFa,
  formatMinutes,
  OPEN_TASK_STATUSES,
} from "@/components/shared/format";
import {
  parseFocusDailyGoal,
  parseFocusDurations,
  resolveFocusDefaultMinutes,
} from "@/lib/focus-prefs";
import { cn } from "@/lib/utils";
import type {
  FocusRecentSessionDto,
  FocusSessionDto,
  FocusStateDto,
  FocusStatsDto,
  StopFocusResponse,
  Task,
} from "@/components/shared/api-types";

const RING_RADIUS = 54;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
/** Single ring instance on the page — a stable gradient id is safe. */
const RING_GRADIENT_ID = "focus-ring-gradient";

function twoFa(n: number): string {
  return new Intl.NumberFormat("fa-IR", { minimumIntegerDigits: 2, useGrouping: false }).format(n);
}

/** Live wall-clock in the settings timezone (Persian digits, HH:MM:SS). */
function liveClockFa(tz: string, at: Date): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZone: tz,
    }).format(at);
  } catch {
    return new Intl.DateTimeFormat("fa-IR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(at);
  }
}

function FocusPageInner() {
  const searchParams = useSearchParams();
  const { settings } = useSettings();
  const [session, setSession] = React.useState<FocusSessionDto | null>(null);
  const [stats, setStats] = React.useState<FocusStatsDto | null>(null);
  const [recent, setRecent] = React.useState<FocusRecentSessionDto[]>([]);
  const [tasks, setTasks] = React.useState<Task[]>([]);
  const [loading, setLoading] = React.useState(true);
  // Decision #40 — full paginated history (درخواست صریح: «بخش تمرکز هم تاریخچه داشته باشد»).
  const [historyPage, setHistoryPage] = React.useState(1);
  const [history, setHistory] = React.useState<FocusRecentSessionDto[] | null>(null);
  const [historyPager, setHistoryPager] = React.useState<{ page: number; pageSize: number; hasMore: boolean } | null>(null);
  const [selectedTaskId, setSelectedTaskId] = React.useState(searchParams.get("taskId") ?? "");
  const [plannedMinutes, setPlannedMinutes] = React.useState("25");
  // Wave #68 — before the user picks a chip themselves, the account default
  // (تنظیمات تمرکز) wins as soon as it arrives.
  const plannedTouchedRef = React.useRef(false);
  const [result, setResult] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [tick, setTick] = React.useState(0);
  const [starting, setStarting] = React.useState(false);
  const [stopping, setStopping] = React.useState(false);
  const [abandonOpen, setAbandonOpen] = React.useState(false);
  const [abandonBusy, setAbandonBusy] = React.useState(false);

  // Wave #68 — settings-driven durations (editable in تنظیمات، honest fallback).
  const durations = React.useMemo(
    () => parseFocusDurations(settings?.focusDurations),
    [settings?.focusDurations],
  );
  const defaultMinutes = React.useMemo(
    () => resolveFocusDefaultMinutes(durations, settings?.focusDefaultMinutes),
    [durations, settings?.focusDefaultMinutes],
  );
  const dailyGoal = React.useMemo(
    () => parseFocusDailyGoal(settings?.focusDailyGoalMinutes),
    [settings?.focusDailyGoalMinutes],
  );
  const tz = settings?.timezone || "Asia/Tehran";

  React.useEffect(() => {
    if (plannedTouchedRef.current) return;
    setPlannedMinutes(String(defaultMinutes));
  }, [defaultMinutes]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [focusState, allTasks] = await Promise.all([
        api<FocusStateDto>("/api/focus"),
        api<{ tasks: Task[] }>("/api/tasks"),
      ]);
      setSession(focusState.session);
      setStats(focusState.stats ?? null);
      setRecent(Array.isArray(focusState.recent) ? focusState.recent : []);
      setTasks(Array.isArray(allTasks?.tasks) ? allTasks.tasks : []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Decision #40 — fetch a history page (additive; a failure never blocks the page).
  const loadHistory = React.useCallback(async (page: number) => {
    try {
      const res = await api<{ history: { sessions: FocusRecentSessionDto[]; page: number; pageSize: number; hasMore: boolean } | null }>(
        `/api/focus?page=${page}`
      );
      if (res?.history) {
        setHistory(res.history.sessions);
        setHistoryPager({ page: res.history.page, pageSize: res.history.pageSize, hasMore: res.history.hasMore });
        setHistoryPage(res.history.page);
      }
    } catch {
      setHistory(null);
    }
  }, []);

  React.useEffect(() => {
    void loadHistory(historyPage);
  }, [loadHistory, historyPage]);

  const sessionId = session?.id ?? null;
  React.useEffect(() => {
    setTick(0);
    if (!sessionId) return;
    const t = window.setInterval(() => setTick((v) => v + 1), 1000);
    return () => window.clearInterval(t);
  }, [sessionId]);

  const openTasks = tasks.filter((t) =>
    OPEN_TASK_STATUSES.includes(t.status as (typeof OPEN_TASK_STATUSES)[number])
  );

  const start = async () => {
    if (!selectedTaskId) {
      toast.error("اول یک وظیفه انتخاب کنید.");
      return;
    }
    setStarting(true);
    try {
      const res = await api<{ session: FocusSessionDto; resumed: boolean }>("/api/focus/start", {
        method: "POST",
        body: JSON.stringify({ taskId: selectedTaskId, plannedMinutes: Number(plannedMinutes) }),
      });
      setSession(res.session);
      setTick(0);
      setResult("");
      setNotes("");
      toast.success(res.resumed ? "جلسه‌ی قبلی ادامه یافت" : "جلسه تمرکز شروع شد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setStarting(false);
    }
  };

  const stop = async () => {
    if (!session) return;
    setStopping(true);
    try {
      const res = await api<StopFocusResponse>("/api/focus/stop", {
        method: "POST",
        body: JSON.stringify({ result, notes }),
      });
      toast.success(`${formatFa(res.minutes)} دقیقه ثبت شد`);
      setSession(null);
      setTick(0);
      setResult("");
      setNotes("");
      const refreshed = await api<{ tasks: Task[] }>("/api/tasks");
      setTasks(Array.isArray(refreshed?.tasks) ? refreshed.tasks : []);
      const refreshedFocus = await api<FocusStateDto>("/api/focus");
      setStats(refreshedFocus.stats ?? null);
      setRecent(Array.isArray(refreshedFocus.recent) ? refreshedFocus.recent : []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setStopping(false);
    }
  };

  const abandon = async (input: { category: PauseCategory; reason: string; nextAction: string }) => {
    setAbandonBusy(true);
    try {
      await api("/api/focus/abandon", { method: "POST", body: JSON.stringify(input) });
      toast.info("جلسه با ثبت دلیل در دفتر توقف‌ها بسته شد — زمانی ثبت نشد");
      setAbandonOpen(false);
      setSession(null);
      setTick(0);
      const refreshedFocus = await api<FocusStateDto>("/api/focus");
      setStats(refreshedFocus.stats ?? null);
      setRecent(Array.isArray(refreshedFocus.recent) ? refreshedFocus.recent : []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setAbandonBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <PageHeader title="تمرکز" voiceClip="focus" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  const elapsedSeconds = session ? session.elapsedSeconds + tick : 0;
  const plannedSeconds = session ? session.plannedMinutes * 60 : 0;
  const progress =
    session && plannedSeconds > 0 ? Math.min(1, elapsedSeconds / plannedSeconds) : 0;
  const overSeconds = Math.max(0, elapsedSeconds - plannedSeconds);
  const withinPlan = elapsedSeconds <= plannedSeconds;
  const remainingSeconds = Math.max(0, plannedSeconds - elapsedSeconds);
  const progressPercent = Math.round(progress * 100);
  // The widget's live wall clock — re-rendered every second by `tick`.
  const now = new Date();
  const todayMinutes = stats?.todayMinutes ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="تمرکز"
        description="یک وظیفه، یک بازه‌ی زمانی مشخص؛ زمان واقعی روی وظیفه ثبت می‌شود."
        voiceClip="focus"
        actions={
          <>
            <AiInsightButton section="focus" />
            <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              به‌روزرسانی
            </Button>
          </>
        }
      />

      {/* Real focus statistics — same day/week definition as the reports module */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="تمرکز امروز" value={stats ? formatMinutes(stats.todayMinutes) : "—"} icon={Timer} />
        <StatCard label="تمرکز این هفته" value={stats ? formatMinutes(stats.weekMinutes) : "—"} icon={Timer} tone="primary" />
        <StatCard label="جلسات تکمیل‌شدهٔ امروز" value={stats ? formatFa(stats.todayCompletedSessions) : "—"} icon={CheckCircle2} />
        <StatCard
          label="جلسات رهاشدهٔ امروز"
          value={stats ? formatFa(stats.todayAbandonedSessions) : "—"}
          icon={XOctagon}
          tone={stats && stats.todayAbandonedSessions > 0 ? "destructive" : undefined}
        />
      </div>

      {session ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{session.taskTitle}</CardTitle>
            <CardDescription>
              جلسه‌ی فعال — برنامه: {formatMinutes(session.plannedMinutes)}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Wave #68 — the clock and, در کنارش، the glance widget. */}
            <div className="grid gap-6 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center">
              {/* THE CLOCK — responsive, gradient ring, remaining-time digits */}
              <div className="flex flex-col items-center gap-3">
                <div className="relative size-44 sm:size-52 lg:size-56">
                  <svg viewBox="0 0 128 128" className="size-44 -rotate-90 sm:size-52 lg:size-56">
                    <defs>
                      <linearGradient id={RING_GRADIENT_ID} x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" className="[stop-color:var(--color-primary)]" />
                        <stop offset="100%" className="[stop-color:var(--color-primary)]" stopOpacity="0.55" />
                      </linearGradient>
                    </defs>
                    <circle
                      cx="64"
                      cy="64"
                      r={RING_RADIUS}
                      fill="none"
                      strokeWidth="9"
                      className="stroke-muted"
                    />
                    <circle
                      cx="64"
                      cy="64"
                      r={RING_RADIUS}
                      fill="none"
                      strokeWidth="9"
                      strokeLinecap="round"
                      strokeDasharray={RING_CIRCUMFERENCE}
                      strokeDashoffset={RING_CIRCUMFERENCE * (1 - progress)}
                      stroke={`url(#${RING_GRADIENT_ID})`}
                      className="transition-[stroke-dashoffset] duration-1000 ease-linear"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
                    {withinPlan ? (
                      <>
                        <p className="text-4xl font-bold tabular-nums sm:text-5xl">
                          {formatFa(Math.floor(remainingSeconds / 60))}:{twoFa(remainingSeconds % 60)}
                        </p>
                        <p className="text-[11px] font-medium text-muted-foreground">باقی‌مانده</p>
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          گذشته: {formatFa(Math.floor(elapsedSeconds / 60))}:{twoFa(elapsedSeconds % 60)}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-4xl font-bold tabular-nums text-amber-600 sm:text-5xl">
                          {formatFa(Math.floor(elapsedSeconds / 60))}:{twoFa(elapsedSeconds % 60)}
                        </p>
                        <p className="text-[11px] font-medium text-amber-600">گذشته از برنامه</p>
                      </>
                    )}
                  </div>
                </div>
                {overSeconds > 0 ? (
                  <p className="flex items-center justify-center gap-1.5 text-center text-sm font-medium text-amber-600">
                    <AlarmClock className="size-4 shrink-0" aria-hidden="true" />
                    {formatFa(Math.floor(overSeconds / 60))} دقیقه گذشته از زمان برنامه‌ریزی‌شده
                  </p>
                ) : null}
              </div>

              {/* THE WIDGET — در کنار ساعت («در یک نگاه») */}
              <div
                className="rounded-xl border bg-muted/30 p-4 sm:p-5"
                aria-label="جلسه در یک نگاه"
              >
                <div className="flex items-center justify-between gap-3 border-b pb-2.5">
                  <p className="flex items-center gap-1.5 text-sm font-semibold">
                    <Gauge className="size-4 text-primary" aria-hidden="true" />
                    جلسه در یک نگاه
                  </p>
                  <p
                    className="flex items-center gap-1.5 text-sm font-medium tabular-nums text-muted-foreground"
                    title="ساعت اکنون"
                  >
                    <Clock className="size-3.5" aria-hidden="true" />
                    {liveClockFa(tz, now)}
                  </p>
                </div>
                <dl className="mt-3 grid gap-x-6 gap-y-3.5 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <CalendarClock className="size-3.5" aria-hidden="true" />
                      شروع جلسه
                    </dt>
                    <dd className="text-sm font-medium">{formatDateTimeFa(session.startedAt, tz)}</dd>
                  </div>
                  <div className="space-y-1.5">
                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Hourglass className="size-3.5" aria-hidden="true" />
                      {withinPlan ? "زمان باقی‌مانده" : "اضافه‌کاری"}
                    </dt>
                    <dd className={cn("text-sm font-medium tabular-nums", !withinPlan && "text-amber-600")}>
                      {withinPlan
                        ? `${formatFa(Math.floor(remainingSeconds / 60))}:${twoFa(remainingSeconds % 60)} از ${formatMinutes(session.plannedMinutes)}`
                        : `+${formatFa(Math.floor(overSeconds / 60))} دقیقه`}
                    </dd>
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <dt className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <Gauge className="size-3.5" aria-hidden="true" />
                        پیشرفت جلسه
                      </span>
                      <span className="font-medium tabular-nums text-foreground">{formatFa(progressPercent)}٪</span>
                    </dt>
                    <dd>
                      <Progress value={progressPercent} aria-label="پیشرفت جلسه تمرکز" />
                    </dd>
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Target className="size-3.5" aria-hidden="true" />
                      تمرکز امروز
                      {dailyGoal > 0 ? (
                        <span className="tabular-nums">— هدف: {formatMinutes(dailyGoal)}</span>
                      ) : null}
                    </dt>
                    <dd className="space-y-1.5">
                      <p className="text-sm font-medium tabular-nums">{formatMinutes(todayMinutes)}</p>
                      {dailyGoal > 0 ? (
                        <Progress
                          value={Math.min(100, Math.round((todayMinutes / dailyGoal) * 100))}
                          aria-label="پیشرفت هدف روزانهٔ تمرکز"
                        />
                      ) : (
                        <Link
                          href="/settings"
                          className="text-xs text-muted-foreground underline-offset-2 hover:underline"
                        >
                          هدف روزانه تنظیم نشده — از تنظیمات تمرکز فعال کنید
                        </Link>
                      )}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Wave #78 — «در بخش تمرکز کلید هوشمند پر کردن هم داشته باشد»:
                the same honest draft DNA as every other creation form — the
                model sees ONLY the real session facts (task + durations) and
                can never claim an outcome it does not know; every field
                stays editable. */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                نتیجه و یادداشت را می‌توانی با پیشنهاد هوشمند از دادهٔ واقعی همین جلسه شروع کنی — قابل ویرایش.
              </p>
              <SmartFillButton
                kind="focus-session"
                label="دریافت هوشمند نتیجهٔ جلسه"
                onApply={(fields) => {
                  if (typeof fields.result === "string" && fields.result.trim()) {
                    setResult(fields.result);
                  }
                  if (typeof fields.notes === "string") {
                    setNotes(fields.notes);
                  }
                }}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="focus-result">نتیجه‌ی جلسه</Label>
                <Textarea
                  id="focus-result"
                  value={result}
                  onChange={(e) => setResult(e.target.value)}
                  rows={2}
                  placeholder="چه پیشرفت مشخصی حاصل شد؟"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="focus-notes">یادداشت‌ها</Label>
                <Textarea
                  id="focus-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  placeholder="نکات، موانع یا ایده‌های حین کار..."
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void stop()} disabled={stopping} className="h-12 w-full sm:h-11 sm:w-auto sm:px-10">
                {stopping ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Square className="size-4" aria-hidden="true" />}
                پایان و ثبت زمان
              </Button>
              <Button variant="outline" onClick={() => setAbandonOpen(true)} className="h-12 w-full sm:h-11 sm:w-auto">
                <XCircle className="size-4" aria-hidden="true" />
                رها کردن جلسه
              </Button>
            </div>

            <p className="text-xs text-muted-foreground">
              وضعیت جلسه در سرور ذخیره می‌شود؛ با رفرش صفحه ادامه می‌یابد.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">جلسه جدید</CardTitle>
            <CardDescription>وظیفه و طول جلسه را انتخاب کنید — طول‌ها از تنظیمات تمرکز می‌آیند.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {openTasks.length === 0 ? (
              <EmptyState
                title="وظیفه‌ی بازی برای تمرکز وجود ندارد"
                hint="وظایف با وضعیت انجام‌نشده، در حال انجام یا در بازبینی اینجا ظاهر می‌شوند."
                action={
                  <Button asChild variant="outline" className="h-11">
                    <Link href="/tasks">رفتن به وظایف</Link>
                  </Button>
                }
              />
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="focus-task">وظیفه</Label>
                    <Select value={selectedTaskId} onValueChange={setSelectedTaskId}>
                      <SelectTrigger id="focus-task" className="w-full">
                        <SelectValue placeholder="انتخاب وظیفه‌ی باز" />
                      </SelectTrigger>
                      <SelectContent>
                        {openTasks.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="focus-planned">طول جلسه</Label>
                    {/* Wave #68 — chips instead of a select: the professional
                        timer look; options come from تنظیمات (5–240 enforced
                        on both ends). */}
                    <div
                      id="focus-planned"
                      role="group"
                      aria-label="طول جلسه"
                      className="flex flex-wrap gap-2"
                    >
                      {durations.map((m) => {
                        const active = plannedMinutes === String(m);
                        return (
                          <Button
                            key={m}
                            type="button"
                            variant={active ? "default" : "outline"}
                            size="sm"
                            className="h-10 min-w-16 rounded-full px-4 tabular-nums"
                            aria-pressed={active}
                            onClick={() => {
                              plannedTouchedRef.current = true;
                              setPlannedMinutes(String(m));
                            }}
                          >
                            {formatMinutes(m)}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <Button onClick={() => void start()} disabled={starting} className="h-12 w-full sm:h-12 sm:w-auto sm:px-10">
                  {starting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
                  شروع جلسه
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Recent sessions — real history; abandoned sessions never show time */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">جلسات اخیر</CardTitle>
          <CardDescription>
            هشت جلسهٔ آخر با زمان واقعی ثبت‌شده؛ جلسه‌های رهاشده هیچ زمانی ندارند و صادقانه «ثبت نشد» می‌خورند.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <EmptyState
              icon={Timer}
              title="هنوز جلسه‌ای ثبت نشده است"
              hint="اولین جلسهٔ تمرکز را شروع کنید تا زمان واقعی و نتیجهٔ آن اینجا دیده شود."
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>شروع</TableHead>
                    <TableHead>وظیفه</TableHead>
                    <TableHead>برنامه</TableHead>
                    <TableHead>زمان واقعی</TableHead>
                    <TableHead>وضعیت</TableHead>
                    <TableHead>نتیجه</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recent.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="whitespace-nowrap text-xs">
                        {formatDateTimeFa(s.startedAt, "Asia/Tehran")}
                      </TableCell>
                      <TableCell className="max-w-44 truncate text-xs">{s.taskTitle}</TableCell>
                      <TableCell className="text-xs">{formatMinutes(s.plannedMinutes)}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs font-medium">
                        {s.status === "COMPLETED" && s.minutes !== null
                          ? formatMinutes(s.minutes)
                          : s.status === "ACTIVE"
                            ? "در حال اجرا"
                            : "ثبت نشد"}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            s.status === "COMPLETED"
                              ? "secondary"
                              : s.status === "ABANDONED"
                                ? "outline"
                                : "default"
                          }
                        >
                          {s.status === "COMPLETED" ? "تکمیل‌شده" : s.status === "ABANDONED" ? "رهاشده" : "فعال"}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-52 truncate text-xs">{s.result || "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Decision #40 — full paginated history (every session, not just the last 8). */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">تاریخچهٔ جلسات</CardTitle>
          <CardDescription>
            همهٔ جلسات ثبت‌شده، صفحه‌به‌صفحه؛ جلسه‌های رهاشده صادقانه «ثبت نشد» می‌خورند و هیچ زمانی ندارند.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {history === null ? (
            <EmptyState
              icon={Timer}
              title="تاریخچه در دسترس نیست"
              hint="دوباره تلاش کنید — تاریخچه وقتی ساخته می‌شود که جلسات ثبت شده باشند."
            />
          ) : history.length === 0 ? (
            <EmptyState
              icon={Timer}
              title="هنوز جلسه‌ای ثبت نشده است"
              hint="اولین جلسهٔ تمرکز را شروع کنید تا زمان واقعی و نتیجهٔ آن اینجا دیده شود."
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>شروع</TableHead>
                    <TableHead>وظیفه</TableHead>
                    <TableHead>برنامه</TableHead>
                    <TableHead>زمان واقعی</TableHead>
                    <TableHead>وضعیت</TableHead>
                    <TableHead>نتیجه</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="whitespace-nowrap text-xs">
                        {formatDateTimeFa(s.startedAt, "Asia/Tehran")}
                      </TableCell>
                      <TableCell className="max-w-44 truncate text-xs">{s.taskTitle}</TableCell>
                      <TableCell className="text-xs">{formatMinutes(s.plannedMinutes)}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs font-medium">
                        {s.status === "COMPLETED" && s.minutes !== null
                          ? formatMinutes(s.minutes)
                          : s.status === "ACTIVE"
                            ? "در حال اجرا"
                            : "ثبت نشد"}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            s.status === "COMPLETED"
                              ? "secondary"
                              : s.status === "ABANDONED"
                                ? "outline"
                                : "default"
                          }
                        >
                          {s.status === "COMPLETED" ? "تکمیل‌شده" : s.status === "ABANDONED" ? "رهاشده" : "فعال"}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-52 truncate text-xs">{s.result || "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {historyPager && (history?.length ?? 0) > 0 ? (
            <div className="mt-3">
              <Pager
                info={{ page: historyPager.page, pageSize: historyPager.pageSize, hasMore: historyPager.hasMore }}
                onPage={(p) => void loadHistory(p)}
                disabled={false}
              />
            </div>
          ) : null}
        </CardContent>
      </Card>

      <PauseDialog
        open={abandonOpen}
        onOpenChange={setAbandonOpen}
        title="توقف جلسه با ثبت دلیل"
        description="زمان این جلسه ثبت نمی‌شود و جلسه رهاشده بسته می‌شود — اما توقف بی‌دلیل نیست: دلیل، دسته‌بندی و راه ادامه در دفتر توقف‌ها می‌ماند تا مسیر بازگشت گم نشود."
        confirmLabel="ثبت توقف در دفتر"
        busy={abandonBusy}
        onSubmit={abandon}
      />
    </div>
  );
}

/**
 * Wave #90 — «ادغام ایده تا اجرا»: /focus merged into /tasks as the
 * «تمرکز» tab (owner request: the execution group still showed too many
 * sub-items). Same client body, same honest stats — the tab keeps its own
 * PageHeader, voice guide and real data.
 */
export default function FocusSection() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-4">
          <PageHeader title="تمرکز" voiceClip="focus" />
          <Skeleton className="h-96 w-full" />
        </div>
      }
    >
      <FocusPageInner />
    </React.Suspense>
  );
}
