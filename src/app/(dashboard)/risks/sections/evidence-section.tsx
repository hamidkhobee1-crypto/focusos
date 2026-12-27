"use client";

import * as React from "react";
import Link from "next/link";
import { FileText, Link2, Plus, RefreshCw } from "lucide-react";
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
import { formatDateTimeFa } from "@/components/shared/format";
import type { ProjectsListResponse } from "@/components/shared/api-types";

const TYPE_LABELS: Record<string, string> = {
  LINK: "لینک",
  NOTE: "یادداشت",
  REPORT: "گزارش",
  IMAGE: "تصویر",
  FILE: "فایل",
  TEST_RESULT: "نتیجه آزمایش",
  RECEIPT: "رسید",
};

// P1-W3 wave 0.32.0 — the revenue-relevance tag reaches the desk. The tag is
// USER-SET, never AI-assigned and never inferred: the verification ladder
// (L1..L6) and the First Customer Roadmap count ONLY rows the user tagged.
const SIGNAL_LABELS: Record<string, string> = {
  NONE: "بدون برچسب",
  MARKET: "شواهد بازار",
  CUSTOMER: "شواهد مشتری",
  INTENT: "قصد تجاری",
};

const EMPTY_FORM = {
  type: "NOTE",
  title: "",
  url: "",
  content: "",
  projectId: "NONE",
  revenueSignal: "NONE",
  opportunityId: "NONE",
};

interface EvidenceItem {
  id: string;
  projectId: string | null;
  taskId: string | null;
  type: string;
  title: string;
  url: string | null;
  content: string;
  // P1-W3 wave 0.32.0 — displayed so the attribution is never invisible.
  revenueSignal: string;
  opportunityId: string | null;
  createdAt: string;
}

export default function EvidencePage() {
  const [items, setItems] = React.useState<EvidenceItem[] | null>(null);
  const [projects, setProjects] = React.useState<{ id: string; title: string }[]>([]);
  const [opportunities, setOpportunities] = React.useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [filterType, setFilterType] = React.useState("ALL");
  // Phase G: real pagination — the pager pages through the server-filtered set.
  const [page, setPage] = React.useState(1);
  const [pagerInfo, setPagerInfo] = React.useState<PagerInfo | null>(null);
  const [stats, setStats] = React.useState<{ total: number } | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<EvidenceItem | null>(null);
  const [form, setForm] = React.useState(EMPTY_FORM);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterType !== "ALL") params.set("type", filterType);
      // Phase G: the UI always requests a page so older records stay reachable.
      params.set("page", String(page));
      params.set("pageSize", "50");
      const res = await api<{ evidence: EvidenceItem[]; hasMore?: boolean; page?: number; pageSize?: number; stats?: { total: number } }>(
        `/api/evidence?${params.toString()}`
      );
      setItems(res.evidence);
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
  }, [filterType, page]);

  // Filter changes always jump back to page 1 — the pager never hides on a
  // page that no longer matches the active filter.
  React.useEffect(() => {
    setPage(1);
  }, [filterType]);

  React.useEffect(() => {
    void load();
    void api<ProjectsListResponse>("/api/projects")
      .then((res) => setProjects((res.projects ?? []).map((p) => ({ id: p.id, title: p.title }))))
      .catch(() => setProjects([]));
    // P1-W3 wave 0.32.0 — the opportunity picker: attribution is what makes
    // an evidence row count for the roadmap and the verification ladder.
    void api<{ opportunities: { id: string; title: string }[] }>("/api/opportunities")
      .then((res) => setOpportunities(res.opportunities ?? []))
      .catch(() => setOpportunities([]));
  }, [load]);

  const submit = async () => {
    if (!form.title.trim()) {
      toast.error("عنوان مدرک الزامی است");
      return;
    }
    if (form.type === "LINK" && !form.url.trim()) {
      toast.error("برای مدرک از نوع لینک، نشانی اینترنتی الزامی است");
      return;
    }
    setBusy(true);
    try {
      await api("/api/evidence", {
        method: "POST",
        body: JSON.stringify({
          type: form.type,
          title: form.title.trim(),
          ...(form.url.trim() ? { url: form.url.trim() } : {}),
          content: form.content,
          projectId: form.projectId !== "NONE" ? form.projectId : null,
          // P1-W3 wave 0.32.0 — the desk-side attribution: user-set tag +
          // opportunity anchor, exactly what the ladder and roadmap read.
          revenueSignal: form.revenueSignal,
          opportunityId: form.opportunityId !== "NONE" ? form.opportunityId : null,
        }),
      });
      toast.success("مدرک ثبت شد");
      setFormOpen(false);
      setForm(EMPTY_FORM);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (item: EvidenceItem) => {
    await api(`/api/evidence/${item.id}`, { method: "DELETE" });
    toast.success("مدرک حذف شد");
    await load();
  };

  const visible = items ?? [];
  const projectTitle = (id: string | null) =>
    id ? (projects.find((p) => p.id === id)?.title ?? "—") : "—";
  const opportunityTitle = (id: string | null) =>
    id ? (opportunities.find((o) => o.id === id)?.title ?? "—") : "—";

  return (
    <div className="space-y-6">
      <PageHeader
        title="مرکز اسناد و شواهد"
        voiceClip="evidence"
        description="هر ادعای بیرونی باید مدرک داشته باشد: لینک، یادداشت، گزارش یا نتیجه آزمایش. مدارک را به پروژه متصل کنید تا تحلیل‌ها قابل استناد شوند."
        actions={
          <>
            <AiInsightButton section="evidence" />
            <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              به‌روزرسانی
            </Button>
            <Button onClick={() => setFormOpen(true)} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              مدرک جدید
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="h-10 w-44" aria-label="فیلتر نوع مدرک">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه انواع</SelectItem>
            {Object.entries(TYPE_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {stats ? <span className="text-xs text-muted-foreground">{stats.total} مدرک</span> : null}
      </div>

      {loading && !items ? (
        <Skeleton className="h-64 w-full" />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="هنوز مدرکی ثبت نشده است"
          hint="لینک تحقیق بازار، نتیجه مصاحبه مشتری یا رسید هزینه را ثبت کنید تا تصمیم‌ها مبتنی بر شواهد باشند."
          action={
            <Button onClick={() => setFormOpen(true)} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              ثبت اولین مدرک
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {visible.map((item) => (
            <Card key={item.id}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    {item.url ? (
                      <Link2 className="size-4 text-primary" aria-hidden="true" />
                    ) : (
                      <FileText className="size-4 text-primary" aria-hidden="true" />
                    )}
                    <span className="line-clamp-2">{item.title}</span>
                  </CardTitle>
                  <Badge variant="outline">{TYPE_LABELS[item.type] ?? item.type}</Badge>
                  {item.revenueSignal && item.revenueSignal !== "NONE" ? (
                    <Badge variant="secondary">{SIGNAL_LABELS[item.revenueSignal] ?? item.revenueSignal}</Badge>
                  ) : null}
                </div>
                <CardDescription>
                  {formatDateTimeFa(item.createdAt, "Asia/Tehran")}
                  {item.projectId ? ` · پروژه: ${projectTitle(item.projectId)}` : ""}
                  {item.opportunityId ? ` · فرصت: ${opportunityTitle(item.opportunityId)}` : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {item.url ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block max-w-full truncate text-xs text-primary underline-offset-2 hover:underline"
                    dir="ltr"
                  >
                    {item.url}
                  </a>
                ) : null}
                {item.content ? (
                  <p className="line-clamp-4 whitespace-pre-wrap text-xs text-muted-foreground">
                    {item.content}
                  </p>
                ) : null}
                <div className="flex items-center justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive"
                    onClick={() => setDeleteTarget(item)}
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
              ثبت مدرک جدید
              <VoiceGuide clip="evidence-form" compact />
            </DialogTitle>
            <DialogDescription>
              منبع بیرونی را با نشانی و تاریخ ثبت کنید؛ شواهد، مبنای اعتبارسنجی و تصمیم‌های آینده است.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            {/* Decision #40 — smart-fill draft for the new-evidence form (editable). */}
            <SmartFillButton
              kind="evidence"
              projectId={form.projectId !== "NONE" ? form.projectId : undefined}
              formHint={form.title}
              onApply={(fields) =>
                setForm((f) => ({
                  ...f,
                  type:
                    typeof fields.type === "string" &&
                    Object.keys(TYPE_LABELS).includes(String(fields.type))
                      ? String(fields.type)
                      : f.type,
                  title:
                    typeof fields.title === "string" && fields.title.trim() ? fields.title : f.title,
                  url: typeof fields.url === "string" && fields.url ? fields.url : f.url,
                  content:
                    typeof fields.content === "string" && fields.content
                      ? fields.content
                      : f.content,
                }))
              }
            />
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="ev-type">نوع مدرک</Label>
                <Select value={form.type} onValueChange={(v) => setForm((f) => ({ ...f, type: v }))}>
                  <SelectTrigger id="ev-type" aria-label="نوع مدرک">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(TYPE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="ev-project">پروژه (اختیاری)</Label>
                <Select value={form.projectId} onValueChange={(v) => setForm((f) => ({ ...f, projectId: v }))}>
                  <SelectTrigger id="ev-project" aria-label="پروژه مرتبط">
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
            {/* P1-W3 wave 0.32.0 — the desk-side revenue attribution: the tag
                the user sets + the opportunity the evidence anchors to. */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="ev-signal">برچسب درآمدی (اختیاری)</Label>
                <Select value={form.revenueSignal} onValueChange={(v) => setForm((f) => ({ ...f, revenueSignal: v }))}>
                  <SelectTrigger id="ev-signal" aria-label="برچسب درآمدی شواهد">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(SIGNAL_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[10.5px] leading-4 text-muted-foreground">
                  فقط خودِ شما برچسب می‌زنید — سیستم هرگز شواهد را برچسب نمی‌زند؛ سطوح اثبات و نقشهٔ راه اولین مشتری از همین برچسب‌ها حساب می‌شوند.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="ev-opportunity">فرصت مرتبط (اختیاری)</Label>
                <Select value={form.opportunityId} onValueChange={(v) => setForm((f) => ({ ...f, opportunityId: v }))}>
                  <SelectTrigger id="ev-opportunity" aria-label="فرصت مرتبط">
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
                  شواهد منتسب‌شده به فرصت است که در نقشهٔ راه و نردبان اثبات شمرده می‌شود — بی‌انتساب هرگز شمرده نمی‌شود.
                </p>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="ev-title">عنوان</Label>
              <Input
                id="ev-title"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="مثلاً گزارش حجم بازار فروش آنلاین"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ev-url">نشانی (برای لینک)</Label>
              <Input
                id="ev-url"
                value={form.url}
                onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                placeholder="https://…"
                dir="ltr"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ev-content">خلاصه شواهد</Label>
              <Textarea
                id="ev-content"
                value={form.content}
                onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
                placeholder="این منبع دقیقاً چه چیزی را نشان می‌دهد؟"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={busy}>
              انصراف
            </Button>
            <Button onClick={() => void submit()} disabled={busy}>
              ثبت مدرک
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="حذف مدرک"
        description="این مدرک برای همیشه حذف می‌شود."
        confirmLabel="حذف کن"
        destructive
        onConfirm={async () => {
          if (deleteTarget) await remove(deleteTarget);
        }}
      />
    </div>
  );
}
