"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, CheckCheck, Clock, Pencil, Plus, RefreshCw, TrendingUp, Wallet } from "lucide-react";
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
import { SmartFillButton } from "@/components/shared/smart-fill-button";
import { PageHeader } from "@/components/shared/page-header";
import { AiInsightButton } from "@/components/shared/ai-insight-button";
import { VoiceGuide } from "@/components/shared/voice-guide";
import { Pager, type PagerInfo } from "@/components/shared/pager";
import { StatCard } from "@/components/shared/stat-card";
import { api } from "@/components/shared/api-client";
import { JalaliDateInput } from "@/components/shared/jalali-date-input";
import { currencyLabel, formatDateTimeFa, formatFa } from "@/components/shared/format";
import type {
  CustomersListResponse,
  FinanceListResponse,
  FinanceTx,
  ProjectsListResponse,
} from "@/components/shared/api-types";

// P1 wave 0.30.0 — the five revenue states in one honest ladder. A deal
// progresses by UPDATING the same row's kind (committed → invoiced →
// received), never by duplicating rows — so the buckets never double-count.
const KIND_LABELS: Record<string, string> = {
  ACTUAL: "واقعی",
  ESTIMATED: "برآوردی",
  POTENTIAL: "بالقوه",
  COMMITTED: "تعهدشده",
  INVOICED: "فاکتورشده",
};

export default function FinancePage() {
  // Wave #85 — the ledger unit is TOMAN (the 2026-12-18 migration converted
  // every legacy IRR row ÷10); amounts are labeled with the LEDGER unit, not
  // a display preference — a label must never lie about what was counted.
  const currency = "TOMAN";
  const [data, setData] = React.useState<FinanceListResponse | null>(null);
  const [projects, setProjects] = React.useState<{ id: string; title: string }[]>([]);
  // P1 wave 0.30.0 — attribution pickers (customers + opportunities)
  const [customers, setCustomers] = React.useState<{ id: string; displayName: string }[]>([]);
  const [opportunities, setOpportunities] = React.useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [filterType, setFilterType] = React.useState("ALL");
  const [filterStatus, setFilterStatus] = React.useState("ALL");
  const [filterKind, setFilterKind] = React.useState("ALL");
  const [financePage, setFinancePage] = React.useState(1);
  const [financePager, setFinancePager] = React.useState<PagerInfo | null>(null);
  const [editTarget, setEditTarget] = React.useState<FinanceTx | null>(null);
  const [settleTarget, setSettleTarget] = React.useState<FinanceTx | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<FinanceTx | null>(null);
  const [form, setForm] = React.useState({
    type: "INCOME",
    status: "COMPLETED",
    kind: "ACTUAL",
    amount: "",
    category: "",
    description: "",
    occurredAt: new Date().toISOString().slice(0, 10),
    projectId: "NONE",
    customerId: "NONE",
    opportunityId: "NONE",
    revenueModel: "",
    acquisitionChannel: "",
  });

  const money = (n: number) => `${formatFa(n)} ${currencyLabel(currency)}`;

  const query = React.useMemo(() => {
    const params = new URLSearchParams();
    if (filterType !== "ALL") params.set("type", filterType);
    if (filterStatus !== "ALL") params.set("status", filterStatus);
    if (filterKind !== "ALL") params.set("kind", filterKind);
    // Phase F: real pagination — the UI always requests a page so older
    // transactions stay reachable without the backup export.
    params.set("page", String(financePage));
    params.set("pageSize", "50");
    return params.toString();
  }, [filterType, filterStatus, filterKind, financePage]);

  const applyResponse = React.useCallback((res: FinanceListResponse) => {
    setData(res);
    setFinancePager(
      typeof res.page === "number"
        ? {
            page: res.page,
            pageSize: typeof res.pageSize === "number" ? res.pageSize : 50,
            hasMore: res.hasMore === true,
          }
        : null
    );
  }, []);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<FinanceListResponse>(`/api/finance${query ? `?${query}` : ""}`);
      applyResponse(res);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, [query, applyResponse]);

  React.useEffect(() => {
    void api<ProjectsListResponse>("/api/projects")
      .then((res) =>
        setProjects((res.projects ?? []).map((p) => ({ id: p.id, title: p.title })))
      )
      .catch(() => setProjects([]));
    // P1 wave 0.30.0 — attribution pickers load silently; an empty picker is
    // honest (nothing recorded yet), never a placeholder button.
    void api<CustomersListResponse>("/api/customers")
      .then((res) =>
        setCustomers((res.customers ?? []).map((c) => ({ id: c.id, displayName: c.displayName })))
      )
      .catch(() => setCustomers([]));
    void api<{ opportunities: { id: string; title: string }[] }>("/api/opportunities")
      .then((res) =>
        setOpportunities((res.opportunities ?? []).map((o) => ({ id: o.id, title: o.title })))
      )
      .catch(() => setOpportunities([]));
  }, []);

  // Refetch with filters applied (summary follows the filter).
  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api<FinanceListResponse>(`/api/finance${query ? `?${query}` : ""}`)
      .then((res) => {
        if (!cancelled) applyResponse(res);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query, applyResponse]);

  // Filter changes always jump back to page 1.
  React.useEffect(() => {
    setFinancePage(1);
  }, [filterType, filterStatus, filterKind]);

  const submit = async () => {
    const amount = Number(form.amount);
    if (!Number.isInteger(amount) || amount <= 0) {
      toast.error("مبلغ باید عدد صحیح بزرگ‌تر از صفر باشد");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        type: form.type,
        status: form.status,
        kind: form.kind,
        amount,
        category: form.category,
        description: form.description,
        occurredAt: new Date(form.occurredAt).toISOString(),
        ...(form.projectId !== "NONE" ? { projectId: form.projectId } : {}),
        // P1 wave 0.30.0 — attribution: optional, user-owned, never AI-filled
        ...(form.customerId !== "NONE" ? { customerId: form.customerId } : {}),
        ...(form.opportunityId !== "NONE" ? { opportunityId: form.opportunityId } : {}),
        revenueModel: form.revenueModel.trim(),
        acquisitionChannel: form.acquisitionChannel.trim(),
      };
      if (editTarget) {
        await api(`/api/finance/${editTarget.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        toast.success("تراکنش به‌روزرسانی شد");
        setEditTarget(null);
      } else {
        await api("/api/finance", { method: "POST", body: JSON.stringify(payload) });
        toast.success("تراکنش ثبت شد");
      }
      setFormOpen(false);
      setForm((f) => ({ ...f, amount: "", category: "", description: "", revenueModel: "", acquisitionChannel: "" }));
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (tx: FinanceTx) => {
    await api(`/api/finance/${tx.id}`, { method: "DELETE" });
    toast.success("تراکنش حذف شد");
    await load();
  };

  const openCreate = () => {
    setEditTarget(null);
    setForm({
      type: "INCOME",
      status: "COMPLETED",
      kind: "ACTUAL",
      amount: "",
      category: "",
      description: "",
      occurredAt: new Date().toISOString().slice(0, 10),
      projectId: "NONE",
      customerId: "NONE",
      opportunityId: "NONE",
      revenueModel: "",
      acquisitionChannel: "",
    });
    setFormOpen(true);
  };

  const openEdit = (tx: FinanceTx) => {
    setEditTarget(tx);
    setForm({
      type: tx.type,
      status: tx.status,
      kind: tx.kind ?? "ACTUAL",
      amount: String(tx.amount),
      category: tx.category ?? "",
      description: tx.description ?? "",
      occurredAt: tx.occurredAt.slice(0, 10),
      projectId: tx.projectId ?? "NONE",
      customerId: tx.customerId ?? "NONE",
      opportunityId: tx.opportunityId ?? "NONE",
      revenueModel: tx.revenueModel ?? "",
      acquisitionChannel: tx.acquisitionChannel ?? "",
    });
    setFormOpen(true);
  };

  const settle = async (tx: FinanceTx) => {
    await api(`/api/finance/${tx.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "COMPLETED" }),
    });
    toast.success("تسویه ثبت شد — مبلغ وارد درآمد دریافت‌شده/هزینه واقعی شد");
    setSettleTarget(null);
    await load();
  };

  const s = data?.summary;
  const projectTitle = (id: string | null) =>
    id ? (projects.find((p) => p.id === id)?.title ?? "—") : "—";

  return (
    <div className="space-y-6">
      <PageHeader
        title="مدیریت مالی"
        voiceClip="finance"
        description="درآمد بالقوه، دریافت‌شده و هزینه واقعی هرگز با هم ادغام نمی‌شوند؛ سود خالص فقط از درآمد دریافت‌شده محاسبه می‌شود."
        actions={
          <>
            <AiInsightButton section="finance" />
            <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              به‌روزرسانی
            </Button>
            <Button onClick={() => openCreate()} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              تراکنش جدید
            </Button>
          </>
        }
      />

      {financePager === null && data?.hasMore && (
        <p className="rounded-lg border border-accent/50 bg-accent/10 px-4 py-2 text-sm">
          بیش از ۲۰۰ تراکنش مطابق فیلتر فعلی دارید؛ برای سبک‌ماندن پاسخ فقط موارد اخیر نمایش داده می‌شود و موارد قدیمی‌تر از خروجی پشتیبان (تنظیمات ← پشتیبان‌گیری) در دسترس‌اند.
        </p>
      )}

      {/* Strict separation — the five revenue states + expenses/net, never merged */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-8">
        <StatCard label="درآمد بالقوه" value={s ? money(s.potentialRevenue) : "—"} icon={ArrowUpRight} />
        <StatCard label="درآمد برآوردی" value={s ? money(s.estimatedRevenue) : "—"} icon={TrendingUp} />
        <StatCard label="تعهدشده" value={s ? money(s.committedRevenue) : "—"} icon={Clock} />
        <StatCard label="فاکتورشده" value={s ? money(s.invoicedRevenue) : "—"} icon={TrendingUp} />
        <StatCard label="دریافت‌شده" value={s ? money(s.receivedRevenue) : "—"} icon={Wallet} tone="primary" />
        <StatCard label="در انتظار دریافت" value={s ? money(s.pendingReceivables) : "—"} icon={Clock} />
        <StatCard label="هزینه واقعی" value={s ? money(s.actualExpenses) : "—"} icon={ArrowDownLeft} />
        <StatCard
          label="سود خالص"
          value={s ? money(s.netProfit) : "—"}
          icon={Wallet}
          tone={s && s.netProfit < 0 ? "destructive" : "accent"}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="h-10 w-40" aria-label="فیلتر نوع">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه انواع</SelectItem>
            <SelectItem value="INCOME">درآمد</SelectItem>
            <SelectItem value="EXPENSE">هزینه</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="h-10 w-40" aria-label="فیلتر وضعیت">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه وضعیت‌ها</SelectItem>
            <SelectItem value="COMPLETED">تسویه‌شده</SelectItem>
            <SelectItem value="PENDING">در انتظار</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterKind} onValueChange={setFilterKind}>
          <SelectTrigger className="h-10 w-44" aria-label="فیلتر نوع رقم">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه انواع رقم</SelectItem>
            <SelectItem value="ACTUAL">واقعی</SelectItem>
            <SelectItem value="ESTIMATED">برآوردی</SelectItem>
            <SelectItem value="POTENTIAL">بالقوه</SelectItem>
            <SelectItem value="COMMITTED">تعهدشده</SelectItem>
            <SelectItem value="INVOICED">فاکتورشده</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">تراکنش‌ها</CardTitle>
          <CardDescription>
            درآمد دریافت‌شده فقط با تراکنش تسویه‌شده ثبت می‌شود؛ «در انتظار» هرگز وارد سود نمی‌شود.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading && !data ? (
            <Skeleton className="h-48 w-full" />
          ) : !data || data.transactions.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="هنوز تراکنشی ثبت نشده است"
              hint="اولین درآمد یا هزینه واقعی خود را ثبت کنید تا سود خالص از داده واقعی محاسبه شود."
              action={
                <Button onClick={() => openCreate()} className="h-11">
                  <Plus className="size-4" aria-hidden="true" />
                  ثبت تراکنش
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>تاریخ</TableHead>
                    <TableHead>نوع</TableHead>
                    <TableHead>دسته</TableHead>
                    <TableHead>شرح</TableHead>
                    <TableHead>پروژه</TableHead>
                    <TableHead>انتساب</TableHead>
                    <TableHead>وضعیت</TableHead>
                    <TableHead className="text-left">مبلغ</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.transactions.map((tx) => (
                    <TableRow key={tx.id}>
                      <TableCell className="whitespace-nowrap text-xs">
                        {formatDateTimeFa(tx.occurredAt, "Asia/Tehran")}
                      </TableCell>
                      <TableCell>
                        <Badge variant={tx.type === "INCOME" ? "default" : "destructive"}>
                          {tx.type === "INCOME" ? "درآمد" : "هزینه"}
                        </Badge>
                        {tx.kind && tx.kind !== "ACTUAL" ? (
                          <Badge variant="outline" className="text-muted-foreground">
                            {KIND_LABELS[tx.kind] ?? tx.kind}
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs">{tx.category || "—"}</TableCell>
                      <TableCell className="max-w-52 truncate text-xs">{tx.description || "—"}</TableCell>
                      <TableCell className="max-w-40 truncate text-xs">
                        {tx.projectId ? (
                          <Link href={`/projects/${tx.projectId}`} className="text-primary underline-offset-2 hover:underline">
                            {projectTitle(tx.projectId)}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="max-w-40 truncate text-xs">
                        {tx.customerId || tx.opportunityId || tx.acquisitionChannel ? (
                          <div className="flex flex-col gap-0.5">
                            {tx.customerId ? (
                              <span className="text-foreground">
                                {customers.find((c) => c.id === tx.customerId)?.displayName ?? "مشتری حذف‌شده"}
                              </span>
                            ) : null}
                            {tx.opportunityId ? (
                              <span className="text-muted-foreground">
                                {opportunities.find((o) => o.id === tx.opportunityId)?.title ?? "فرصت حذف‌شده"}
                              </span>
                            ) : null}
                            {tx.acquisitionChannel ? (
                              <span className="text-muted-foreground">کانال: {tx.acquisitionChannel}</span>
                            ) : null}
                          </div>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={tx.status === "COMPLETED" ? "secondary" : "outline"}>
                          {tx.status === "COMPLETED" ? "تسویه‌شده" : "در انتظار"}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-left font-medium">
                        {money(tx.amount)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          {tx.status === "PENDING" ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-primary"
                              onClick={() => setSettleTarget(tx)}
                              aria-label="تسویه تراکنش"
                            >
                              <CheckCheck className="size-4" aria-hidden="true" />
                              تسویه
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEdit(tx)}
                            aria-label="ویرایش تراکنش"
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                            ویرایش
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive"
                            onClick={() => setDeleteTarget(tx)}
                            aria-label="حذف تراکنش"
                          >
                            حذف
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {!loading && financePager !== null && (data?.transactions?.length ?? 0) > 0 && (
        <Pager info={financePager} onPage={(p) => setFinancePage(p)} disabled={loading} />
      )}

      {/* Create/edit dialog */}
      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditTarget(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              {editTarget ? "ویرایش تراکنش" : "ثبت تراکنش مالی"}
              <VoiceGuide clip="finance-form" compact />
            </DialogTitle>
            <DialogDescription>
              مبلغ به تومان و به‌صورت عدد صحیح ثبت می‌شود. تراکنش «در انتظار» فقط پس از تسویه واقعی وارد سود می‌شود.
            </DialogDescription>
          </DialogHeader>
          {/* Wave 72 — «دریافت هوشمند» for the ledger too, with the honest
              boundary built in: the draft covers type / number-kind / category
              / wording ONLY — never the amount, the date or the settlement
              status, because those are facts only the user knows. */}
          {!editTarget ? (
            <SmartFillButton
              kind="finance-note"
              projectId={form.projectId !== "NONE" ? form.projectId : undefined}
              formHint={form.description}
              onApply={(fields) =>
                setForm((f) => ({
                  ...f,
                  type: fields.type === "INCOME" || fields.type === "EXPENSE" ? fields.type : f.type,
                  kind: fields.kind === "ACTUAL" || fields.kind === "ESTIMATED" || fields.kind === "POTENTIAL" ? fields.kind : f.kind,
                  category: typeof fields.category === "string" && fields.category.trim() ? fields.category : f.category,
                  description: typeof fields.description === "string" ? fields.description : f.description,
                }))
              }
              className="w-full"
            />
          ) : null}
          <div className="grid gap-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="tx-type">نوع</Label>
                <Select value={form.type} onValueChange={(v) => setForm((f) => ({ ...f, type: v }))}>
                  <SelectTrigger id="tx-type" aria-label="نوع تراکنش">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INCOME">درآمد</SelectItem>
                    <SelectItem value="EXPENSE">هزینه</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="tx-status">وضعیت</Label>
                <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}>
                  <SelectTrigger id="tx-status" aria-label="وضعیت تراکنش">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="COMPLETED">تسویه‌شده</SelectItem>
                    <SelectItem value="PENDING">در انتظار</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="tx-kind">نوع رقم (پنج وضعیت درآمد)</Label>
              <Select value={form.kind} onValueChange={(v) => setForm((f) => ({ ...f, kind: v }))}>
                <SelectTrigger id="tx-kind" aria-label="نوع رقم">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTUAL">واقعی — پول یا هزینه‌ی قطعی</SelectItem>
                  <SelectItem value="ESTIMATED">برآوردی — پیش‌بینی قابل دفاع</SelectItem>
                  <SelectItem value="POTENTIAL">بالقوه — رؤیای بازار</SelectItem>
                  <SelectItem value="COMMITTED">تعهدشده — قرارداد امضاشده</SelectItem>
                  <SelectItem value="INVOICED">فاکتورشده — فاکتور صادر شده</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                سود خالص فقط از درآمدهای «واقعیِ تسویه‌شده» منهای هزینه‌ی واقعی محاسبه می‌شود؛ برآوردی، بالقوه، تعهدشده و فاکتورشده هرگز داخل سود نمی‌روند. پیشرفت یک معامله (تعهد ← فاکتور ← دریافت) با ویرایش همین فیلد در همان تراکنش ثبت می‌شود، نه با ردیف تکراری.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="tx-amount">مبلغ (تومان)</Label>
                <Input
                  id="tx-amount"
                  inputMode="numeric"
                  value={form.amount}
                  onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value.replace(/[^\d]/g, "") }))}
                  placeholder="1200000"
                  dir="ltr"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tx-date">تاریخ وقوع</Label>
                {/* Decision #64 — the user enters dates in the Jalali calendar. */}
                <JalaliDateInput
                  id="tx-date"
                  mode="day"
                  ariaLabel="تاریخ وقوع"
                  value={form.occurredAt}
                  onChange={(v) => setForm((f) => ({ ...f, occurredAt: v }))}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="tx-project">پروژه (اختیاری)</Label>
              <Select value={form.projectId} onValueChange={(v) => setForm((f) => ({ ...f, projectId: v }))}>
                <SelectTrigger id="tx-project" aria-label="پروژه مرتبط">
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
            {/* P1 wave 0.30.0 — attribution: who and which opportunity this
                money is really tied to. Optional; empty stays empty. */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="tx-customer">مشتری (اختیاری)</Label>
                <Select value={form.customerId} onValueChange={(v) => setForm((f) => ({ ...f, customerId: v }))}>
                  <SelectTrigger id="tx-customer" aria-label="مشتری مرتبط">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">بدون مشتری</SelectItem>
                    {customers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.displayName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="tx-opportunity">فرصت (اختیاری)</Label>
                <Select value={form.opportunityId} onValueChange={(v) => setForm((f) => ({ ...f, opportunityId: v }))}>
                  <SelectTrigger id="tx-opportunity" aria-label="فرصت مرتبط">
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
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="tx-revenue-model">مدل درآمد (اختیاری)</Label>
                <Input
                  id="tx-revenue-model"
                  value={form.revenueModel}
                  onChange={(e) => setForm((f) => ({ ...f, revenueModel: e.target.value }))}
                  placeholder="اشتراک ماهانه، فروش مستقیم، سفارش‌سازی…"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tx-channel">کانال جذب (اختیاری)</Label>
                <Input
                  id="tx-channel"
                  value={form.acquisitionChannel}
                  onChange={(e) => setForm((f) => ({ ...f, acquisitionChannel: e.target.value }))}
                  placeholder="معرفی، جست‌وجوی محلی، شبکهٔ اجتماعی…"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="tx-category">دسته (اختیاری)</Label>
              <Input
                id="tx-category"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                placeholder="فروش، تبلیغات، زیرساخت…"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tx-desc">شرح (اختیاری)</Label>
              <Textarea
                id="tx-desc"
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="مبنا یا توضیح این تراکنش"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setFormOpen(false);
                setEditTarget(null);
              }}
              disabled={busy}
            >
              انصراف
            </Button>
            <Button onClick={() => void submit()} disabled={busy}>
              {editTarget ? "ذخیره تغییرات" : "ثبت تراکنش"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="حذف تراکنش"
        description="این تراکنش برای همیشه حذف می‌شود و سود خالص مجدداً محاسبه خواهد شد."
        confirmLabel="حذف کن"
        destructive
        onConfirm={async () => {
          if (deleteTarget) await remove(deleteTarget);
        }}
      />

      {/* Settle — only when the money actually moved; pending never enters profit */}
      <ConfirmDialog
        open={settleTarget !== null}
        onOpenChange={(open) => {
          if (!open) setSettleTarget(null);
        }}
        title="تسویهٔ تراکنش"
        description="با تسویه، این مبلغ از «در انتظار» خارج و در «دریافت‌شده» (برای درآمد) یا «هزینه واقعی» (برای هزینه) منظور می‌شود. فقط وقتی پول واقعاً جابه‌جا شده تسویه کنید."
        confirmLabel="تسویه شد"
        onConfirm={async () => {
          if (settleTarget) await settle(settleTarget);
        }}
      />
    </div>
  );
}
