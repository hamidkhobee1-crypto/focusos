"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { VoiceGuide } from "@/components/shared/voice-guide";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/components/shared/api-client";

/**
 * Wave 0.28.0 — /reset. Consumes a one-time reset token (from the email
 * link or the in-app recovery-code path) and sets the new password.
 *
 * Honest dead-end: WITHOUT a token in the URL there is nothing to consume
 * — the page says so plainly instead of rendering a form that can only
 * fail. With a token: client-side rules mirror the server (≥10 chars,
 * letter + digit), success auto-signs-in this device (the server bumps
 * sessionVersion, revoking every other session) and lands on /dashboard.
 */
function ResetForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 10 || !/[A-Za-z\u0600-\u06FF]/.test(password) || !/\d/.test(password)) {
      const message = "گذرواژه باید حداقل ۱۰ نویسه و شامل حرف و رقم باشد.";
      setError(message);
      toast.error(message);
      return;
    }
    if (password !== confirm) {
      const message = "تکرار گذرواژه مطابقت ندارد.";
      setError(message);
      toast.error(message);
      return;
    }
    setBusy(true);
    try {
      await api<{ reset: boolean; autoLogin: boolean }>("/api/auth/password/reset", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      });
      toast.success("گذرواژه بازنشانی شد — وارد حساب شدید");
      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "خطای شبکه — دوباره تلاش کنید";
      setError(message);
      toast.error(message);
      setBusy(false);
    }
  };

  if (!token) {
    // Honest dead-end — a link without its token cannot be repaired here.
    return (
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1.5">
              <CardTitle>لینک بازیابی یافت نشد</CardTitle>
              <CardDescription>
                برای بازنشانی گذرواژه به لینک یک‌بارمصرف نیاز است — این صفحه بدون آن کاری برای انجام ندارد.
              </CardDescription>
            </div>
            <VoiceGuide clip="reset" compact className="mt-1" />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            لینک‌های بازیابی ۳۰ دقیقه معتبرند و فقط یک بار قابل استفاده‌اند. از صفحهٔ «فراموشی گذرواژه» یک لینک تازه بگیرید یا اگر کد بازیابی دارید همان‌جا مسیر کد را انتخاب کنید.
          </p>
          <Button asChild className="h-11 w-full">
            <Link href="/forgot">رفتن به فراموشی گذرواژه</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1.5">
            <CardTitle>بازنشانی گذرواژه</CardTitle>
            <CardDescription>
              گذرواژهٔ تازه انتخاب کنید؛ همهٔ نشست‌های دیگر دستگاه‌ها بلافاصله باطل می‌شوند و همین دستگاه وارد حساب می‌ماند.
            </CardDescription>
          </div>
          <VoiceGuide clip="reset" compact className="mt-1" />
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="reset-password">گذرواژهٔ جدید</Label>
            <Input
              id="reset-password"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="reset-confirm">تکرار گذرواژهٔ جدید</Label>
            <Input
              id="reset-confirm"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
            />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <Button type="submit" className="h-11 w-full" disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <KeyRound className="size-4" aria-hidden="true" />}
            بازنشانی گذرواژه
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default function ResetPage() {
  return (
    <React.Suspense fallback={null}>
      <ResetForm />
    </React.Suspense>
  );
}
