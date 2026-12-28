"use client";

// بازنگری هفتگی — صفحهٔ مستقل (فاز B).
// یک رکورد صادقانه به‌ازای هر هفته؛ ذخیرهٔ مجدد همان هفته جایگزین کامل همان
// هفته می‌شود (هفته‌های دیگر دست‌نخورده می‌مانند). هیچ چیز خودکار پر نمی‌شود.

import * as React from "react";
import { CalendarCheck, ClipboardEdit, RefreshCw, Save } from "lucide-react";
import { toast } from "@/lib/toast";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { REVIEW_DECISION_LABELS } from "@/lib/adaptive-constants";
import type { WeeklyLearningReport } from "@/components/shared/api-types";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { AiInsightButton } from "@/components/shared/ai-insight-button";
import { SmartFillButton } from "@/components/shared/smart-fill-button";
import { EmptyState } from "@/components/shared/empty-state";
import { api } from "@/components/shared/api-client";
import { useSettings } from "@/components/shared/settings-context";
import { formatDayStringFa } from "@/components/shared/format";
import { CompletionDefenseAgendaCard } from "@/components/shared/completion-defense-agenda-card";
import type { CompletionRegisterState } from "@/components/shared/completion-register-card";
import type { CompletionRegister } from "@/modules/completion/guardian";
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

function reviewToForm(r: WeeklyReview) {
  return {
    builtWhat: r.builtWhat,
    evidenceSummary: r.evidenceSummary,
    hypothesesConfirmed: r.hypothesesConfirmed,
    hypothesesRejected: r.hypothesesRejected,
    timeSpentMinutes: r.timeSpentMinutes > 0 ? String(r.timeSpentMinutes) : "",
    costNotes: r.costNotes,
    blockers: r.blockers,
    nextKeyAction: r.nextKeyAction,
  };
}

export default function WeeklyReviewPage() {
  const { settings } = useSettings();
  const tz = settings?.timezone ?? "Asia/Tehran";
  const [currentWeekStart, setCurrentWeekStart] = React.useState("");
  const [selectedWeek, setSelectedWeek] = React.useState("");
  const [reviews, setReviews] = React.useState<WeeklyReview[]>([]);
  const [form, setForm] = React.useState({ ...EMPTY_WEEK_FORM });
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  // Wave #83 — the learning section: one honest, advisory read of the REAL
  // StrategyAttempt ledger for the SELECTED week. A failed read leaves the
  // section absent — never a fabricated week.
  const [learning, setLearning] = React.useState<WeeklyLearningReport | null>(null);
  // P2 wave 0.36.0 — the defense agenda: the completion register (the SAME
  // derived register the dashboard shows, fetched from the SAME endpoint)
  // joins the weekly defense session. "NOW"-derived, not week-scoped.
  const [registerData, setRegisterData] = React.useState<CompletionRegister | null>(null);
  const [registerState, setRegisterState] = React.useState<CompletionRegisterState>("loading");

  const loadRegister = React.useCallback(async () => {
    setRegisterState("loading");
    try {
      setRegisterData(await api<CompletionRegister>("/api/completion/register"));
      setRegisterState("ready");
    } catch {
      // honest absence — never a fabricated agenda
      setRegisterData(null);
      setRegisterState("error");
    }
  }, []);

  const loadLearning = React.useCallback(async (week: string) => {
    if (!week) {
      setLearning(null);
      return;
    }
    try {
      setLearning(
        await api<WeeklyLearningReport>(`/api/weekly-review/learning?weekStart=${encodeURIComponent(week)}`)
      );
    } catch {
      setLearning(null);
    }
  }, []);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [summary, list] = await Promise.all([
        api<Report>("/api/reports/summary"),
        api<{ reviews: WeeklyReview[] }>("/api/weekly-review?limit=52"),
      ]);
      const rows = Array.isArray(list?.reviews) ? list.reviews : [];
      setReviews(rows);
      const weekStart = summary.weekStart ?? "";
      setCurrentWeekStart(weekStart);
      setSelectedWeek((prev) => prev || weekStart);
      const current = rows.find((r) => r.weekStart === weekStart);
      setForm(current ? reviewToForm(current) : { ...EMPTY_WEEK_FORM });
      void loadLearning(weekStart);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
    void loadRegister();
  }, [load, loadRegister]);

  const existingForWeek = React.useMemo(
    () => reviews.find((r) => r.weekStart === selectedWeek) ?? null,
    [reviews, selectedWeek]
  );

  /** Choosing a week loads its record (or a blank form for the current week). */
  const pickWeek = (week: string) => {
    setSelectedWeek(week);
    const record = reviews.find((r) => r.weekStart === week);
    setForm(record ? reviewToForm(record) : { ...EMPTY_WEEK_FORM });
    void loadLearning(week);
  };

  const beginSave = () => {
    if (!selectedWeek || saving) return;
    // Overwriting an existing week replaces ALL fields — ask first (honest
    // confirmation for a destructive-to-that-week action). A brand-new week
    // saves directly.
    if (existingForWeek) {
      setConfirmOpen(true);
      return;
    }
    void save();
  };

  const save = async () => {
    if (!selectedWeek || saving) return;
    setSaving(true);
    try {
      const minutes = form.timeSpentMinutes.trim();
      await api<{ review: WeeklyReview }>("/api/weekly-review", {
        method: "POST",
        body: JSON.stringify({
          weekStart: selectedWeek,
          builtWhat: form.builtWhat,
          evidenceSummary: form.evidenceSummary,
          hypothesesConfirmed: form.hypothesesConfirmed,
          hypothesesRejected: form.hypothesesRejected,
          timeSpentMinutes: minutes ? Number(minutes) : 0,
          costNotes: form.costNotes,
          blockers: form.blockers,
          nextKeyAction: form.nextKeyAction,
        }),
      });
      toast.success("مرور هفته ذخیره شد — حافظه‌ی تصمیم‌های شما کامل‌تر شد.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setSaving(false);
    }
  };

  const setField = (key: keyof typeof EMPTY_WEEK_FORM, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const otherReviews = reviews.filter((r) => r.weekStart !== selectedWeek);

  return (
    <div className="space-y-6">
      <PageHeader
        title="بازنگری هفتگی"
        description="یک رکورد صادقانه به‌ازای هر هفته: چه ساختی، چه شواهدی دارید و یاد گرفتید. خوراک حافظهٔ تصمیم‌ها."
        voiceClip="weekly-review"
        actions={
          <>
            <AiInsightButton section="weekly-review" />
            <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              به‌روزرسانی
            </Button>
          </>
        }
      />

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : !currentWeekStart ? (
        <EmptyState
          icon={CalendarCheck}
          title="هفتهٔ جاری در دسترس نیست"
          hint="گزارش خلاصه در دسترس نیست؛ بعداً دوباره تلاش کنید."
        />
      ) : (
        <>
          {/* Wave #83 — the learning section: what the ledger says about the
              selected week. Every number is real; zeros are real zeros. */}
          {learning ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ClipboardEdit className="size-4" aria-hidden="true" />
                  یادگیری این هفته از دفتر اجرا
                </CardTitle>
                <CardDescription>
                  از ledger واقعی تلاش‌ها و تصمیم‌ها — مشورتی؛ هیچ تجربه‌ای قانون قطعی نیست.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline" className="font-normal">{learning.attemptsThisWeek.total} تلاش</Badge>
                  <Badge variant="outline" className="font-normal">موفق: {learning.attemptsThisWeek.byOutcome.SUCCEEDED}</Badge>
                  <Badge variant="outline" className="font-normal">ناموفق: {learning.attemptsThisWeek.byOutcome.FAILED}</Badge>
                  <Badge variant="outline" className="font-normal">ناقص: {learning.attemptsThisWeek.byOutcome.PARTIAL}</Badge>
                  <Badge variant="outline" className="font-normal">نامشخص: {learning.attemptsThisWeek.byOutcome.UNRESOLVED}</Badge>
                  <Badge variant="outline" className="font-normal">زمان واقعی: {learning.attemptsThisWeek.spentMinutes} دقیقه</Badge>
                </div>
                {learning.strategiesThisWeek.length > 0 ? (
                  <ul className="space-y-1 text-muted-foreground">
                    {learning.strategiesThisWeek.slice(0, 6).map((s) => (
                      <li key={s.key}>
                        «{s.sampleTitle}» — {s.succeeded > 0 ? `${s.succeeded} موفق` : `${s.failed} شکست`}
                        {s.taskTitles && s.taskTitles.length > 0 ? ` (${s.taskTitles.join("، ")})` : ""}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {learning.decisionsThisWeek.length > 0 ? (
                  <ul className="space-y-1 text-muted-foreground">
                    {learning.decisionsThisWeek.slice(0, 6).map((d) => (
                      <li key={d.id}>
                        تصمیم ثبت‌شده برای «{d.taskTitle}»: {REVIEW_DECISION_LABELS[d.decision]} — دلیل: {d.reason.slice(0, 80)}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {learning.openEscalations.length > 0 ? (
                  <p className="text-amber-600 dark:text-amber-400">
                    {learning.openEscalations.length} تصمیم معلق باز — در «اجرا و یادگیری» نوبت شماست؛ هیچ اقدام خودکاری انجام نمی‌شود.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
          <CompletionDefenseAgendaCard
            data={registerData}
            state={registerState}
            onRetry={() => void loadRegister()}
          />
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <ClipboardEdit className="size-4" aria-hidden="true" />
                مرور هفته
              </CardTitle>
              <CardDescription>
                {existingForWeek
                  ? "این هفته قبلاً مرور شده — ذخیرهٔ مجدد همهٔ فیلدهای همین هفته را جایگزین می‌کند؛ هفته‌های دیگر تغییر نمی‌کنند."
                  : "هفتهٔ جاری هنوز مرور نشده است."}
              </CardDescription>
              <div className="pt-1">
                <Select value={selectedWeek} onValueChange={pickWeek}>
                  <SelectTrigger className="w-full sm:w-72" aria-label="انتخاب هفته">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={currentWeekStart}>
                      هفتهٔ جاری — {formatDayStringFa(currentWeekStart, tz)}
                    </SelectItem>
                    {reviews
                      .filter((r) => r.weekStart !== currentWeekStart)
                      .map((r) => (
                        <SelectItem key={r.id} value={r.weekStart}>
                          {formatDayStringFa(r.weekStart, tz)}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {/* Decision #40 — smart draft for the weekly review (uses this week's real numbers). */}
              <SmartFillButton
                kind="weekly-review"
                formHint={form.builtWhat}
                onApply={(fields) =>
                  setForm((p) => ({
                    ...p,
                    builtWhat:
                      typeof fields.builtWhat === "string" && fields.builtWhat
                        ? fields.builtWhat
                        : p.builtWhat,
                    evidenceSummary:
                      typeof fields.evidenceSummary === "string" && fields.evidenceSummary
                        ? fields.evidenceSummary
                        : p.evidenceSummary,
                    hypothesesConfirmed:
                      typeof fields.hypothesesConfirmed === "string" && fields.hypothesesConfirmed
                        ? fields.hypothesesConfirmed
                        : p.hypothesesConfirmed,
                    hypothesesRejected:
                      typeof fields.hypothesesRejected === "string" && fields.hypothesesRejected
                        ? fields.hypothesesRejected
                        : p.hypothesesRejected,
                    blockers:
                      typeof fields.blockers === "string" && fields.blockers
                        ? fields.blockers
                        : p.blockers,
                    nextKeyAction:
                      typeof fields.nextKeyAction === "string" && fields.nextKeyAction
                        ? fields.nextKeyAction
                        : p.nextKeyAction,
                  }))
                }
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="wr-built">این هفته چه ساختم؟</Label>
                  <Textarea
                    id="wr-built"
                    rows={2}
                    value={form.builtWhat}
                    onChange={(e) => setField("builtWhat", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="wr-evidence">جمع‌بندی شواهد</Label>
                  <Textarea
                    id="wr-evidence"
                    rows={2}
                    value={form.evidenceSummary}
                    onChange={(e) => setField("evidenceSummary", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="wr-conf">فرضیه‌های تأییدشده</Label>
                  <Textarea
                    id="wr-conf"
                    rows={2}
                    value={form.hypothesesConfirmed}
                    onChange={(e) => setField("hypothesesConfirmed", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="wr-rej">فرضیه‌های ردشده</Label>
                  <Textarea
                    id="wr-rej"
                    rows={2}
                    value={form.hypothesesRejected}
                    onChange={(e) => setField("hypothesesRejected", e.target.value)}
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
                    value={form.timeSpentMinutes}
                    onChange={(e) => setField("timeSpentMinutes", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="wr-cost">یادداشت هزینه</Label>
                  <Input
                    id="wr-cost"
                    value={form.costNotes}
                    onChange={(e) => setField("costNotes", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="wr-blockers">بازدارنده‌ها</Label>
                  <Textarea
                    id="wr-blockers"
                    rows={2}
                    value={form.blockers}
                    onChange={(e) => setField("blockers", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="wr-next">کلیدواژه‌ی اقدام بعدی</Label>
                  <Input
                    id="wr-next"
                    value={form.nextKeyAction}
                    onChange={(e) => setField("nextKeyAction", e.target.value)}
                  />
                </div>
              </div>
              <Button onClick={beginSave} disabled={saving || !selectedWeek} className="h-11">
                <Save className="size-4" aria-hidden="true" />
                {existingForWeek ? "جایگزینی مرور همین هفته" : "ذخیره مرور هفته"}
              </Button>
              <p className="text-xs leading-6 text-muted-foreground">
                چیزهایی که تایپ نمی‌کنید ذخیره نمی‌شوند — هیچ فیلدی خودکار پر یا حدس زده نمی‌شود.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarCheck className="size-4" aria-hidden="true" />
                مرورهای قبلی
              </CardTitle>
              <CardDescription>
                برای ویرایش، هفته را از فهرست بالا انتخاب کنید.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {otherReviews.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  هنوز مرور قبلی‌ای ثبت نشده است — اولین بازنگری همین‌جا تاریخچه می‌شود.
                </p>
              ) : (
                <ul className="space-y-3">
                  {otherReviews.map((r) => (
                    <li key={r.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-medium">
                          {formatDayStringFa(r.weekStart, tz)}
                        </span>
                        <span className="flex items-center gap-2">
                          {r.hypothesesConfirmed ? (
                            <Badge variant="secondary" className="max-w-40 truncate">
                              تأییدشده: {r.hypothesesConfirmed.slice(0, 24)}
                            </Badge>
                          ) : null}
                          {r.hypothesesRejected ? (
                            <Badge variant="outline" className="max-w-40 truncate">
                              ردشده: {r.hypothesesRejected.slice(0, 24)}
                            </Badge>
                          ) : null}
                          <Badge variant="outline" className="text-muted-foreground">
                            زمان واقعی: {r.timeSpentMinutes} دقیقه
                          </Badge>
                        </span>
                      </div>
                      {r.builtWhat ? (
                        <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{r.builtWhat}</p>
                      ) : null}
                      {r.blockers ? (
                        <p className="mt-1 text-xs text-muted-foreground">بازدارنده: {r.blockers}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="جایگزینی مرور این هفته؟"
        description="ذخیرهٔ مجدد، همهٔ فیلدهای همین هفته را با محتوای فعلی فرم جایگزین می‌کند و برگشتی وجود ندارد. هفته‌های دیگر دست‌نخورده می‌مانند."
        confirmLabel="جایگزین کن"
        destructive
        onConfirm={() => save()}
      />
    </div>
  );
}
