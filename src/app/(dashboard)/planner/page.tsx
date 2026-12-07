"use client";

import * as React from "react";
import {
  CalendarDays,
  CheckCircle2,
  Loader2,
  MoonStar,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Undo2,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { VoiceGuide } from "@/components/shared/voice-guide";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { api } from "@/components/shared/api-client";
import { extractPlan } from "@/components/shared/plan-utils";
import { useSettings } from "@/components/shared/settings-context";
import { formatDayStringFa, formatFa, formatMinutes } from "@/components/shared/format";
import type { DailyPlan, GeneratePlanResponse, PlanItem } from "@/components/shared/api-types";

export default function PlannerPage() {
  const { settings } = useSettings();
  const tz = settings?.timezone ?? "Asia/Tehran";
  const [plan, setPlan] = React.useState<DailyPlan | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [generateBusy, setGenerateBusy] = React.useState(false);
  const [generateConfirmOpen, setGenerateConfirmOpen] = React.useState(false);
  const [manualOpen, setManualOpen] = React.useState(false);
  const [manualTitle, setManualTitle] = React.useState("");
  const [manualMinutes, setManualMinutes] = React.useState("30");
  const [moveTarget, setMoveTarget] = React.useState<PlanItem | null>(null);
  const [moveReason, setMoveReason] = React.useState("");
  const [deleteTarget, setDeleteTarget] = React.useState<PlanItem | null>(null);
  const [reflection, setReflection] = React.useState("");
  const [reflectionBusy, setReflectionBusy] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<unknown>("/api/planner/today");
      const p = extractPlan(data);
      setPlan(p);
      if (p) setReflection(p.reflection);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const generate = async (replacePending: boolean) => {
    setGenerateBusy(true);
    try {
      const res = await api<GeneratePlanResponse>("/api/planner/generate", {
        method: "POST",
        body: JSON.stringify({ replacePending }),
      });
      const p = extractPlan(res.plan);
      setPlan(p);
      if (p) setReflection(p.reflection);
      toast.success("پیشنهاد امروز ساخته شد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setGenerateBusy(false);
    }
  };

  const addManualItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim()) {
      toast.error("عنوان مورد الزامی است.");
      return;
    }
    const minutes = Number(manualMinutes);
    if (!Number.isFinite(minutes) || minutes < 5 || minutes > 720) {
      toast.error("زمان برنامه‌ریزی باید بین ۵ تا ۷۲۰ دقیقه باشد.");
      return;
    }
    setBusy(true);
    try {
      await api("/api/planner/items", {
        method: "POST",
        body: JSON.stringify({ title: manualTitle.trim(), plannedMinutes: Math.round(minutes) }),
      });
      setManualOpen(false);
      setManualTitle("");
      setManualMinutes("30");
      toast.success("مورد دستی اضافه شد");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  const toggleItem = async (item: PlanItem, done: boolean) => {
    try {
      await api(`/api/planner/items/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ done }),
      });
      setPlan((prev) =>
        prev ? { ...prev, items: prev.items.map((it) => (it.id === item.id ? { ...it, done } : it)) } : prev
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const moveItem = async () => {
    if (!moveTarget) return;
    if (!moveReason.trim()) {
      toast.error("ثبت دلیل انتقال الزامی است.");
      return;
    }
    setBusy(true);
    try {
      await api(`/api/planner/items/${moveTarget.id}/move`, {
        method: "POST",
        body: JSON.stringify({ reason: moveReason.trim() }),
      });
      toast.success("مورد به فردا منتقل شد");
      setMoveTarget(null);
      setMoveReason("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  const deleteItem = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    await api(`/api/planner/items/${id}`, { method: "DELETE" });
    toast.success("مورد حذف شد");
    await load();
  };

  const toggleRestDay = async (isRestDay: boolean) => {
    try {
      await api("/api/planner/rest-day", { method: "POST", body: JSON.stringify({ isRestDay }) });
      setPlan((prev) => (prev ? { ...prev, isRestDay } : prev));
      toast.success(isRestDay ? "امروز به‌عنوان روز استراحت ثبت شد" : "روز استراحت لغو شد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const saveReflection = async () => {
    setReflectionBusy(true);
    try {
      await api("/api/planner/reflection", {
        method: "POST",
        body: JSON.stringify({ reflection }),
      });
      toast.success("مرور روز ذخیره شد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setReflectionBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const plannedTotal = plan ? plan.items.reduce((sum, it) => sum + it.plannedMinutes, 0) : 0;
  const capacity = plan?.capacityMinutes ?? settings?.dailyCapacityMinutes ?? 0;
  const capacityPercent = capacity > 0 ? Math.min(100, Math.round((plannedTotal / capacity) * 100)) : 0;
  const sortedItems = plan ? [...plan.items].sort((a, b) => a.order - b.order) : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="برنامه روزانه"
        description={plan ? formatDayStringFa(plan.date, tz) : "برنامه امروز ساخته نشده است."}
        voiceClip="planner"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              به‌روزرسانی
            </Button>
            <Button onClick={() => setGenerateConfirmOpen(true)} disabled={generateBusy} className="h-11">
              {generateBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Sparkles className="size-4" aria-hidden="true" />}
              تولید پیشنهاد امروز
            </Button>
            <Button variant="outline" onClick={() => setManualOpen(true)} disabled={!plan} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              افزودن مورد دستی
            </Button>
          </div>
        }
      />

      {!plan ? (
        <EmptyState
          icon={CalendarDays}
          title="برنامه‌ای برای امروز ساخته نشده"
          hint="سیستم از وظایف باز، معیار پذیرش و زمان تخمینی، پیشنهاد روز می‌سازد."
          action={
            <Button onClick={() => void generate(false)} disabled={generateBusy} className="h-11">
              <Sparkles className="size-4" aria-hidden="true" />
              تولید پیشنهاد امروز
            </Button>
          }
        />
      ) : (
        <>
          {/* Capacity + rest day */}
          <Card className="py-0">
            <CardContent className="space-y-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-medium">
                    ظرفیت امروز: {formatMinutes(capacity)} — برنامه‌ریزی‌شده: {formatMinutes(plannedTotal)}
                  </p>
                  <Progress value={capacityPercent} aria-label="پر بودن ظرفیت روز" />
                  <p className="text-xs text-muted-foreground">{formatFa(capacityPercent)}٪ ظرفیت پر شده</p>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    id="rest-day-switch"
                    checked={plan.isRestDay}
                    onCheckedChange={(v) => void toggleRestDay(v)}
                  />
                  <Label htmlFor="rest-day-switch" className="text-sm">
                    پایان روز استراحت
                  </Label>
                </div>
              </div>
              {plan.isRestDay ? (
                <p className="flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">
                  <MoonStar className="size-4" aria-hidden="true" />
                  امروز روز استراحت است؛ اجرای واقعی لازم نیست.
                </p>
              ) : null}
            </CardContent>
          </Card>

          {/* Items */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">موارد امروز</CardTitle>
              <CardDescription>
                {sortedItems.length === 0
                  ? "فهرست امروز خالی است."
                  : `${formatFa(sortedItems.filter((i) => i.done).length)} از ${formatFa(sortedItems.length)} مورد انجام شده`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {sortedItems.length === 0 ? (
                <EmptyState
                  title="هیچ موردی در برنامه امروز نیست"
                  hint="با «تولید پیشنهاد امروز» یا «افزودن مورد دستی» شروع کنید."
                />
              ) : (
                <ul className="space-y-2">
                  {sortedItems.map((item, idx) => (
                    <li
                      key={item.id}
                      className="flex items-start gap-3 rounded-lg border px-3 py-2.5"
                    >
                      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">
                        {formatFa(idx + 1)}
                      </span>
                      <Checkbox
                        id={`plan-${item.id}`}
                        className="mt-1"
                        checked={item.done}
                        onCheckedChange={(v) => void toggleItem(item, v === true)}
                        aria-label={`علامت‌گذاری ${item.title}`}
                      />
                      <div className="min-w-0 flex-1">
                        <label
                          htmlFor={`plan-${item.id}`}
                          className={`block cursor-pointer text-sm font-medium ${item.done ? "text-muted-foreground line-through" : ""}`}
                        >
                          {item.title}
                        </label>
                        <p className="text-xs text-muted-foreground">{formatMinutes(item.plannedMinutes)}</p>
                        {item.movedReason ? (
                          <p className="mt-1 text-xs text-destructive">دلیل انتقال قبلی: {item.movedReason}</p>
                        ) : null}
                        {item.source === "USER" ? <Badge variant="outline" className="mt-1">دستی</Badge> : null}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setMoveTarget(item);
                            setMoveReason("");
                          }}
                          aria-label={`انتقال ${item.title} به فردا`}
                          title="انتقال به فردا"
                        >
                          <Undo2 className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          onClick={() => setDeleteTarget(item)}
                          aria-label={`حذف ${item.title}`}
                          title="حذف مورد"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Reflection */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
                مرور روز
              </CardTitle>
              <CardDescription>امروز چه چیزی جواب داد و چه چیزی نه؟</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                value={reflection}
                onChange={(e) => setReflection(e.target.value)}
                rows={3}
                placeholder="مرور صادقانه‌ی امروز..."
                aria-label="مرور روز"
              />
              <Button onClick={() => void saveReflection()} disabled={reflectionBusy} className="h-11">
                {reflectionBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
                ذخیره مرور
              </Button>
            </CardContent>
          </Card>
        </>
      )}

      {/* Generate confirmation */}
      <ConfirmDialog
        open={generateConfirmOpen}
        onOpenChange={setGenerateConfirmOpen}
        title="تولید پیشنهاد امروز"
        description="موارد سیستمیِ انجام‌نشده‌ی امروز حذف و با پیشنهادهای تازه جایگزین می‌شوند. موارد دستی حفظ می‌شوند. ادامه می‌دهید؟"
        confirmLabel="تولید پیشنهاد"
        onConfirm={() => generate(true)}
      />

      {/* Manual item dialog */}
      <Dialog open={manualOpen} onOpenChange={setManualOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              افزودن مورد دستی
              <VoiceGuide clip="planner-form" compact />
            </DialogTitle>
            <DialogDescription>موردی خارج از پیشنهادهای سیستم به برنامه امروز اضافه کنید.</DialogDescription>
          </DialogHeader>
          <form onSubmit={addManualItem} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="manual-title">عنوان</Label>
              <Input
                id="manual-title"
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="manual-minutes">زمان برنامه‌ریزی‌شده (دقیقه)</Label>
              <Input
                id="manual-minutes"
                type="number"
                min={5}
                max={720}
                step={5}
                value={manualMinutes}
                onChange={(e) => setManualMinutes(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setManualOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" disabled={busy} className="h-11">
                افزودن
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Move-to-tomorrow dialog */}
      <Dialog open={moveTarget !== null} onOpenChange={(open) => !open && setMoveTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              انتقال به فردا
              <VoiceGuide clip="planner-form" compact />
            </DialogTitle>
            <DialogDescription>
              ثبت دلیل انتقال الزامی است تا الگوی بهانه‌ها پیدا شود.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="move-reason">دلیل انتقال</Label>
            <Textarea
              id="move-reason"
              value={moveReason}
              onChange={(e) => setMoveReason(e.target.value)}
              rows={2}
              placeholder="چرا این مورد امروز انجام نشد؟"
            />
          </div>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setMoveTarget(null);
                setMoveReason("");
              }}
            >
              انصراف
            </Button>
            <Button onClick={() => void moveItem()} disabled={busy} className="h-11">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Undo2 className="size-4" aria-hidden="true" />}
              انتقال به فردا
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete item confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="حذف مورد برنامه"
        description={`مورد «${deleteTarget?.title ?? ""}» از برنامه امروز حذف می‌شود.`}
        confirmLabel="حذف"
        destructive
        onConfirm={deleteItem}
      />
    </div>
  );
}
