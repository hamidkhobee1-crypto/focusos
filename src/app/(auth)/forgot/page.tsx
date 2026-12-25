"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, Mail } from "lucide-react";
import { toast } from "@/lib/toast";
import { normalizeDigits } from "@/lib/ai/helpers";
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
import { api, ApiClientError } from "@/components/shared/api-client";

/**
 * Wave 0.28.0 — /forgot. Two honest recovery paths from one card:
 *  - EMAIL: request a one-time 30-minute reset link. The deployment may
 *    honestly NOT have the mail channel configured — the server answers
 *    503 EMAIL_NOT_CONFIGURED and this page shows its real message plus
 *    the working alternative (the recovery-code path below).
 *  - CODE: an in-app recovery code generated earlier in Settings → the
 *    server verifies + consumes it and hands back a reset token; this
 *    page hands off to /reset?token=… for the new password.
 * A code may contain Persian/Arabic digits (Persian keyboard) — they are
 * folded client-side AND server-side before verification.
 */
function ForgotForm() {
  const router = useRouter();
  const [mode, setMode] = React.useState<"email" | "code">("email");
  const [email, setEmail] = React.useState("");
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [emailNotice, setEmailNotice] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setEmailNotice(null);
    setBusy(true);
    try {
      if (mode === "email") {
        await api<{ channel: string; delivered: boolean }>("/api/auth/password/forgot", {
          method: "POST",
          body: JSON.stringify({ channel: "email", email }),
          // The generic success is the HONEST success: the same answer for
          // every address means silence never becomes an account oracle.
        });
        setEmailNotice(
          "اگر این ایمیل در سیستم ثبت شده باشد، لینک بازیابی ارسال شد؛ پوشهٔ هرزنامه را هم بررسی کنید. لینک ۳۰ دقیقه معتبر است و فقط یک بار قابل استفاده است."
        );
        setBusy(false);
        return;
      }
      const result = await api<{ channel: string; resetToken: string }>(
        "/api/auth/password/forgot",
        {
          method: "POST",
          body: JSON.stringify({ channel: "code", email, code: normalizeDigits(code) }),
        }
      );
      router.push(`/reset?token=${encodeURIComponent(result.resetToken)}`);
    } catch (err) {
      const message =
        err instanceof ApiClientError && err.code === "EMAIL_NOT_CONFIGURED"
          ? `${err.message}`
          : err instanceof Error
            ? err.message
            : "خطای شبکه — دوباره تلاش کنید";
      setError(message);
      toast.error(message);
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1.5">
            <CardTitle>فراموشی گذرواژه</CardTitle>
            <CardDescription>
              دو راه واقعی برای بازگشت به حساب: لینک ایمیلی یک‌بارمصرف، یا کد بازیابی که در تنظیمات ساخته‌اید.
            </CardDescription>
          </div>
          <VoiceGuide clip="forgot" compact className="mt-1" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="mb-4 grid grid-cols-2 gap-2" role="tablist" aria-label="روش بازیابی">
          <Button
            type="button"
            variant={mode === "email" ? "default" : "outline"}
            className="h-10"
            onClick={() => {
              setMode("email");
              setError(null);
              setEmailNotice(null);
            }}
          >
            <Mail className="size-4" aria-hidden="true" />
            لینک ایمیلی
          </Button>
          <Button
            type="button"
            variant={mode === "code" ? "default" : "outline"}
            className="h-10"
            onClick={() => {
              setMode("code");
              setError(null);
              setEmailNotice(null);
            }}
          >
            <KeyRound className="size-4" aria-hidden="true" />
            کد بازیابی دارم
          </Button>
        </div>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="forgot-email">ایمیل حساب</Label>
            <Input
              id="forgot-email"
              type="email"
              dir="ltr"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          {mode === "code" ? (
            <div className="space-y-2">
              <Label htmlFor="forgot-code">کد بازیابی</Label>
              <Input
                id="forgot-code"
                dir="ltr"
                autoComplete="off"
                placeholder="XXXX-XXXX"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
              <p className="text-xs text-muted-foreground">
                کد ۸ نویسه‌ای که هنگام ساخت در تنظیمات یک بار نشان داده شد؛ خط تیره و ارقام فارسی هم پذیرفته می‌شود.
              </p>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          {emailNotice ? (
            <p role="status" className="text-sm text-muted-foreground">
              {emailNotice}
            </p>
          ) : null}
          <Button type="submit" className="h-11 w-full" disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {mode === "email" ? "ارسال لینک بازیابی" : "بررسی کد بازیابی"}
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-muted-foreground">
          گذرواژه‌تان به یادتان آمد؟{" "}
          <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
            بازگشت به ورود
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

export default function ForgotPage() {
  return <ForgotForm />;
}
