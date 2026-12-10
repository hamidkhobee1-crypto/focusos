"use client";

// وضعیت هوش مصنوعی — ۲۰۲۶-۱۲-۱۱ ممیزی مستقل §۴.
// یک صفحهٔ صادقانه برای «AI اینجا واقعاً چطور کار می‌کند؟»: ارائه‌دهنده‌های
// پیکربندی‌شده (فقط بولی — کلید و نشانی پایه هرگز نمی‌آیند)، آخرین درخواست
// موفق/خطا، تجمیع ۲۴ ساعت (شمارش/تأخیر/توکن وقتی ارائه‌دهنده بدهد) و سلامت
// شمارندهٔ نرخ. بدون دادهٔ ساختگی: نبود رکورد = پیام صادقانهٔ خالی.

import * as React from "react";
import {
  Activity,
  Bot,
  CircleCheck,
  CircleX,
  Clock,
  Coins,
  Cpu,
  Gauge,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { api } from "@/components/shared/api-client";
import type { AiStatusPayload } from "@/lib/ai/health";

function faTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function StatusDot({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      {ok ? (
        <CircleCheck className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
      ) : (
        <CircleX className="size-4 text-muted-foreground" aria-hidden />
      )}
      {label}
    </span>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border bg-card px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-semibold">{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export default function AiStatusPage() {
  const [status, setStatus] = React.useState<AiStatusPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setStatus(await api<AiStatusPayload>("/api/ai/status"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطای نامشخص در دریافت وضعیت");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="وضعیت هوش مصنوعی"
        description="پیکربندی ارائه‌دهنده‌ها، آخرین درخواست موفق و خطا، و مصرف ۲۴ ساعت اخیر — همه از دفتر واقعی درخواست‌ها، بدون دادهٔ ساختگی."
        voiceClip="ai-status"
        actions={
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} aria-hidden />
            تازه‌سازی
          </Button>
        }
      />

      {loading && !status ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : error ? (
        <Card>
          <CardContent className="pt-6">
            <EmptyState
              icon={CircleX}
              title="دریافت وضعیت ناموفق بود"
              hint={error}
              action={
                <Button variant="outline" size="sm" onClick={() => void load()}>
                  تلاش دوباره
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : status ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Cpu className="size-4 text-primary" aria-hidden />
                ارائه‌دهنده‌ها
              </CardTitle>
              <CardDescription>
                وضعیت پیکربندی؛ کلیدها و نشانی پایه هرگز در این صفحه نشان داده نمی‌شوند.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
              <div className="rounded-lg border px-3 py-2">
                <StatusDot
                  ok={status.providers.workersAi.configured}
                  label={
                    status.providers.workersAi.configured
                      ? "Workers AI — فعال (بدون مدیریت کلید)"
                      : "Workers AI — در این استقرار در دسترس نیست"
                  }
                />
              </div>
              <div className="rounded-lg border px-3 py-2">
                <StatusDot
                  ok={status.providers.openaiCompatible.configured}
                  label={
                    status.providers.openaiCompatible.configured
                      ? `سرویس سازگار با OpenAI — فعال (مدل: ${status.providers.openaiCompatible.model ?? "—"})`
                      : "سرویس سازگار با OpenAI — پیکربندی نشده"
                  }
                />
              </div>
              <div className="rounded-lg border px-3 py-2 sm:col-span-2">
                <StatusDot
                  ok={status.rateLimitTable === "ok"}
                  label={
                    status.rateLimitTable === "ok"
                      ? "شمارندهٔ ماندگار محدودسازی نرخ — سالم"
                      : "شمارندهٔ ماندگار محدودسازی نرخ — خطا (فقط لایهٔ درون‌isolate فعال است)"
                  }
                />
              </div>
            </CardContent>
          </Card>

          {status.lastSuccess || status.lastError ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CircleCheck className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
                    آخرین درخواست موفق
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm">
                  {status.lastSuccess ? (
                    <ul className="space-y-1">
                      <li>
                        مسیر: <span className="font-mono text-xs">{status.lastSuccess.endpoint}</span>
                      </li>
                      <li>مدل: {status.lastSuccess.model ?? "ثبت نشده"}</li>
                      <li>
                        تأخیر: {status.lastSuccess.latencyMs ?? "—"}
                        {status.lastSuccess.latencyMs ? " میلی‌ثانیه" : ""}
                      </li>
                      <li>زمان: {faTime(status.lastSuccess.createdAt)}</li>
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">هنوز هیچ درخواست موفقی ثبت نشده است.</p>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CircleX className="size-4 text-rose-600 dark:text-rose-400" aria-hidden />
                    آخرین خطا
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm">
                  {status.lastError ? (
                    <ul className="space-y-1">
                      <li>
                        مسیر: <span className="font-mono text-xs">{status.lastError.endpoint}</span>
                      </li>
                      <li>
                        وضعیت:{" "}
                        <Badge variant={status.lastError.status === "TIMEOUT" ? "secondary" : "destructive"}>
                          {status.lastError.status}
                        </Badge>
                      </li>
                      <li>
                        مدل: {status.lastError.model ?? "—"}
                      </li>
                      <li className="break-all text-xs text-muted-foreground">
                        جزئیات: {status.lastError.error ?? "—"}
                      </li>
                      <li>زمان: {faTime(status.lastError.createdAt)}</li>
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">هنوز هیچ خطایی ثبت نشده است.</p>
                  )}
                </CardContent>
              </Card>
            </div>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="size-4 text-primary" aria-hidden />
                ۲۴ ساعت اخیر
              </CardTitle>
              <CardDescription>از دفتر درخواست‌های AI — فقط وقتی ارائه‌دهنده توکن بدهد شمرده می‌شود.</CardDescription>
            </CardHeader>
            <CardContent>
              {status.window24h.total === 0 && !status.lastSuccess && !status.lastError ? (
                <EmptyState
                  icon={Bot}
                  title="هنوز هیچ درخواست AI ثبت نشده است"
                  hint="اولین بار که یکی از قابلیت‌های هوشمند (دریافت ایده، رادار فرصت‌ها، دستیار و…) را به‌کار بیندازید، نتایجش اینجا شفاف می‌شود."
                />
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                  <Stat label="کل درخواست‌ها" value={String(status.window24h.total)} />
                  <Stat label="موفق" value={String(status.window24h.ok)} />
                  <Stat label="خطا" value={String(status.window24h.error)} />
                  <Stat label="مهلت‌گذشته" value={String(status.window24h.timeout)} />
                  <Stat
                    label="میانگین تأخیر موفق"
                    value={
                      status.window24h.avgLatencyMs !== null
                        ? `${status.window24h.avgLatencyMs} ms`
                        : "—"
                    }
                  />
                  <Stat
                    label="توکن ورودی/خروجی"
                    value={
                      status.window24h.tokensIn !== null || status.window24h.tokensOut !== null
                        ? `${status.window24h.tokensIn ?? 0} / ${status.window24h.tokensOut ?? 0}`
                        : "گزارش نشده"
                    }
                    hint="بسته به ارائه‌دهنده"
                  />
                </div>
              )}
            </CardContent>
          </Card>

          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="size-3.5" aria-hidden /> هیچ کلیدی در پاسخ یا صفحه نمی‌آید
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" aria-hidden /> ثبت هر درخواست با مهلت زمانی محدود و بدون کندکردن مسیر اصلی
            </span>
            <span className="inline-flex items-center gap-1">
              <Coins className="size-3.5" aria-hidden /> هزینهٔ توکن برای Workers AI منتشر نمی‌شود
            </span>
            <span className="inline-flex items-center gap-1">
              <Gauge className="size-3.5" aria-hidden /> خرابی AI هرگز قابلیت‌های غیر AI را از کار نمی‌اندازد
            </span>
          </div>
        </>
      ) : null}
    </div>
  );
}
