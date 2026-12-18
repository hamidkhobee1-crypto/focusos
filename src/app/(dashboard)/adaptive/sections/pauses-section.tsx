"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, PauseCircle, PlayCircle, CalendarClock, XCircle } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { api } from "@/components/shared/api-client";
import { formatDateFa } from "@/components/shared/format";
import { Label } from "@/components/ui/label";
import { JalaliDateInput } from "@/components/shared/jalali-date-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  PAUSE_CATEGORY_LABELS,
  PAUSE_KIND_LABELS,
  PAUSE_RESOLUTION_LABELS,
  type PauseCategory,
  type PauseKind,
  type PauseResolution,
} from "@/lib/pause-constants";

/**
 * Wave #80 — «دفتر توقف‌ها» (Pause Intelligence — the Recovery Engine's own
 * page). The product review's differentiator: a pause is never silent and
 * never forgotten. OPEN pauses show reason, category, age and the recorded
 * next action with the three honest resolutions; RESOLVED history shows the
 * real paused duration (computed server-side from the actual timestamps —
 * null while open, never a guess). Every resolution is a real task
 * transition; the engine's own completion rules are never bypassed.
 */

interface PauseRecordDto {
  id: string;
  taskId: string;
  taskTitle: string;
  kind: PauseKind;
  category: PauseCategory;
  reason: string;
  nextAction: string;
  pausedAt: string;
  resolvedAt: string | null;
  resolution: PauseResolution | null;
  pausedMinutes: number | null;
}

interface LedgerDto {
  records: PauseRecordDto[];
  openCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

const STALE_HOURS = 72;

function ageHours(iso: string, now: number): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 3_600_000));
}

export default function PausesPage() {
  const [ledger, setLedger] = React.useState<LedgerDto | null>(null);
  const [filter, setFilter] = React.useState<"OPEN" | "RESOLVED">("OPEN");
  const [loading, setLoading] = React.useState(true);
  const [resolving, setResolving] = React.useState<string | null>(null);
  const [rescheduleFor, setRescheduleFor] = React.useState<PauseRecordDto | null>(null);
  const [rescheduleDate, setRescheduleDate] = React.useState("");

  const load = React.useCallback(async (status: "OPEN" | "RESOLVED") => {
    setLoading(true);
    try {
      const data = await api<LedgerDto>(`/api/pauses?status=${status}`);
      setLedger(data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
      setLedger(null);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load(filter);
  }, [filter, load]);

  const resolve = async (record: PauseRecordDto, resolution: PauseResolution, dueDate?: string) => {
    setResolving(record.id);
    try {
      await api(`/api/pauses/${record.id}/resolve`, {
        method: "POST",
        body: JSON.stringify({ resolution, ...(dueDate ? { dueDate } : {}) }),
      });
      toast.success(
        resolution === "RESUMED"
          ? "وظیفه به حالت در حال اجرا برگشت"
          : resolution === "RESCHEDULED"
            ? "وظیفه زمان‌بندی مجدد شد"
            : "وظیفه با دلیلِ ثبت‌شده لغو شد"
      );
      setRescheduleFor(null);
      setRescheduleDate("");
      await load(filter);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setResolving(null);
    }
  };

  const records = ledger?.records ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="دفتر توقف‌ها"
        description="هر توقف با دلیل و راه ادامه ثبت می‌شود؛ توقف فرسوده یادآوری می‌شود تا هیچ کاری فراموش نماند."
        voiceClip="pauses"
      />

      {/* Honest counts — real rows only */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="پالایهٔ دفتر توقف‌ها">
        {(["OPEN", "RESOLVED"] as const).map((f) => (
          <Button
            key={f}
            variant={filter === f ? "default" : "outline"}
            size="sm"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
          >
            {f === "OPEN" ? `باز (${ledger?.openCount ?? 0})` : "تاریخچهٔ تعیین‌تکلیف‌شده"}
          </Button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : records.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={PauseCircle}
              title={filter === "OPEN" ? "هیچ توقفی باز نیست" : "هنوز تعیین‌تکلیفی ثبت نشده"}
              hint={
                filter === "OPEN"
                  ? "هر توقف وظیفه یا وقفهٔ تمرکز، با دلیل و اقدام بعدی اینجا ثبت می‌شود — پس مسیر بازگشت همیشه روشن است."
                  : "به‌محض تعیین تکلیف توقف‌ها (از سر گرفتن، زمان‌بندی یا لغو)، تاریخچهٔ آن‌ها با مدت واقعی اینجا می‌آید."
              }
              action={
                <Link href="/tasks">
                  <Button variant="outline" size="sm">
                    سراغ وظایف برو
                    <ArrowLeft className="h-4 w-4" aria-hidden />
                  </Button>
                </Link>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {records.map((r) => {
            const stale =
              filter === "OPEN" && r.kind === "TASK_PAUSE" && ageHours(r.pausedAt, Date.now()) >= STALE_HOURS;
            return (
              <Card key={r.id} className={stale ? "border-destructive/50" : undefined}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base leading-relaxed">{r.taskTitle}</CardTitle>
                    <Badge variant="outline">{PAUSE_KIND_LABELS[r.kind]}</Badge>
                    <Badge variant="outline">{PAUSE_CATEGORY_LABELS[r.category]}</Badge>
                    {stale ? (
                      <Badge variant="destructive">
                        توقف فرسوده — {ageHours(r.pausedAt, Date.now())} ساعت
                      </Badge>
                    ) : null}
                  </div>
                  <CardDescription>
                    {filter === "OPEN" ? (
                      <>
                        متوقف از {formatDateFa(r.pausedAt, "Asia/Tehran")} —{" "}
                        {ageHours(r.pausedAt, Date.now())} ساعت
                      </>
                    ) : (
                      <>
                        {r.resolution ? PAUSE_RESOLUTION_LABELS[r.resolution] : ""} —{" "}
                        {r.pausedMinutes !== null
                          ? `${r.pausedMinutes} دقیقه متوقف مانده بود`
                          : "مدت ثبت‌نشده"}
                      </>
                    )}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm leading-relaxed">
                    <span className="font-medium">دلیل: </span>
                    {r.reason}
                  </p>
                  <p className="text-sm leading-relaxed">
                    <span className="font-medium">اقدام بعدی: </span>
                    {r.nextAction}
                  </p>
                  {filter === "OPEN" ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        size="sm"
                        onClick={() => void resolve(r, "RESUMED")}
                        disabled={resolving === r.id}
                      >
                        <PlayCircle className="h-4 w-4" aria-hidden />
                        از سر گرفتن
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setRescheduleFor(r);
                          setRescheduleDate("");
                        }}
                        disabled={resolving === r.id}
                      >
                        <CalendarClock className="h-4 w-4" aria-hidden />
                        زمان‌بندی مجدد
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => void resolve(r, "CANCELLED")}
                        disabled={resolving === r.id}
                      >
                        <XCircle className="h-4 w-4" aria-hidden />
                        لغو با همین دلیل
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={rescheduleFor !== null} onOpenChange={(o) => !o && setRescheduleFor(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>زمان‌بندی مجدد وظیفه</DialogTitle>
            <DialogDescription>
              وظیفه به «انجام‌نشده» برمی‌گردد؛ اگر موعد جدید بدهی، همان روز صادقانه ثبت می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-1">
            <Label htmlFor="reschedule-date">موعد جدید (اختیاری)</Label>
            {/* Decision #64 — the Persian calendar, never a native Gregorian picker. */}
            <JalaliDateInput
              id="reschedule-date"
              value={rescheduleDate}
              onChange={setRescheduleDate}
              mode="day"
              ariaLabel="موعد جدید"
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRescheduleFor(null)}>
              انصراف
            </Button>
            <Button
              onClick={() =>
                rescheduleFor &&
                void resolve(rescheduleFor, "RESCHEDULED", rescheduleDate || undefined)
              }
              disabled={resolving === rescheduleFor?.id}
            >
              ثبت زمان‌بندی
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
