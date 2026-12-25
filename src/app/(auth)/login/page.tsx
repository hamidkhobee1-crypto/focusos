"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { safeInternalNext } from "@/lib/safe-redirect";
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

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api<UserDto>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      // Reconciliation wave 0.27.1-E: the raw one-character prefix check
      // accepted protocol-relative ("//evil.com") — an open redirect. The
      // ONE safe resolver answers every hostile shape with the honest
      // fallback.
      router.replace(safeInternalNext(searchParams.get("next")));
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
            <CardTitle>ورود</CardTitle>
            <CardDescription>برای ادامه به حساب خود وارد شوید.</CardDescription>
          </div>
          <VoiceGuide clip="login" compact className="mt-1" />
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="login-email">ایمیل</Label>
            <Input
              id="login-email"
              type="email"
              dir="ltr"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="login-password">گذرواژه</Label>
            <Input
              id="login-password"
              type="password"
              dir="ltr"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <Button type="submit" className="h-11 w-full" disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            ورود
          </Button>
        </form>
        <p className="mt-4 text-center text-sm">
          <Link href="/forgot" className="font-medium text-primary underline-offset-4 hover:underline">
            فراموشی گذرواژه؟
          </Link>
        </p>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          حساب ندارید؟{" "}
          <Link href="/register" className="font-medium text-primary underline-offset-4 hover:underline">
            ساخت حساب
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense fallback={null}>
      <LoginForm />
    </React.Suspense>
  );
}
