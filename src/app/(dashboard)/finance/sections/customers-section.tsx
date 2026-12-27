"use client";

/**
 * P1-W3 wave 0.32.0 — «دفتر مشتریان به میز کار می‌آید»: the customers desk
 * as the third tab of /finance. The 0.30.0 backend (CRUD + derived metrics)
 * and the 0.31.0 roadmap already existed; what was honestly missing was the
 * surface — until this tab, a customer row could only be created via the
 * API, so roadmap steps 3/5/6 and the ARPC/time-to-first-revenue metrics
 * were unreachable from the product.
 *
 * Honesty carried over unchanged from 0.30.0: conversion is NEVER stored or
 * edited here — it is derived from attributed completed INCOME transactions,
 * so a customer that never paid shows the honest «هنوز نه», never a zero or
 * a prediction. The structured feedback loop (the item the 0.31.0
 * boundaries deferred) lives here too: one row per real conversation — what
 * the customer actually said, and (optionally) what the offer will change.
 * Feedback is a record, not a draft: no editing, only delete-and-rerecord.
 */

import * as React from "react";
import { MessageSquareText, Pencil, Plus, RefreshCw, Trash2, Users } from "lucide-react";
import { toast } from "@/lib/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { VoiceGuide } from "@/components/shared/voice-guide";
import { StatCard } from "@/components/shared/stat-card";
import { api } from "@/components/shared/api-client";
import { JalaliDateInput } from "@/components/shared/jalali-date-input";
import { currencyLabel, formatDateFa, formatFa } from "@/components/shared/format";
import type {
  CustomerFeedbackListResponse,
  CustomerFeedbackRow,
  CustomerRow,
  CustomersListResponse,
  Project,
} from "@/components/shared/api-types";

const STATUS_LABELS: Record<string, string> = {
  LEAD: "سرنخ",
  ACTIVE: "فعال",
  CHURNED: "ازدست‌رفته",
};

const SOURCE_LABELS: Record<string, string> = {
  MANUAL: "دستی",
  OPPORTUNITY: "از فرصت",
  REFERRAL: "معرفی",
  MARKETPLACE: "مارکت‌پلیس",
  DIRECT: "تماس مستقیم",
};

const EMPTY_FORM = {
  displayName: "",
  status: "LEAD",
  source: "MANUAL",
  acquisitionChannel: "",
  contactNote: "",
  notes: "",
  firstContactAt: "",
  opportunityId: "NONE",
  projectId: "NONE",
};

const EMPTY_FEEDBACK_FORM = {
  summary: "",
  changeProposal: "",
  occurredAt: "",
};

/** The ledger unit is TOMAN (wave #85) — same label rule as the money tab. */
const LEDGER_UNIT = "TOMAN";

export default function CustomersSection() {
  const [data, setData] = React.useState<CustomersListResponse | null>(null);
  const [projects, setProjects] = React.useState<Project[]>([]);
  const [opportunities, setOpportunities] = React.useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [filterStatus, setFilterStatus] = React.useState("ALL");
  const [formOpen, setFormOpen] = React.useState(false);
  const [editTarget, setEditTarget] = React.useState<CustomerRow | null>(null);
  const [form, setForm] = React.useState({ ...EMPTY_FORM });
  const [deleteTarget, setDeleteTarget] = React.useState<CustomerRow | null>(null);
  // The structured post-sale feedback loop — one dialog per customer.
  const [feedbackTarget, setFeedbackTarget] = React.useState<CustomerRow | null>(null);
  const [feedbacks, setFeedbacks] = React.useState<CustomerFeedbackRow[] | null>(null);
  const [feedbackForm, setFeedbackForm] = React.useState({ ...EMPTY_FEEDBACK_FORM });
  const [feedbackDeleteTarget, setFeedbackDeleteTarget] = React.useState<CustomerFeedbackRow | null>(null);

  const money = (n: number) => `${formatFa(n)} ${currencyLabel(LEDGER_UNIT)}`;

  const load = React.useCallback(async (status: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (status !== "ALL") params.set("status", status);
      const qs = params.toString();
      const res = await api<CustomersListResponse>(`/api/customers${qs ? `?${qs}` : ""}`);
      setData(res);
    } catch {
      toast.error("دریافت دفتر مشتریان ناموفق بود.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load(filterStatus);
    // Picker sources — attribution needs the same lists the money tab uses.
    void api<{ projects: Project[] }>("/api/projects")
      .then((res) => setProjects(res.projects ?? []))
      .catch(() => setProjects([]));
    void api<{ opportunities: { id: string; title: string }[] }>("/api/opportunities")
      .then((res) => setOpportunities(res.opportunities ?? []))
      .catch(() => setOpportunities([]));
  }, [load, filterStatus]);

  const metrics = data?.metrics;
  const contactedCount = (data?.customers ?? []).filter((c) => c.firstContactAt).length;
  const hasMore = data?.hasMore === true;

  const openCreate = () => {
    setEditTarget(null);
    setForm({ ...EMPTY_FORM });
    setFormOpen(true);
  };

  const openEdit = (c: CustomerRow) => {
    setEditTarget(c);
    setForm({
      displayName: c.displayName,
      status: c.status,
      source: c.source,
      acquisitionChannel: c.acquisitionChannel,
      contactNote: c.contactNote,
      notes: c.notes,
      firstContactAt: c.firstContactAt ? c.firstContactAt.slice(0, 10) : "",
      opportunityId: c.opportunityId ?? "NONE",
      projectId: c.projectId ?? "NONE",
    });
    setFormOpen(true);
  };

  const submitForm = async () => {
    if (!form.displayName.trim()) {
      toast.error("نام مشتری الزامی است.");
      return;
    }
    setBusy(true);
    const payload = {
      displayName: form.displayName,
      status: form.status,
      source: form.source,
      acquisitionChannel: form.acquisitionChannel,
      contactNote: form.contactNote,
      notes: form.notes,
      firstContactAt: form.firstContactAt || null,
      opportunityId: form.opportunityId === "NONE" ? null : form.opportunityId,
      projectId: form.projectId === "NONE" ? null : form.projectId,
    };
    try {
      if (editTarget) {
        await api(`/api/customers/${editTarget.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        toast.success("مشتری به‌روزرسانی شد.");
      } else {
        await api("/api/customers", { method: "POST", body: JSON.stringify(payload) });
        toast.success("مشتری در دفتر ثبت شد.");
      }
      setFormOpen(false);
      await load(filterStatus);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ثبت مشتری ناموفق بود.");
    } finally {
      setBusy(false);
    }
  };

  const submitDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api(`/api/customers/${deleteTarget.id}`, { method: "DELETE" });
      toast.success("مشتری حذف شد؛ تراکنش‌های منتسب بی‌مشتری شدند (ستون‌ها دست‌نخورده).");
      setDeleteTarget(null);
      await load(filterStatus);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "حذف مشتری ناموفق بود.");
    } finally {
      setBusy(false);
    }
  };

  const openFeedback = async (c: CustomerRow) => {
    setFeedbackTarget(c);
    setFeedbacks(null);
    setFeedbackForm({ ...EMPTY_FEEDBACK_FORM });
    try {
      const res = await api<CustomerFeedbackListResponse>(`/api/customers/${c.id}/feedback`);
      setFeedbacks(res.feedbacks ?? []);
    } catch {
      toast.error("دریافت بازخوردها ناموفق بود.");
      setFeedbacks([]);
    }
  };

  const submitFeedback = async () => {
    if (!feedbackTarget) return;
    if (!feedbackForm.summary.trim()) {
      toast.error("متن بازخورد الزامی است — همان چه که مشتری واقعاً گفت.");
      return;
    }
    setBusy(true);
    try {
      await api(`/api/customers/${feedbackTarget.id}/feedback`, {
        method: "POST",
        body: JSON.stringify({
          summary: feedbackForm.summary,
          changeProposal: feedbackForm.changeProposal,
          occurredAt: feedbackForm.occurredAt || null,
        }),
      });
      toast.success("بازخورد در حلقهٔ پس از فروش ثبت شد.");
      setFeedbackForm({ ...EMPTY_FEEDBACK_FORM });
      await openFeedback(feedbackTarget);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ثبت بازخورد ناموفق بود.");
    } finally {
      setBusy(false);
    }
  };

  const submitFeedbackDelete = async () => {
    if (!feedbackDeleteTarget || !feedbackTarget) return;
    setBusy(true);
    try {
      await api(`/api/customers/${feedbackTarget.id}/feedback/${feedbackDeleteTarget.id}`, { method: "DELETE" });
      toast.success("ردیف بازخورد حذف شد.");
      setFeedbackDeleteTarget(null);
      await openFeedback(feedbackTarget);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "حذف بازخورد ناموفق بود.");
    } finally {
      setBusy(false);
    }
  };

  const perCustomer = metrics?.perCustomer ?? {};
  const opportunityTitle = (id: string | null) =>
    id ? (opportunities.find((o) => o.id === id)?.title ?? "فرصت حذف‌شده") : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="دفتر مشتریان"
        voiceClip="customers"
        description="تبدیل هرگز اینجا ذخیره نمی‌شود — از تراکنش‌های واقعی منتسب مشتق می‌شود؛ مشتریِ بدون پرداخت صادقانه «هنوز نه» می‌گیرد."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void load(filterStatus)} disabled={loading}>
              <RefreshCw className="size-4" aria-hidden="true" />
              تازه‌سازی
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus className="size-4" aria-hidden="true" />
              ثبت مشتری
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="کل مشتریان"
          value={data?.stats ? formatFa(data.stats.total) : "—"}
          icon={Users}
          definition={{
            formula: "شمارش ردیف‌های دفتر مشتریان کاربر (با فیلتر وضعیت فعال)",
            source: "GET /api/customers — جدول Customer",
          }}
        />
        <StatCard
          label="با تماس اول"
          value={data ? formatFa(contactedCount) : "—"}
          icon={MessageSquareText}
          definition={{
            formula: "شمارش مشتریانی که تاریخ تماس اول برایشان ثبت شده است",
            source: "GET /api/customers — ستون firstContactAt",
          }}
        />
        <StatCard
          label="پرداخت‌کننده"
          value={metrics ? formatFa(metrics.payingCustomers) : "—"}
          icon={Users}
          definition={{
            formula: "شمارش مشتریانی که دست‌کم یک پرداخت واقعی (ACTUAL COMPLETED) منتسب دارند",
            source: "تراکنش‌های واقعی دفتر مالی منتسب‌شده به مشتری",
          }}
        />
        <StatCard
          label="میانگین درآمد هر پرداخت‌کننده"
          value={metrics ? money(metrics.arpc) : "—"}
          icon={Users}
          definition={{
            formula: "مجموع دریافتی واقعی ÷ تعداد مشتریان پرداخت‌کننده — مشتریانِ بدون پرداخت هرگز در این میانگین ادغام نمی‌شوند",
            source: "تراکنش‌های INCOME / ACTUAL / COMPLETED منتسب‌شده به مشتریان",
          }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="h-10 w-44" aria-label="فیلتر وضعیت مشتری">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه وضعیت‌ها</SelectItem>
            <SelectItem value="LEAD">سرنخ</SelectItem>
            <SelectItem value="ACTIVE">فعال</SelectItem>
            <SelectItem value="CHURNED">ازدست‌رفته</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          «تماس اول» یعنی رکورد، نه ایمیلِ فرستاده‌شده — نقشهٔ راه اولین مشتری فقط رکورد واقعی را می‌بیند.
        </p>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>مشتری</TableHead>
                <TableHead>وضعیت</TableHead>
                <TableHead className="hidden md:table-cell">فرصت مرتبط</TableHead>
                <TableHead className="hidden md:table-cell">تماس اول</TableHead>
                <TableHead>دریافتی واقعی</TableHead>
                <TableHead className="hidden sm:table-cell">اولین پرداخت</TableHead>
                <TableHead className="text-left">اقدام</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <TableRow key={`skeleton-${i}`}>
                    <TableCell colSpan={7}>
                      <Skeleton className="h-8 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : (data?.customers ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7}>
                    <EmptyState
                      icon={Users}
                      title="هنوز مشتری‌ای در دفتر نیست."
                      hint="اولین مشتری بالقوه را ثبت کنید؛ تماس و بازخورد را روی همان ردیف بنویسید و نقشهٔ راه اولین مشتری از همین رکوردها بالا می‌آید."
                      action={
                        <Button size="sm" onClick={openCreate}>
                          <Plus className="size-4" aria-hidden="true" />
                          ثبت اولین مشتری
                        </Button>
                      }
                    />
                  </TableCell>
                </TableRow>
              ) : (
                (data?.customers ?? []).map((c) => {
                  const m = perCustomer[c.id];
                  return (
                    <TableRow key={c.id}>
                      <TableCell>
                        <p className="font-medium">{c.displayName}</p>
                        {c.contactNote ? (
                          <p className="mt-0.5 text-xs text-muted-foreground">{c.contactNote}</p>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={c.status === "ACTIVE" ? "default" : c.status === "CHURNED" ? "destructive" : "secondary"}
                        >
                          {STATUS_LABELS[c.status] ?? c.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden max-w-48 truncate md:table-cell" title={opportunityTitle(c.opportunityId) ?? undefined}>
                        {opportunityTitle(c.opportunityId) ?? "—"}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {c.firstContactAt ? formatDateFa(c.firstContactAt, "Asia/Tehran") : "—"}
                      </TableCell>
                      <TableCell>
                        {m && m.receivedCount > 0 ? (
                          <span className="font-medium">{money(m.receivedRevenue)}</span>
                        ) : (
                          <span className="text-muted-foreground">هنوز نه</span>
                        )}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        {m?.firstRevenueAt ? formatDateFa(m.firstRevenueAt, "Asia/Tehran") : "هنوز نه"}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="sm" onClick={() => void openFeedback(c)} aria-label={`بازخورد ${c.displayName}`}>
                            <MessageSquareText className="size-4" aria-hidden="true" />
                            بازخورد
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => openEdit(c)} aria-label={`ویرایش ${c.displayName}`}>
                            <Pencil className="size-4" aria-hidden="true" />
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(c)} aria-label={`حذف ${c.displayName}`}>
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {hasMore ? (
        <p className="text-xs text-muted-foreground">
          فقط ۱۰۰ ردیف اول نشان داده شده است — دفتر بلندتر است؛ برای یافتن ردیف‌های قدیمی‌تر از فیلتر وضعیت استفاده کنید.
        </p>
      ) : null}

      {/* ── Create / edit dialog ── */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              {editTarget ? "ویرایش مشتری" : "ثبت مشتری"}
              <VoiceGuide clip="customers" compact />
            </DialogTitle>
            <DialogDescription>
              همهٔ توصیف‌ها متنِ خودِ کاربرند — هیچ فیلدی از دادهٔ بیرون یا مدل پر نمی‌شود. «تماس اول» را فقط وقتی ثبت کنید که واقعاً تماس گرفته‌اید.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="cust-name">نام مشتری</Label>
              <Input
                id="cust-name"
                value={form.displayName}
                onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
                placeholder="مثلاً فروشگاه نگین یا آقای رضایی"
                maxLength={120}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="cust-status">وضعیت</Label>
                <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}>
                  <SelectTrigger id="cust-status" aria-label="وضعیت مشتری">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LEAD">سرنخ</SelectItem>
                    <SelectItem value="ACTIVE">فعال</SelectItem>
                    <SelectItem value="CHURNED">ازدست‌رفته</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cust-source">منبع</Label>
                <Select value={form.source} onValueChange={(v) => setForm((f) => ({ ...f, source: v }))}>
                  <SelectTrigger id="cust-source" aria-label="منبع مشتری">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MANUAL">دستی</SelectItem>
                    <SelectItem value="OPPORTUNITY">از فرصت</SelectItem>
                    <SelectItem value="REFERRAL">معرفی</SelectItem>
                    <SelectItem value="MARKETPLACE">مارکت‌پلیس</SelectItem>
                    <SelectItem value="DIRECT">تماس مستقیم</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="cust-channel">کانال جذب</Label>
              <Input
                id="cust-channel"
                value={form.acquisitionChannel}
                onChange={(e) => setForm((f) => ({ ...f, acquisitionChannel: e.target.value }))}
                placeholder="مثلاً اینستاگرام یا معرفی دوست مشترک"
                maxLength={120}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="cust-contact">یادداشت تماس</Label>
              <Input
                id="cust-contact"
                value={form.contactNote}
                onChange={(e) => setForm((f) => ({ ...f, contactNote: e.target.value }))}
                placeholder="شماره، نشانی یا هر راه رسیدن به این مشتری"
                maxLength={500}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="cust-first-contact">تاریخ تماس اول (اختیاری)</Label>
                <JalaliDateInput
                  id="cust-first-contact"
                  mode="day"
                  ariaLabel="تاریخ تماس اول"
                  value={form.firstContactAt}
                  onChange={(v) => setForm((f) => ({ ...f, firstContactAt: v }))}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cust-opportunity">فرصت مرتبط (اختیاری)</Label>
                <Select value={form.opportunityId} onValueChange={(v) => setForm((f) => ({ ...f, opportunityId: v }))}>
                  <SelectTrigger id="cust-opportunity" aria-label="فرصت مرتبط">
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
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="cust-project">پروژه مرتبط (اختیاری)</Label>
              <Select value={form.projectId} onValueChange={(v) => setForm((f) => ({ ...f, projectId: v }))}>
                <SelectTrigger id="cust-project" aria-label="پروژه مرتبط">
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
            <div className="grid gap-2">
              <Label htmlFor="cust-notes">ملاحظات و بازخورد آزاد</Label>
              <Textarea
                id="cust-notes"
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="هر چه از این مشتری می‌دانید — برای بازخورد ساختاریافته از دکمهٔ «بازخورد» روی ردیف استفاده کنید."
                rows={3}
                maxLength={2000}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={busy}>
              انصراف
            </Button>
            <Button onClick={() => void submitForm()} disabled={busy || !form.displayName.trim()}>
              {editTarget ? "ذخیرهٔ تغییرات" : "ثبت مشتری"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── The structured post-sale feedback loop ── */}
      <Dialog open={feedbackTarget !== null} onOpenChange={(open) => !open && setFeedbackTarget(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              بازخورد پس از فروش — {feedbackTarget?.displayName}
              <VoiceGuide clip="customers" compact />
            </DialogTitle>
            <DialogDescription>
              یک ردیف = یک گفت‌وگوی واقعی: مشتری چه گفت و پیشنهاد شما چه تغییری است. ثبتِ بازخورد گام «ثبت بازخورد» نقشهٔ راه را کامل می‌کند، اما «بهبود پیشنهاد» فقط با نشانهٔ عینی (پرداخت دوم یا مشتری ماندگار) کامل می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="fb-summary">مشتری چه گفت؟</Label>
              <Textarea
                id="fb-summary"
                value={feedbackForm.summary}
                onChange={(e) => setFeedbackForm((f) => ({ ...f, summary: e.target.value }))}
                placeholder="خلاصهٔ واقعی حرف مشتری — نه برداشت دلخواه شما"
                rows={3}
                maxLength={2000}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="fb-proposal">چه تغییری در پیشنهاد می‌دهید؟ (اختیاری)</Label>
              <Textarea
                id="fb-proposal"
                value={feedbackForm.changeProposal}
                onChange={(e) => setFeedbackForm((f) => ({ ...f, changeProposal: e.target.value }))}
                placeholder="مثلاً قیمت را پله‌ای می‌کنم یا نمونهٔ کوچک‌تری ارائه می‌دهم"
                rows={2}
                maxLength={2000}
              />
            </div>
            <div className="grid gap-2 sm:max-w-xs">
              <Label htmlFor="fb-date">تاریخ گفت‌وگو (اختیاری)</Label>
              <JalaliDateInput
                id="fb-date"
                mode="day"
                ariaLabel="تاریخ گفت‌وگوی بازخورد"
                value={feedbackForm.occurredAt}
                onChange={(v) => setFeedbackForm((f) => ({ ...f, occurredAt: v }))}
              />
            </div>
            <Button onClick={() => void submitFeedback()} disabled={busy || !feedbackForm.summary.trim()}>
              ثبت بازخورد
            </Button>
            <div className="space-y-2">
              <p className="text-sm font-medium">دفتر بازخورد این مشتری</p>
              {feedbacks === null ? (
                <Skeleton className="h-16 w-full" />
              ) : feedbacks.length === 0 ? (
                <EmptyState
                  icon={MessageSquareText}
                  title="هنوز بازخوردی ثبت نشده است."
                  hint="پس از هر تماس یا فروش، همان چه که مشتری واقعاً گفت را همین‌جا بنویسید."
                />
              ) : (
                feedbacks.map((fb) => (
                  <div key={fb.id} className="rounded-lg border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm">{fb.summary}</p>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setFeedbackDeleteTarget(fb)}
                        aria-label="حذف بازخورد"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                    {fb.changeProposal ? (
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        <span className="font-medium">تغییر پیشنهادی:</span> {fb.changeProposal}
                      </p>
                    ) : null}
                    <p className="mt-1.5 text-[10.5px] text-muted-foreground">
                      {fb.occurredAt ? formatDateFa(fb.occurredAt, "Asia/Tehran") : formatDateFa(fb.createdAt, "Asia/Tehran")}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Deletes ── */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="حذف مشتری"
        description={`«${deleteTarget?.displayName}» حذف می‌شود. تراکنش‌های منتسب حذف نمی‌شوند — بی‌مشتری می‌شوند و تاریخچهٔ پول دست‌نخورده می‌ماند؛ بازخوردهای همین مشتری هم حذف می‌شوند.`}
        confirmLabel="حذف"
        destructive
        onConfirm={() => submitDelete()}
      />
      <ConfirmDialog
        open={feedbackDeleteTarget !== null}
        onOpenChange={(open) => !open && setFeedbackDeleteTarget(null)}
        title="حذف ردیف بازخورد"
        description="این ردیف از دفتر بازخورد حذف می‌شود؛ اگر گام «ثبت بازخورد» نقشهٔ راه فقط با همین ردیف کامل شده بود، صادقانه به عقب برمی‌گردد."
        confirmLabel="حذف"
        destructive
        onConfirm={() => submitFeedbackDelete()}
      />
    </div>
  );
}
