"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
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
import type { UserDto } from "@/components/shared/api-types";

function validatePassword(password: string): string | null {
  if (password.length < 10) return "گذرواژه باید حداقل ۱۰ نویسه باشد.";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "گذرواژه باید شامل حداقل یک حرف و یک رقم باشد.";
  }
  return null;
}

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const pwError = validatePassword(password);
    if (pwError) {
      setError(pwError);
      return;
    }
    setBusy(true);
    try {
      await api<UserDto>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ name, email, password }),
      });
      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "خطای شبکه — دوباره تلاش کنید";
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
            <CardTitle>ساخت حساب</CardTitle>
            <CardDescription>سیستم اجرای شخصی خود را راه‌اندازی کنید.</CardDescription>
          </div>
          <VoiceGuide clip="register" compact className="mt-1" />
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="register-name">نام</Label>
            <Input
              id="register-name"
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="register-email">ایمیل</Label>
            <Input
              id="register-email"
              type="email"
              dir="ltr"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="register-password">گذرواژه</Label>
            <Input
              id="register-password"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <p className="text-xs text-muted-foreground">
              حداقل ۱۰ نویسه؛ شامل حداقل یک حرف و یک رقم
            </p>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <Button type="submit" className="h-11 w-full" disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            ساخت حساب و ورود
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-muted-foreground">
          حساب دارید؟{" "}
          <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
            ورود
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
