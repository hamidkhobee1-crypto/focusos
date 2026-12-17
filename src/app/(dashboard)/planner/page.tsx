"use client";

/**
 * Planner page — redesigned (decision #28). UX restructure only: every
 * behavior, API route and dialog of the previous design is preserved
 * (generate / manual add / toggle / move-to-tomorrow with mandatory reason /
 * delete / rest day / reflection + voice guides). New structure:
 *   1. «امروز در یک نگاه» hero — done/total, three stat tiles, capacity bar,
 *      rest-day switch integrated,
 *   2. items split into «در انتظار انجام» and «انجام‌شده» groups with
 *      sequence numbers for the pending queue,
 *   3. reflection card, unchanged behavior.
 * Manual-add minute cap aligned with the server schema (5..600).
 */

import * as React from "react";
import {
  CalendarDays,
  CheckCircle2,
  Hourglass,
  ListTodo,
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
import { ActionResourcesBlock } from "@/components/shared/action-resources-block";
import { MemoryAdviceChips } from "@/components/shared/memory-advice-chips";
import { buildFounderStudySuggestions } from "@/modules/execution/action-resources";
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
    if (!Number.isFinite(minutes) || minutes < 5 || minutes > 600) {
      toast.error("زمان برنامه‌ریزی باید بین ۵ تا ۶۰۰ دقیقه باشد.");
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
        <PageHeader title="برنامه روزانه" voiceClip="planner" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const plannedTotal = plan ? plan.items.reduce((sum, it) => sum + it.plannedMinutes, 0) : 0;
  const capacity = plan?.capacityMinutes ?? settings?.dailyCapacityMinutes ?? 0;
  const capacityPercent = capacity > 0 ? Math.min(100, Math.round((plannedTotal / capacity) * 100)) : 0;
  const remaining = Math.max(0, capacity - plannedTotal);
  const sortedItems = plan ? [...plan.items].sort((a, b) => a.order - b.order) : [];
  const doneItems = sortedItems.filter((i) => i.done);
  const pendingItems = sortedItems.filter((i) => !i.done);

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
          {/* ۱) «امروز در یک نگاه» — خلاصهٔ روز در یک کارت */}
          <Card className="py-0">
            <CardContent className="space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">امروز در یک نگاه</p>
                  <p className="text-2xl font-bold leading-8">
                    {sortedItems.length === 0
                      ? "برنامهٔ امروز خالی است"
                      : `${formatFa(doneItems.length)} از ${formatFa(sortedItems.length)} مورد انجام شد`}
                  </p>
                </div>
                <div className="flex items-center gap-3 rounded-xl border bg-muted/40 px-3 py-2.5">
                  <MoonStar className="size-4 text-accent-foreground dark:text-accent" aria-hidden="true" />
                  <Label htmlFor="rest-day-switch" className="text-sm">
                    روز استراحت
                  </Label>
                  <Switch
                    id="rest-day-switch"
                    checked={plan.isRestDay}
                    onCheckedChange={(v) => void toggleRestDay(v)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <div className="rounded-xl border p-3 text-center">
                  <p className="text-[11px] text-muted-foreground">ظرفیت امروز</p>
                  <p className="mt-1 text-sm font-bold sm:text-base">{formatMinutes(capacity)}</p>
                </div>
                <div className="rounded-xl border p-3 text-center">
                  <p className="text-[11px] text-muted-foreground">برنامه‌ریزی‌شده</p>
                  <p className="mt-1 text-sm font-bold sm:text-base">{formatMinutes(plannedTotal)}</p>
                </div>
                <div className="rounded-xl border p-3 text-center">
                  <p className="text-[11px] text-muted-foreground">باقی‌مانده</p>
                  <p className="mt-1 text-sm font-bold sm:text-base">{formatMinutes(remaining)}</p>
                </div>
              </div>

              <div className="space-y-1.5">
                <Progress value={capacityPercent} aria-label="پر بودن ظرفیت روز" />
                <p className="text-xs text-muted-foreground">{formatFa(capacityPercent)}٪ ظرفیت روز پر شده</p>
              </div>

              {plan.isRestDay ? (
                <p className="flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">
                  <MoonStar className="size-4" aria-hidden="true" />
                  امروز روز استراحت است؛ اجرای واقعی لازم نیست.
                </p>
              ) : null}
            </CardContent>
          </Card>

          {/* ۲) اقدام‌های امروز — دو گروه: در انتظار انجام / انجام‌شده */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">اقدام‌های امروز</CardTitle>
              <CardDescription>
                {sortedItems.length === 0
                  ? "فهرست امروز خالی است."
                  : `${formatFa(doneItems.length)} انجام‌شده از ${formatFa(sortedItems.length)} مورد`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {sortedItems.length === 0 ? (
                <EmptyState
                  title="هیچ موردی در برنامه امروز نیست"
                  hint="با «تولید پیشنهاد امروز» یا «افزودن مورد دستی» شروع کنید."
                />
              ) : (
                <div className="space-y-5">
                  {pendingItems.length > 0 ? (
                    <section className="space-y-2">
                      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <ListTodo className="size-3.5" aria-hidden="true" />
                        در انتظار انجام ({formatFa(pendingItems.length)} مورد)
                      </p>
                      <ul className="space-y-2">
                        {pendingItems.map((item, idx) => (
                          <li
                            key={item.id}
                            className="flex items-start gap-3 rounded-xl border px-3 py-3 transition-colors hover:bg-accent/5"
                          >
                            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                              {formatFa(idx + 1)}
                            </span>
                            <Checkbox
                              id={`plan-${item.id}`}
                              className="mt-1.5"
                              checked={item.done}
                              onCheckedChange={(v) => void toggleItem(item, v === true)}
                              aria-label={`علامت‌گذاری ${item.title}`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <label
                                  htmlFor={`plan-${item.id}`}
                                  className="cursor-pointer text-sm font-medium leading-6"
                                >
                                  {item.title}
                                </label>
                                <Badge variant="outline" className="shrink-0 text-[11px]">
                                  {formatMinutes(item.plannedMinutes)}
                                </Badge>
                                {item.source === "USER" ? (
                                  <Badge variant="secondary" className="shrink-0 text-[11px]">دستی</Badge>
                                ) : null}
                              </div>
                              {item.movedReason ? (
                                <p className="mt-1 text-xs text-destructive">دلیل انتقال قبلی: {item.movedReason}</p>
                              ) : null}
                              {/* Decision #64 — reasons + approach + possible resources per action. */}
                              {!item.done ? (
                                <ActionResourcesBlock
                                  title={item.title}
                                  reasons={item.reasons}
                                  approach={item.approach}
                                  resources={item.resources}
                                />
                              ) : null}
                              {/* Wave #83 — real strategy-memory advisory chips (only with real ledger rows). */}
                              {!item.done ? <MemoryAdviceChips memory={item.memory} /> : null}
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
                    </section>
                  ) : null}

                  {doneItems.length > 0 ? (
                    <section className="space-y-2">
                      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        انجام‌شده ({formatFa(doneItems.length)} مورد)
                      </p>
                      <ul className="space-y-2">
                        {doneItems.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-start gap-3 rounded-xl border border-dashed bg-muted/30 px-3 py-2.5 opacity-80"
                          >
                            <CheckCircle2 className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-medium leading-6 text-muted-foreground line-through">
                                  {item.title}
                                </span>
                                <Badge variant="outline" className="shrink-0 text-[11px]">
                                  {formatMinutes(item.plannedMinutes)}
                                </Badge>
                              </div>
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
                    </section>
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>

          {/* ۳) مرور روز */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Hourglass className="size-4 text-primary" aria-hidden="true" />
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
                max={600}
                step={5}
                value={manualMinutes}
                onChange={(e) => setManualMinutes(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">بین ۵ تا ۶۰۰ دقیقه، مضرب ۵.</p>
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
