"use client";

import * as React from "react";
import Link from "next/link";
import { GitBranch, Plus, RefreshCw } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { AiInsightButton } from "@/components/shared/ai-insight-button";
import { SmartFillButton } from "@/components/shared/smart-fill-button";
import { VoiceGuide } from "@/components/shared/voice-guide";
import { Pager, type PagerInfo } from "@/components/shared/pager";
import { api } from "@/components/shared/api-client";
import { JalaliDateInput } from "@/components/shared/jalali-date-input";
import { formatDateFa } from "@/components/shared/format";
import type { Decision, ProjectsListResponse } from "@/components/shared/api-types";

const KIND_LABELS: Record<string, string> = {
  GENERAL: "عمومی",
  PROJECT_SWITCH: "تغییر پروژه",
  RECOVERY: "بازگردانی",
  EXIT: "خروج",
  STOP: "توقف",
  RESUME: "ادامه",
};

const EMPTY_FORM = {
  title: "",
  kind: "GENERAL",
  reason: "",
  evidence: "",
  rejectedOptions: "",
  expectedOutcome: "",
  evaluateAt: "",
  projectId: "NONE",
};

export default function DecisionsPage() {
  const [decisions, setDecisions] = React.useState<Decision[] | null>(null);
  const [projects, setProjects] = React.useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [filterStatus, setFilterStatus] = React.useState("ALL");
  // Phase G: real pagination — the pager pages through the server-filtered set.
  const [page, setPage] = React.useState(1);
  const [pagerInfo, setPagerInfo] = React.useState<PagerInfo | null>(null);
  const [stats, setStats] = React.useState<{ open: number } | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<Decision | null>(null);
  const [evaluateTarget, setEvaluateTarget] = React.useState<Decision | null>(null);
  const [outcome, setOutcome] = React.useState("");
  const [form, setForm] = React.useState(EMPTY_FORM);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterStatus !== "ALL") params.set("status", filterStatus);
      // Phase G: the UI always requests a page so older records stay reachable.
      params.set("page", String(page));
      params.set("pageSize", "50");
      const res = await api<{ decisions: Decision[]; hasMore?: boolean; page?: number; pageSize?: number; stats?: { open: number } }>(
        `/api/decisions?${params.toString()}`
      );
      setDecisions(res.decisions);
      setStats(res.stats ?? null);
      setPagerInfo(
        typeof res.page === "number"
          ? {
              page: res.page,
              pageSize: typeof res.pageSize === "number" ? res.pageSize : 50,
              hasMore: res.hasMore === true,
            }
          : null
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, [filterStatus, page]);

  // Filter changes always jump back to page 1 — the pager never hides on a
  // page that no longer matches the active filter.
  React.useEffect(() => {
    setPage(1);
  }, [filterStatus]);

  React.useEffect(() => {
    void load();
    void api<ProjectsListResponse>("/api/projects")
      .then((res) => setProjects((res.projects ?? []).map((p) => ({ id: p.id, title: p.title }))))
      .catch(() => setProjects([]));
  }, [load]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const submit = async () => {
    if (form.title.trim().length < 2) {
      toast.error("عنوان تصمیم الزامی است");
      return;
    }
    setBusy(true);
    try {
      await api("/api/decisions", {
        method: "POST",
        body: JSON.stringify({
          title: form.title.trim(),
          kind: form.kind,
          reason: form.reason,
          evidence: form.evidence,
          rejectedOptions: form.rejectedOptions,
          expectedOutcome: form.expectedOutcome,
          ...(form.evaluateAt ? { evaluateAt: new Date(form.evaluateAt).toISOString() } : {}),
          projectId: form.projectId !== "NONE" ? form.projectId : null,
        }),
      });
      toast.success("تصمیم ثبت شد — پس از مشخص شدن نتیجه واقعی، آن را ارزیابی کنید");
      setFormOpen(false);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  const submitEvaluation = async () => {
    if (!evaluateTarget) return;
    if (outcome.trim().length < 2) {
      toast.error("ثبت نتیجه واقعی الزامی است");
      return;
    }
    setBusy(true);
    try {
      await api(`/api/decisions/${evaluateTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "EVALUATED", actualOutcome: outcome.trim() }),
      });
      toast.success("تصمیم ارزیابی شد — پیش‌بینی و نتیجه واقعی اکنون قابل مقایسه است");
      setEvaluateTarget(null);
      setOutcome("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (decision: Decision) => {
    await api(`/api/decisions/${decision.id}`, { method: "DELETE" });
    toast.success("تصمیم حذف شد");
    await load();
  };

  const visible = decisions ?? [];
  const projectTitle = (id: string | null) =>
    id ? (projects.find((p) => p.id === id)?.title ?? "—") : "—";

  return (
    <div className="space-y-6">
      <PageHeader
        title="تاریخچه تصمیم‌ها"
        voiceClip="decisions"
        description="هر تصمیم با گزینه‌های بررسی‌شده، دلیل، شواهد موجود در زمان تصمیم و پیش‌بینی نتیجه ثبت می‌شود؛ بعداً نتیجه واقعی کنار پیش‌بینی قرار می‌گیرد."
        actions={
          <>
            <AiInsightButton section="decisions" />
            <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              به‌روزرسانی
            </Button>
            <Button onClick={openCreate} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              ثبت تصمیم
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="h-10 w-44" aria-label="فیلتر وضعیت تصمیم">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه</SelectItem>
            <SelectItem value="OPEN">در انتظار ارزیابی</SelectItem>
            <SelectItem value="EVALUATED">ارزیابی‌شده</SelectItem>
          </SelectContent>
        </Select>
        {stats ? (
          <span className="text-xs text-muted-foreground">
            {stats.open} در انتظار ارزیابی
          </span>
        ) : null}
      </div>

      {loading && !decisions ? (
        <Skeleton className="h-64 w-full" />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={GitBranch}
          title="تصمیمی ثبت نشده است"
          hint="تصمیم‌های مهم (شروع، توقف، تغییر مسیر) را با دلیل و شواهد ثبت کنید تا بعداً بتوانید پیش‌بینی و نتیجه واقعی را مقایسه کنید."
          action={
            <Button onClick={openCreate} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              ثبت اولین تصمیم
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {visible.map((d) => (
            <Card key={d.id}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <GitBranch className="size-4 text-primary" aria-hidden="true" />
                      {d.title}
                    </CardTitle>
                    <CardDescription className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Badge variant="outline">{KIND_LABELS[d.kind] ?? d.kind}</Badge>
                      <span>ثبت: {formatDateFa(d.createdAt, "Asia/Tehran")}</span>
                      {d.projectId ? <span>پروژه: {projectTitle(d.projectId)}</span> : null}
                    </CardDescription>
                  </div>
                  <Badge variant={d.status === "EVALUATED" ? "secondary" : "default"}>
                    {d.status === "EVALUATED" ? "ارزیابی‌شده" : "در انتظار ارزیابی"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  {d.reason ? (
                    <div className="rounded-lg bg-muted/50 p-3">
                      <span className="font-medium">دلیل انتخاب: </span>
                      {d.reason}
                    </div>
                  ) : null}
                  {d.evidence ? (
                    <div className="rounded-lg bg-muted/50 p-3">
                      <span className="font-medium">شواهد موجود در زمان تصمیم: </span>
                      {d.evidence}
                    </div>
                  ) : null}
                  {d.rejectedOptions ? (
                    <div className="rounded-lg bg-muted/50 p-3">
                      <span className="font-medium">گزینه‌های ردشده: </span>
                      {d.rejectedOptions}
                    </div>
                  ) : null}
                  {d.expectedOutcome ? (
                    <div className="rounded-lg bg-muted/50 p-3">
                      <span className="font-medium">پیش‌بینی نتیجه: </span>
                      {d.expectedOutcome}
                    </div>
                  ) : null}
                </div>
                {d.status === "EVALUATED" ? (
                  <div className="rounded-lg border border-primary/40 bg-primary/5 p-3 text-xs">
                    <span className="font-medium">نتیجه واقعی: </span>
                    {d.actualOutcome || "—"}
                  </div>
                ) : null}
                <div className="flex items-center justify-end gap-1">
                  {d.status !== "EVALUATED" ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEvaluateTarget(d);
                        setOutcome("");
                      }}
                    >
                      ارزیابی نتیجه
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive"
                    onClick={() => setDeleteTarget(d)}
                  >
                    حذف
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {pagerInfo ? <Pager info={pagerInfo} onPage={setPage} disabled={loading} /> : null}

      {/* Create dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              ثبت تصمیم جدید
              <VoiceGuide clip="decisions-form" compact />
            </DialogTitle>
            <DialogDescription>
              گزینه‌های بررسی‌شده و دلیل انتخاب را صادقانه بنویسید — این سابقه مبنای یادگیری بعدی است.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            {/* Decision #40 — smart-fill draft for the new-decision form (editable). */}
            <SmartFillButton
              kind="decision"
              projectId={form.projectId !== "NONE" ? form.projectId : undefined}
              formHint={form.title}
              onApply={(fields) =>
                setForm((f) => ({
                  ...f,
                  kind:
                    typeof fields.kind === "string" && Object.keys(KIND_LABELS).includes(String(fields.kind))
                      ? String(fields.kind)
                      : f.kind,
                  title:
                    typeof fields.title === "string" && fields.title.trim() ? fields.title : f.title,
                  reason:
                    typeof fields.reason === "string" && fields.reason ? fields.reason : f.reason,
                  evidence:
                    typeof fields.evidence === "string" && fields.evidence ? fields.evidence : f.evidence,
                  rejectedOptions:
                    typeof fields.rejectedOptions === "string" && fields.rejectedOptions
                      ? fields.rejectedOptions
                      : f.rejectedOptions,
                  expectedOutcome:
                    typeof fields.expectedOutcome === "string" && fields.expectedOutcome
                      ? fields.expectedOutcome
                      : f.expectedOutcome,
                }))
              }
            />
            <div className="space-y-2">
              <Label htmlFor="dec-title">عنوان تصمیم</Label>
              <Input
                id="dec-title"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="مثلاً شروع اجرای پروژه فروشگاه‌ساز"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="dec-kind">نوع</Label>
                <Select value={form.kind} onValueChange={(v) => setForm((f) => ({ ...f, kind: v }))}>
                  <SelectTrigger id="dec-kind" aria-label="نوع تصمیم">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(KIND_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="dec-eval">تاریخ ارزیابی (اختیاری)</Label>
                {/* Decision #64 — the user enters dates in the Jalali calendar. */}
                <JalaliDateInput
                  id="dec-eval"
                  mode="day"
                  ariaLabel="تاریخ ارزیابی"
                  value={form.evaluateAt}
                  onChange={(v) => setForm((f) => ({ ...f, evaluateAt: v }))}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="dec-reason">دلیل انتخاب</Label>
              <Textarea
                id="dec-reason"
                value={form.reason}
                onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
                placeholder="چرا این گزینه را انتخاب کردید؟"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dec-rejected">گزینه‌های بررسی‌شده و ردشده</Label>
              <Textarea
                id="dec-rejected"
                value={form.rejectedOptions}
                onChange={(e) => setForm((f) => ({ ...f, rejectedOptions: e.target.value }))}
                placeholder="چه گزینه‌های دیگری بررسی شد و چرا رد شدند؟"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dec-evidence">شواهد موجود در زمان تصمیم</Label>
              <Textarea
                id="dec-evidence"
                value={form.evidence}
                onChange={(e) => setForm((f) => ({ ...f, evidence: e.target.value }))}
                placeholder="در زمان تصمیم چه داده یا مدرکی در دسترس بود؟"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dec-expected">پیش‌بینی نتیجه</Label>
              <Textarea
                id="dec-expected"
                value={form.expectedOutcome}
                onChange={(e) => setForm((f) => ({ ...f, expectedOutcome: e.target.value }))}
                placeholder="انتظار داشتید چه اتفاقی بیفتد؟"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dec-project">پروژه (اختیاری)</Label>
              <Select value={form.projectId} onValueChange={(v) => setForm((f) => ({ ...f, projectId: v }))}>
                <SelectTrigger id="dec-project" aria-label="پروژه مرتبط">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">بدون پروژه</SelectItem>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={busy}>
              انصراف
            </Button>
            <Button onClick={() => void submit()} disabled={busy}>
              ثبت تصمیم
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Evaluate dialog */}
      <Dialog open={evaluateTarget !== null} onOpenChange={(open) => !open && setEvaluateTarget(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              ارزیابی نتیجه واقعی
              <VoiceGuide clip="decisions-form" compact />
            </DialogTitle>
            <DialogDescription>
              تصمیم: {evaluateTarget?.title}
              {evaluateTarget?.expectedOutcome
                ? ` — پیش‌بینی ثبت‌شده: ${evaluateTarget.expectedOutcome}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="dec-outcome">نتیجه واقعی چه بود؟</Label>
            <Textarea
              id="dec-outcome"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              placeholder="با صداقت بنویسید — تفاوت پیش‌بینی و واقعیت، مبنای یادگیری است"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEvaluateTarget(null)} disabled={busy}>
              انصراف
            </Button>
            <Button onClick={() => void submitEvaluation()} disabled={busy}>
              ثبت ارزیابی
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="حذف تصمیم"
        description="این تصمیم و ارزیابی آن برای همیشه حذف می‌شود."
        confirmLabel="حذف کن"
        destructive
        onConfirm={async () => {
          if (deleteTarget) await remove(deleteTarget);
        }}
      />
    </div>
  );
}
