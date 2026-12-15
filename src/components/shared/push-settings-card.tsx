"use client";

/**
 * Push settings card (wave #74 — «اعلان روی گوشی»): the settings-page face of
 * REAL phone delivery. Self-contained like AgentSettingsCard: fetches /api/push
 * itself and renders the three honest truths —
 *  1. server truth (VAPID configured or push is OFF — no fake enable button);
 *  2. browser truth (push APIs available? iOS requires an installed PWA);
 *  3. device truth (this device subscribed? which devices exist? did the last
 *     delivery really succeed? — lastSentAt/lastError verbatim).
 * Buttons: enable on THIS device (permission + subscribe), a REAL test send,
 * and turning THIS device off. RTL, mobile-first, theme-safe tokens only.
 */

import * as React from "react";
import { Bell, BellOff, Loader2, SendHorizontal } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  disablePushOnThisDevice,
  enablePushOnThisDevice,
  getPushSupport,
  currentPermission,
  type PushSupport,
} from "@/lib/push-client";
import { formatDateFa } from "@/components/shared/format";

interface PushSubscriptionView {
  id: string;
  deviceLabel: string;
  userAgent: string;
  endpointHost: string;
  lastSentAt: string | null;
  lastError: string | null;
  createdAt: string;
}

interface PushState {
  data?: {
    configured: boolean;
    publicKey: string | null;
    maxSubscriptions: number;
    subscriptions: PushSubscriptionView[];
  };
}

export function PushSettingsCard() {
  const [state, setState] = React.useState<PushState["data"] | null>(null);
  const [support, setSupport] = React.useState<PushSupport | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const payload = (await fetch("/api/push").then((r) => {
        if (!r.ok) throw new Error("push state fetch failed");
        return r.json();
      })) as PushState;
      setState(payload.data ?? null);
      setFailed(false);
    } catch {
      setFailed(true);
    }
    setSupport(await getPushSupport());
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const enable = async () => {
    setBusy("enable");
    try {
      const result = await enablePushOnThisDevice();
      if (result.ok) {
        toast.success("اعلان روی همین دستگاه فعال شد؛ از حالا پیام‌ها به گوشی می‌رسند.");
      } else {
        toast.error(result.error ?? "فعال‌سازی اعلان ناموفق بود.");
      }
      await load();
    } finally {
      setBusy(null);
    }
  };

  const disable = async () => {
    setBusy("disable");
    try {
      const result = await disablePushOnThisDevice();
      if (result.ok) {
        toast.success("اعلان این دستگاه قطع شد.");
      } else {
        toast.error(result.error ?? "قطع اعلان ناموفق بود.");
      }
      await load();
    } finally {
      setBusy(null);
    }
  };

  const sendTest = async () => {
    setBusy("test");
    try {
      const response = await fetch("/api/push/test", { method: "POST" });
      const payload = (await response.json().catch(() => null)) as {
        data?: { total: number; sent: number; failed: number; pruned: number; honestNote?: string | null };
        error?: { message?: string };
      } | null;
      if (!response.ok) {
        toast.error(payload?.error?.message ?? "ارسال آزمایشی ناموفق بود.");
      } else if (payload?.data) {
        const { sent, failed, pruned, total } = payload.data;
        if (total === 0) toast.error("هیچ دستگاهی ثبت نشده است؛ ابتدا اعلان را فعال کنید.");
        else if (sent > 0 && failed === 0) toast.success(`اعلان آزمایشی به ${sent} دستگاه ارسال شد.`);
        else toast.error(`صادقانه: ${sent} ارسال‌شده، ${failed} ناموفق، ${pruned} حذف‌شده.`);
      }
      await load();
    } finally {
      setBusy(null);
    }
  };

  const configured = state?.configured ?? false;
  const permission = support?.permission ?? currentPermission();
  const subscribed = support?.pushAvailable && permission === "granted";

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Bell className="size-4" aria-hidden="true" />
          اعلان روی گوشی
        </CardTitle>
        <CardDescription>
          پیام‌های سیستم (ددلاین‌ها، وظایف عقب‌افتاده، ادغام ایده‌ها و …) به‌عنوان اعلان واقعی گوشی می‌رسند — حتی وقتی هیچ برگه‌ای از فوکوس‌او‌اس باز نیست.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {failed && !state ? (
          <p className="text-sm text-muted-foreground">وضعیت اعلان از سرور گرفته نشد — کمی بعد دوباره تلاش کنید.</p>
        ) : !state ? (
          <div className="space-y-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : !configured ? (
          <p className="text-sm leading-6 text-muted-foreground">
            اعلان پوش روی سرور تنظیم نشده است (کلیدهای VAPID روی Worker موجود نیست) — تا پیش از تنظیم، فعال‌سازی صادقانه غیرفعال می‌ماند و هیچ دکمه‌ای نمایش داده نمی‌شود که ادعای کاری بدون پشتوانه داشته باشد.
          </p>
        ) : (
          <>
            {!support ? (
              <Skeleton className="h-4 w-1/2" />
            ) : !support.pushAvailable ? (
              <p className="text-sm leading-6 text-amber-600 dark:text-amber-400">{support.reason}</p>
            ) : (
              <>
                <div className="flex flex-col gap-2 sm:flex-row">
                  {!subscribed ? (
                    <Button onClick={enable} disabled={busy !== null} className="w-full sm:w-auto">
                      {busy === "enable" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Bell className="size-4" aria-hidden="true" />}
                      فعال‌سازی اعلان روی همین دستگاه
                    </Button>
                  ) : (
                    <Button variant="outline" onClick={disable} disabled={busy !== null} className="w-full sm:w-auto">
                      {busy === "disable" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <BellOff className="size-4" aria-hidden="true" />}
                      قطع اعلان این دستگاه
                    </Button>
                  )}
                  <Button variant="outline" onClick={sendTest} disabled={busy !== null} className="w-full sm:w-auto">
                    {busy === "test" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <SendHorizontal className="size-4" aria-hidden="true" />}
                    ارسال اعلان آزمایشی
                  </Button>
                </div>
                {state.subscriptions.length === 0 ? (
                  <p className="text-xs leading-6 text-muted-foreground">
                    هنوز هیچ دستگاهی ثبت نشده است؛ با «فعال‌سازی اعلان روی همین دستگاه» شروع کنید.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">
                      دستگاه‌های ثبت‌شده ({state.subscriptions.length} از سقف {state.maxSubscriptions}):
                    </p>
                    <ul className="space-y-2">
                      {state.subscriptions.map((s) => (
                        <li key={s.id} className="rounded-lg border border-border bg-card p-3 text-xs leading-6">
                          <span className="font-medium">{s.deviceLabel || "دستگاه"}</span>
                          {s.endpointHost ? <span className="text-muted-foreground"> — سرویس {s.endpointHost}</span> : null}
                          <br />
                          <span className="text-muted-foreground">
                            ثبت: {formatDateFa(s.createdAt, "Asia/Tehran")}
                            {s.lastSentAt ? ` • آخرین ارسال موفق: ${formatDateFa(s.lastSentAt, "Asia/Tehran")}` : ""}
                          </span>
                          {s.lastError ? (
                            <>
                              <br />
                              <span className="text-destructive">آخرین خطا: {s.lastError}</span>
                            </>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
            <p className="text-xs leading-6 text-muted-foreground">
              مرز صادقانه: در iOS اعلان پوش فقط برای برنامهٔ نصب‌شده (افزودن به صفحهٔ اصلی، iOS ۱۶٫۴ به بعد) کار می‌کند؛ در اندروید کروم و دسکتاپ‌های مدرن بدون نصب هم کار می‌کند. اجازهٔ اعلان فقط با کلیک صریح شما گرفته می‌شود و هر ارسال ناامید در فهرست بالا به‌صورت واقعی ثبت می‌شود — هیچ «تحویل‌شده» جعل نمی‌شود.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
