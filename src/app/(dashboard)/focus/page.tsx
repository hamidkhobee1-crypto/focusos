"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2, Play, RefreshCw, Square, XCircle } from "lucide-react";
import { toast } from "sonner";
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
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { api } from "@/components/shared/api-client";
import { formatFa, formatMinutes, OPEN_TASK_STATUSES } from "@/components/shared/format";
import type { FocusSessionDto, FocusStateDto, StopFocusResponse, Task } from "@/components/shared/api-types";

const PLANNED_OPTIONS = [15, 25, 45, 60] as const;

const RING_RADIUS = 54;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function twoFa(n: number): string {
  return new Intl.NumberFormat("fa-IR", { minimumIntegerDigits: 2, useGrouping: false }).format(n);
}

function FocusPageInner() {
  const searchParams = useSearchParams();
  const [session, setSession] = React.useState<FocusSessionDto | null>(null);
  const [tasks, setTasks] = React.useState<Task[]>([]);
  const [loading, setLoading] = React.useState(true);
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
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-40" />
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
          <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
            <RefreshCw className="size-4" aria-hidden="true" />
            به‌روزرسانی
          </Button>
        }
      />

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
    <React.Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <FocusPageInner />
    </React.Suspense>
  );
}
