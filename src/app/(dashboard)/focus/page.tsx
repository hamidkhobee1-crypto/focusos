"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlarmClock, CheckCircle2, Loader2, Play, RefreshCw, Square, Timer, XCircle, XOctagon } from "lucide-react";
import { toast } from "@/lib/toast";
import { Badge } from "@/components/ui/badge";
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
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatCard } from "@/components/shared/stat-card";
import { Pager } from "@/components/shared/pager";
import { api } from "@/components/shared/api-client";
import { formatDateTimeFa, formatFa, formatMinutes, OPEN_TASK_STATUSES } from "@/components/shared/format";
import type {
  FocusRecentSessionDto,
  FocusSessionDto,
  FocusStateDto,
  FocusStatsDto,
  StopFocusResponse,
  Task,
} from "@/components/shared/api-types";

const PLANNED_OPTIONS = [15, 25, 45, 60] as const;

const RING_RADIUS = 54;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function twoFa(n: number): string {
  return new Intl.NumberFormat("fa-IR", { minimumIntegerDigits: 2, useGrouping: false }).format(n);
}

function FocusPageInner() {
  const searchParams = useSearchParams();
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
  const [result, setResult] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [tick, setTick] = React.useState(0);
  const [starting, setStarting] = React.useState(false);
  const [stopping, setStopping] = React.useState(false);
  const [abandonOpen, setAbandonOpen] = React.useState(false);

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

  const abandon = async () => {
    setAbandonOpen(false);
    try {
      await api("/api/focus/abandon", { method: "POST" });
      toast.info("جلسه رها شد و زمانی ثبت نشد");
      setSession(null);
      setTick(0);
      const refreshedFocus = await api<FocusStateDto>("/api/focus");
      setStats(refreshedFocus.stats ?? null);
      setRecent(Array.isArray(refreshedFocus.recent) ? refreshedFocus.recent : []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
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
  const mm = Math.floor(elapsedSeconds / 60);
  const ss = elapsedSeconds % 60;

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
            <div className="flex flex-col items-center gap-4">
              <div className="relative size-40">
                <svg viewBox="0 0 128 128" className="size-40 -rotate-90">
                  <circle
                    cx="64"
                    cy="64"
                    r={RING_RADIUS}
                    fill="none"
                    strokeWidth="10"
                    className="stroke-muted"
                  />
                  <circle
                    cx="64"
                    cy="64"
                    r={RING_RADIUS}
                    fill="none"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={RING_CIRCUMFERENCE * (1 - progress)}
                    className="stroke-primary transition-[stroke-dashoffset] duration-1000 ease-linear"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <p className="text-3xl font-bold tabular-nums">
                    {formatFa(mm)}:{twoFa(ss)}
                  </p>
                  <p className="text-xs text-muted-foreground">از {formatMinutes(session.plannedMinutes)}</p>
                </div>
              </div>
            </div>

            {elapsedSeconds > plannedSeconds ? (
              <p className="flex items-center justify-center gap-1.5 text-sm font-medium text-amber-600">
                <AlarmClock className="size-4" aria-hidden="true" />
                بیشتر از برنامه — {formatFa(Math.floor((elapsedSeconds - plannedSeconds) / 60))} دقیقه گذشته از زمان برنامه‌ریزی‌شده
              </p>
            ) : null}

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
              <Button onClick={() => void stop()} disabled={stopping} className="h-11 flex-1 sm:flex-none">
                {stopping ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Square className="size-4" aria-hidden="true" />}
                پایان و ثبت زمان
              </Button>
              <Button variant="outline" onClick={() => setAbandonOpen(true)} className="h-11">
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
            <CardDescription>وظیفه و طول جلسه را انتخاب کنید.</CardDescription>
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
                    <Select value={plannedMinutes} onValueChange={setPlannedMinutes}>
                      <SelectTrigger id="focus-planned" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PLANNED_OPTIONS.map((m) => (
                          <SelectItem key={m} value={String(m)}>
                            {formatMinutes(m)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <Button onClick={() => void start()} disabled={starting} className="h-12 w-full sm:w-auto sm:px-10">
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

      <ConfirmDialog
        open={abandonOpen}
        onOpenChange={setAbandonOpen}
        title="رها کردن جلسه"
        description="زمان این جلسه ثبت نمی‌شود و جلسه به‌عنوان رهاشده بسته می‌شود."
        confirmLabel="رها کردن"
        destructive
        onConfirm={abandon}
      />
    </div>
  );
}

export default function FocusPage() {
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
