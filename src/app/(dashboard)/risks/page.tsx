"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Plus, RefreshCw, ShieldCheck } from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { SmartFillButton } from "@/components/shared/smart-fill-button";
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
import { VoiceGuide } from "@/components/shared/voice-guide";
import { Pager, type PagerInfo } from "@/components/shared/pager";
import { api } from "@/components/shared/api-client";
import { formatDateTimeFa } from "@/components/shared/format";
import type { ProjectsListResponse, Risk } from "@/components/shared/api-types";

const RISK_STATUS_LABELS: Record<string, string> = {
  OPEN: "باز",
  MONITORING: "در پایش",
  MITIGATED: "کاهش‌یافته",
  CLOSED: "بسته",
};

const RISK_STATUS_TONE: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  OPEN: "destructive",
  MONITORING: "outline",
  MITIGATED: "secondary",
  CLOSED: "default",
};

const EMPTY_FORM = {
  title: "",
  description: "",
  probability: "3",
  impact: "3",
  mitigation: "",
  contingency: "",
  status: "OPEN",
  projectId: "NONE",
};

export default function RisksPage() {
  const [risks, setRisks] = React.useState<Risk[] | null>(null);
  const [projects, setProjects] = React.useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [filterStatus, setFilterStatus] = React.useState("ALL");
  // Phase G: real pagination — the pager pages through the server-filtered set.
  const [page, setPage] = React.useState(1);
  const [pagerInfo, setPagerInfo] = React.useState<PagerInfo | null>(null);
  const [stats, setStats] = React.useState<{ open: number; monitoring: number } | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Risk | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<Risk | null>(null);
  const [form, setForm] = React.useState(EMPTY_FORM);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterStatus !== "ALL") params.set("status", filterStatus);
      // Phase G: the UI always requests a page so older records stay reachable.
      params.set("page", String(page));
      params.set("pageSize", "50");
      const res = await api<{ risks: Risk[]; hasMore?: boolean; page?: number; pageSize?: number; stats?: { open: number; monitoring: number } }>(
        `/api/risks?${params.toString()}`
      );
      setRisks(res.risks);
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
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (risk: Risk) => {
    setEditing(risk);
    setForm({
      title: risk.title,
      description: risk.description,
      probability: String(risk.probability),
      impact: String(risk.impact),
      mitigation: risk.mitigation,
      contingency: risk.contingency,
      status: risk.status,
      projectId: risk.projectId ?? "NONE",
    });
    setFormOpen(true);
  };

  const submit = async () => {
    if (form.title.trim().length < 2) {
      toast.error("عنوان ریسک الزامی است");
      return;
    }
    setBusy(true);
    const payload = {
      title: form.title.trim(),
      description: form.description,
      probability: Number(form.probability),
      impact: Number(form.impact),
      mitigation: form.mitigation,
      contingency: form.contingency,
      status: form.status,
      ...(form.projectId !== "NONE" ? { projectId: form.projectId } : { projectId: null }),
    };
    try {
      if (editing) {
        await api(`/api/risks/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        toast.success("ریسک به‌روزرسانی شد");
      } else {
        await api("/api/risks", { method: "POST", body: JSON.stringify(payload) });
        toast.success("ریسک ثبت شد");
      }
      setFormOpen(false);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (risk: Risk, status: string) => {
    try {
      await api(`/api/risks/${risk.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      toast.success(`وضعیت به «${RISK_STATUS_LABELS[status]}» تغییر کرد`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const remove = async (risk: Risk) => {
    await api(`/api/risks/${risk.id}`, { method: "DELETE" });
    toast.success("ریسک حذف شد");
    await load();
  };

  const visible = risks ?? [];
  const severity = (r: Risk) => r.probability * r.impact;
  const severityTone = (v: number) => (v >= 15 ? "destructive" : v >= 8 ? "outline" : "secondary");
  const projectTitle = (id: string | null) =>
    id ? (projects.find((p) => p.id === id)?.title ?? "—") : "—";

  return (
    <div className="space-y-6">
      <PageHeader
        title="مدیریت ریسک"
        voiceClip="risks"
        description="هر ریسک با احتمال و اثر ۱ تا ۵ ثبت می‌شود؛ برای هر ریسک باید راهکار کاهش و برنامه اضطراری مشخص باشد."
        actions={
          <>
            <AiInsightButton section="risks" />
            <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              به‌روزرسانی
            </Button>
            <Button onClick={openCreate} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              ریسک جدید
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="h-10 w-44" aria-label="فیلتر وضعیت ریسک">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه وضعیت‌ها</SelectItem>
            <SelectItem value="OPEN">باز</SelectItem>
            <SelectItem value="MONITORING">در پایش</SelectItem>
            <SelectItem value="MITIGATED">کاهش‌یافته</SelectItem>
            <SelectItem value="CLOSED">بسته</SelectItem>
          </SelectContent>
        </Select>
        {stats ? (
          <span className="text-xs text-muted-foreground">
            {stats.open} باز · {stats.monitoring} در پایش
          </span>
        ) : null}
      </div>

      {loading && !risks ? (
        <Skeleton className="h-64 w-full" />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="ریسکی ثبت نشده است"
          hint="ریسک‌های پروژه را صادقانه ثبت کنید — تأخیر، افزایش هزینه، نبود تقاضا یا وابستگی حل‌نشده."
          action={
            <Button onClick={openCreate} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              ثبت اولین ریسک
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {visible.map((risk) => (
            <Card key={risk.id} className={risk.status === "OPEN" ? "border-destructive/40" : undefined}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <AlertTriangle
                      className={risk.status === "OPEN" ? "size-4 text-destructive" : "size-4 text-muted-foreground"}
                      aria-hidden="true"
                    />
                    <span className="line-clamp-2">{risk.title}</span>
                  </CardTitle>
                  <Badge variant={RISK_STATUS_TONE[risk.status]}>
                    {RISK_STATUS_LABELS[risk.status]}
                  </Badge>
                </div>
                <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>شدت {severity(risk)} از ۲۵</span>
                  <Badge variant={severityTone(severity(risk))}>
                    احتمال {risk.probability} × اثر {risk.impact}
                  </Badge>
                  {risk.projectId ? <span>پروژه: {projectTitle(risk.projectId)}</span> : null}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {risk.description ? (
                  <p className="line-clamp-3 text-sm text-muted-foreground">{risk.description}</p>
                ) : null}
                <div className="space-y-1 rounded-lg bg-muted/50 p-3 text-xs">
                  <p>
                    <span className="font-medium">راهکار کاهش: </span>
                    {risk.mitigation || "ثبت نشده"}
                  </p>
                  <p>
                    <span className="font-medium">برنامه اضطراری: </span>
                    {risk.contingency || "ثبت نشده"}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    آخرین بررسی: {formatDateTimeFa(risk.reviewedAt ?? risk.updatedAt, "Asia/Tehran")}
                  </span>
                  <div className="flex items-center gap-1">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="sm">
                          تغییر وضعیت
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel>وضعیت ریسک</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        {Object.entries(RISK_STATUS_LABELS).map(([value, label]) => (
                          <DropdownMenuItem
                            key={value}
                            disabled={value === risk.status}
                            onSelect={(e) => {
                              e.preventDefault();
                              void setStatus(risk, value);
                            }}
                          >
                            {label}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <Button variant="ghost" size="sm" onClick={() => openEdit(risk)}>
                      ویرایش
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => setDeleteTarget(risk)}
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
              {editing ? "ویرایش ریسک" : "ثبت ریسک جدید"}
              <VoiceGuide clip="risks-form" compact />
            </DialogTitle>
            <DialogDescription>
              احتمال و اثر هرکدام از ۱ (کم) تا ۵ (بسیار زیاد) نمره‌دهی می‌شوند.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            {/* Decision #40 — smart-fill draft for the new-risk form (editable). */}
            {!editing ? (
              <SmartFillButton
                kind="risk"
                projectId={form.projectId !== "NONE" ? form.projectId : undefined}
                formHint={form.title}
                onApply={(fields) =>
                  setForm((f) => ({
                    ...f,
                    title:
                      typeof fields.title === "string" && fields.title.trim() ? fields.title : f.title,
                    description:
                      typeof fields.description === "string" && fields.description
                        ? fields.description
                        : f.description,
                    probability:
                      typeof fields.probability === "number" && fields.probability >= 1 && fields.probability <= 5
                        ? String(fields.probability)
                        : f.probability,
                    impact:
                      typeof fields.impact === "number" && fields.impact >= 1 && fields.impact <= 5
                        ? String(fields.impact)
                        : f.impact,
                    mitigation:
                      typeof fields.mitigation === "string" && fields.mitigation
                        ? fields.mitigation
                        : f.mitigation,
                    contingency:
                      typeof fields.contingency === "string" && fields.contingency
                        ? fields.contingency
                        : f.contingency,
                  }))
                }
              />
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="risk-title">عنوان</Label>
              <Input
                id="risk-title"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="مثلاً نبود تقاضای معتبر در ماه اول"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="risk-desc">توصیف</Label>
              <Textarea
                id="risk-desc"
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="این ریسک چگونه و در چه شرایطی رخ می‌دهد؟"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="risk-prob">احتمال (۱–۵)</Label>
                <Select value={form.probability} onValueChange={(v) => setForm((f) => ({ ...f, probability: v }))}>
                  <SelectTrigger id="risk-prob" aria-label="احتمال ریسک">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="risk-impact">اثر (۱–۵)</Label>
                <Select value={form.impact} onValueChange={(v) => setForm((f) => ({ ...f, impact: v }))}>
                  <SelectTrigger id="risk-impact" aria-label="اثر ریسک">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="risk-mit">راهکار کاهش</Label>
              <Textarea
                id="risk-mit"
                value={form.mitigation}
                onChange={(e) => setForm((f) => ({ ...f, mitigation: e.target.value }))}
                placeholder="برای کاهش احتمال یا اثر این ریسک چه می‌کنید؟"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="risk-cont">برنامه اضطراری</Label>
              <Textarea
                id="risk-cont"
                value={form.contingency}
                onChange={(e) => setForm((f) => ({ ...f, contingency: e.target.value }))}
                placeholder="اگر ریسک رخ داد چه اقدامی انجام می‌شود؟"
              />
            </div>
            {editing ? (
              <div className="space-y-2">
                <Label htmlFor="risk-status">وضعیت</Label>
                <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}>
                  <SelectTrigger id="risk-status" aria-label="وضعیت ریسک">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(RISK_STATUS_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="risk-project">پروژه (اختیاری)</Label>
              <Select value={form.projectId} onValueChange={(v) => setForm((f) => ({ ...f, projectId: v }))}>
                <SelectTrigger id="risk-project" aria-label="پروژه مرتبط">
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
              {editing ? "ذخیره تغییرات" : "ثبت ریسک"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="حذف ریسک"
        description="این ریسک برای همیشه حذف می‌شود."
        confirmLabel="حذف کن"
        destructive
        onConfirm={async () => {
          if (deleteTarget) await remove(deleteTarget);
        }}
      />
    </div>
  );
}
