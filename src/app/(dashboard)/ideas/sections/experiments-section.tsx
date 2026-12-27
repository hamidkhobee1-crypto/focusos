"use client";

import * as React from "react";
import Link from "next/link";
import { FlaskConical, Plus, RefreshCw } from "lucide-react";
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
import { formatDateFa } from "@/components/shared/format";
import type { Experiment, ProjectsListResponse } from "@/components/shared/api-types";

const EXP_STATUS_LABELS: Record<string, string> = {
  PLANNED: "برنامه‌ریزی‌شده",
  RUNNING: "در جریان",
  DONE: "پایان‌یافته",
  CANCELLED: "لغو‌شده",
};

const EXP_RESULT_LABELS: Record<string, string> = {
  CONFIRMED: "تأییدشده",
  REJECTED: "ردشده",
  UNCLEAR: "نامشخص",
};

const EXP_RESULT_TONE: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  CONFIRMED: "default",
  REJECTED: "destructive",
  UNCLEAR: "outline",
};

const EMPTY_FORM = {
  title: "",
  hypothesis: "",
  method: "",
  metricTarget: "",
  costNotes: "",
  status: "PLANNED",
  result: "NONE",
  projectId: "NONE",
  opportunityId: "NONE",
};

/**
 * Wave #90 — «ادغام ایده تا اجرا»: /experiments merged into /ideas as the
 * «اعتبارسنجی بازار» tab (owner request: the execution group still showed too
 * many sub-items). Same client body — the tab keeps its own PageHeader, voice
 * guide and real data; validation stays honest: the result is recorded by the
 * owner's decision, never by AI.
 */
export default function ExperimentsSection() {
  const [experiments, setExperiments] = React.useState<Experiment[] | null>(null);
  const [projects, setProjects] = React.useState<{ id: string; title: string }[]>([]);
  const [opportunities, setOpportunities] = React.useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [filterStatus, setFilterStatus] = React.useState("ALL");
  // Phase G: real pagination — the pager pages through the server-filtered set.
  const [page, setPage] = React.useState(1);
  const [pagerInfo, setPagerInfo] = React.useState<PagerInfo | null>(null);
  const [stats, setStats] = React.useState<{ confirmed: number; rejected: number; running: number } | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Experiment | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<Experiment | null>(null);
  const [form, setForm] = React.useState(EMPTY_FORM);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterStatus !== "ALL") params.set("status", filterStatus);
      // Phase G: the UI always requests a page so older records stay reachable.
      params.set("page", String(page));
      params.set("pageSize", "50");
      const res = await api<{ experiments: Experiment[]; hasMore?: boolean; page?: number; pageSize?: number; stats?: { confirmed: number; rejected: number; running: number } }>(
        `/api/experiments?${params.toString()}`
      );
      setExperiments(res.experiments);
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
    // P1-W3 wave 0.32.0 — the opportunity picker: an attributed experiment
    // beyond PLANNED is what completes the pilot step of the roadmap.
    void api<{ opportunities: { id: string; title: string }[] }>("/api/opportunities")
      .then((res) => setOpportunities(res.opportunities ?? []))
      .catch(() => setOpportunities([]));
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (exp: Experiment) => {
    setEditing(exp);
    setForm({
      title: exp.title,
      hypothesis: exp.hypothesis,
      method: exp.method,
      metricTarget: exp.metricTarget,
      costNotes: exp.costNotes,
      status: exp.status,
      result: exp.result || "NONE",
      projectId: exp.projectId ?? "NONE",
      opportunityId: exp.opportunityId ?? "NONE",
    });
    setFormOpen(true);
  };

  const submit = async () => {
    if (form.title.trim().length < 2) {
      toast.error("عنوان آزمایش الزامی است");
      return;
    }
    if (form.status === "DONE" && form.result === "NONE") {
      toast.error("برای پایان آزمایش باید نتیجه را صریحاً مشخص کنید (تأییدشده/ردشده/نامشخص)");
      return;
    }
    setBusy(true);
    const payload: Record<string, unknown> = {
      title: form.title.trim(),
      hypothesis: form.hypothesis,
      method: form.method,
      metricTarget: form.metricTarget,
      costNotes: form.costNotes,
      status: form.status,
      projectId: form.projectId !== "NONE" ? form.projectId : null,
      // P1-W3 wave 0.32.0 — the pilot attribution the roadmap reads.
      opportunityId: form.opportunityId !== "NONE" ? form.opportunityId : null,
    };
    if (form.result !== "NONE") payload.result = form.result;
    try {
      if (editing) {
        await api(`/api/experiments/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        toast.success("آزمایش به‌روزرسانی شد");
      } else {
        await api("/api/experiments", { method: "POST", body: JSON.stringify(payload) });
        toast.success("آزمایش ثبت شد");
      }
      setFormOpen(false);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (exp: Experiment) => {
    await api(`/api/experiments/${exp.id}`, { method: "DELETE" });
    toast.success("آزمایش حذف شد");
    await load();
  };

  const visible = experiments ?? [];
  const projectTitle = (id: string | null) =>
    id ? (projects.find((p) => p.id === id)?.title ?? "—") : "—";
  const opportunityTitle = (id: string | null) =>
    id ? (opportunities.find((o) => o.id === id)?.title ?? "—") : "—";

  return (
    <div className="space-y-6">
      <PageHeader
        title="اعتبارسنجی بازار"
        voiceClip="experiments"
        description="هر آزمایش شامل فرضیه، روش، معیار موفقیت و هزینه است. نتیجه فقط با تصمیم خودِ شما ثبت می‌شود — نه بر اساس نظر هوش مصنوعی."
        actions={
          <>
            <AiInsightButton section="experiments" />
            <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              به‌روزرسانی
            </Button>
            <Button onClick={openCreate} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              آزمایش جدید
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="h-10 w-44" aria-label="فیلتر وضعیت آزمایش">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه وضعیت‌ها</SelectItem>
            {Object.entries(EXP_STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {stats ? (
          <span className="text-xs text-muted-foreground">
            {stats.confirmed} تأییدشده · {stats.rejected} ردشده · {stats.running} در جریان
          </span>
        ) : null}
      </div>

      {loading && !experiments ? (
        <Skeleton className="h-64 w-full" />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={FlaskConical}
          title="هنوز آزمایشی تعریف نشده است"
          hint="پیش از سرمایه‌گذاری، فرضیه‌های کلیدی ایده را با آزمایش‌های کوچک و واقعی بسنجید."
          action={
            <Button onClick={openCreate} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              تعریف اولین آزمایش
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {visible.map((exp) => (
            <Card key={exp.id}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FlaskConical className="size-4 text-primary" aria-hidden="true" />
                    <span className="line-clamp-2">{exp.title}</span>
                  </CardTitle>
                  <Badge variant={exp.status === "RUNNING" ? "default" : "secondary"}>
                    {EXP_STATUS_LABELS[exp.status]}
                  </Badge>
                </div>
                <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {exp.projectId ? <span>پروژه: {projectTitle(exp.projectId)}</span> : null}
                  {exp.opportunityId ? <span>فرصت: {opportunityTitle(exp.opportunityId)}</span> : null}
                  {exp.startedAt ? <span>شروع: {formatDateFa(exp.startedAt, "Asia/Tehran")}</span> : null}
                  {exp.endedAt ? <span>پایان: {formatDateFa(exp.endedAt, "Asia/Tehran")}</span> : null}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {exp.hypothesis ? (
                  <div className="rounded-lg bg-muted/50 p-3 text-xs">
                    <span className="font-medium">فرضیه: </span>
                    {exp.hypothesis}
                  </div>
                ) : null}
                {exp.metricTarget ? (
                  <p className="text-xs">
                    <span className="font-medium">معیار موفقیت: </span>
                    {exp.metricTarget}
                  </p>
                ) : null}
                {exp.method ? (
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    <span className="font-medium">روش: </span>
                    {exp.method}
                  </p>
                ) : null}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">نتیجه:</span>
                    {exp.result ? (
                      <Badge variant={EXP_RESULT_TONE[exp.result]}>
                        {EXP_RESULT_LABELS[exp.result]}
                      </Badge>
                    ) : (
                      <Badge variant="outline">ثبت نشده</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="sm" onClick={() => openEdit(exp)}>
                      ویرایش
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => setDeleteTarget(exp)}
                    >
                      حذف
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {pagerInfo ? <Pager info={pagerInfo} onPage={setPage} disabled={loading} /> : null}

      {/* Create / edit dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              {editing ? "ویرایش آزمایش" : "تعریف آزمایش جدید"}
              <VoiceGuide clip="experiments-form" compact />
            </DialogTitle>
            <DialogDescription>
              نتیجه آزمایش (تأییدشده/ردشده/نامشخص) فقط بر اساس شواهد واقعی و با تصمیم خودتان ثبت می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            {/* Decision #40 — smart draft based on the SELECTED project type; fills
                hypothesis/method/metric from the project's own real data (editable). */}
            <SmartFillButton
              kind="experiment"
              projectId={form.projectId !== "NONE" ? form.projectId : undefined}
              formHint={form.title}
              onApply={(fields) =>
                setForm((f) => ({
                  ...f,
                  title:
                    typeof fields.title === "string" && fields.title.trim() ? fields.title : f.title,
                  hypothesis:
                    typeof fields.hypothesis === "string" && fields.hypothesis
                      ? fields.hypothesis
                      : f.hypothesis,
                  method:
                    typeof fields.method === "string" && fields.method ? fields.method : f.method,
                  metricTarget:
                    typeof fields.metricTarget === "string" && fields.metricTarget
                      ? fields.metricTarget
                      : f.metricTarget,
                  costNotes:
                    typeof fields.costNotes === "string" && fields.costNotes
                      ? fields.costNotes
                      : f.costNotes,
                }))
              }
            />
            <div className="space-y-2">
              <Label htmlFor="exp-title">عنوان</Label>
              <Input
                id="exp-title"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="مثلاً فروش پیش‌فروش به ۱۰ نفر"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="exp-hypo">فرضیه</Label>
              <Textarea
                id="exp-hypo"
                value={form.hypothesis}
                onChange={(e) => setForm((f) => ({ ...f, hypothesis: e.target.value }))}
                placeholder="چه چیزی را می‌خواهید بیازمایید؟"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="exp-method">روش آزمایش</Label>
              <Textarea
                id="exp-method"
                value={form.method}
                onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}
                placeholder="چگونه این آزمایش را اجرا می‌کنید؟"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="exp-metric">معیار موفقیت</Label>
                <Input
                  id="exp-metric"
                  value={form.metricTarget}
                  onChange={(e) => setForm((f) => ({ ...f, metricTarget: e.target.value }))}
                  placeholder="مثلاً ۱۰ فروش یا نرخ تبدیل ۵٪"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="exp-cost">هزینه (اختیاری)</Label>
                <Input
                  id="exp-cost"
                  value={form.costNotes}
                  onChange={(e) => setForm((f) => ({ ...f, costNotes: e.target.value }))}
                  placeholder="برآورد هزینه آزمایش"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="exp-status">وضعیت</Label>
                <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}>
                  <SelectTrigger id="exp-status" aria-label="وضعیت آزمایش">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(EXP_STATUS_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="exp-result">نتیجه</Label>
                <Select value={form.result} onValueChange={(v) => setForm((f) => ({ ...f, result: v }))}>
                  <SelectTrigger id="exp-result" aria-label="نتیجه آزمایش">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">— هنوز مشخص نشده —</SelectItem>
                    {Object.entries(EXP_RESULT_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="exp-project">پروژه (اختیاری)</Label>
              <Select value={form.projectId} onValueChange={(v) => setForm((f) => ({ ...f, projectId: v }))}>
                <SelectTrigger id="exp-project" aria-label="پروژه مرتبط">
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
            {/* P1-W3 wave 0.32.0 — the pilot attribution: an experiment
                attributed to an opportunity and moved beyond «برنامه‌ریزی‌شده»
                is exactly what completes the roadmap's pilot step. */}
            <div className="space-y-2">
              <Label htmlFor="exp-opportunity">فرصت مرتبط (اختیاری)</Label>
              <Select value={form.opportunityId} onValueChange={(v) => setForm((f) => ({ ...f, opportunityId: v }))}>
                <SelectTrigger id="exp-opportunity" aria-label="فرصت مرتبط">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">بدون فرصت</SelectItem>
                  {opportunities.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[10.5px] leading-4 text-muted-foreground">
                آزمایش منتسب‌شده به فرصت، پایلوت نقشهٔ راه اولین مشتری است — فقط وقتی از «برنامه‌ریزی‌شده» عبور کند شمرده می‌شود.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={busy}>
              انصراف
            </Button>
            <Button onClick={() => void submit()} disabled={busy}>
              {editing ? "ذخیره تغییرات" : "ثبت آزمایش"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="حذف آزمایش"
        description="این آزمایش و نتیجه ثبت‌شده آن برای همیشه حذف می‌شود."
        confirmLabel="حذف کن"
        destructive
        onConfirm={async () => {
          if (deleteTarget) await remove(deleteTarget);
        }}
      />
    </div>
  );
}
