"use client";

/**
 * Agent proposals card (hardening wave) — the visible half of the REAL
 * approval flow. COPILOT's proposals wait here; the user approves (the
 * server executes them idempotently) or rejects them. This is the server-side
 * truth that replaced the old client-side "confirmation" claim: until the
 * user answers, NOTHING has happened.
 */

import * as React from "react";
import { Check, Bot, Loader2, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiClientError } from "@/components/shared/api-client";

interface Proposal {
  id: string;
  type: string;
  detail: string;
  payloadJson: string;
  createdAt: string;
}

function parseItems(payloadJson: string): Array<{ title: string; plannedMinutes: number }> {
  try {
    const parsed: unknown = JSON.parse(payloadJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (s): s is { title: string; plannedMinutes: number } =>
          typeof s === "object" && s !== null && typeof (s as { title?: unknown }).title === "string"
      )
      .map((s) => ({ title: s.title, plannedMinutes: Number(s.plannedMinutes) || 30 }));
  } catch {
    return [];
  }
}

export function AgentProposalsCard({ onChanged }: { onChanged?: () => void }) {
  const [proposals, setProposals] = React.useState<Proposal[] | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    try {
      const payload = await api<{ actions: Proposal[] }>("/api/agent/actions");
      setProposals(payload.actions);
    } catch {
      setProposals([]); // the queue read failing never blocks the page
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const decide = async (id: string, action: "approve" | "reject") => {
    setBusy(`${action}-${id}`);
    try {
      const res = await api<{ executed?: boolean; created?: number; rejected?: boolean }>(
        `/api/agent/actions/${id}/${action}`,
        { method: "POST" }
      );
      if (action === "approve") {
        toast.success(
          res.executed ? `پیشنهاد اجرا شد — ${res.created ?? 0} اقدام در برنامهٔ امروز ثبت شد` : "این پیشنهاد قبلاً تصمیم‌گیری شده بود"
        );
      } else {
        toast.success(res.rejected ? "پیشنهاد رد شد" : "این پیشنهاد قبلاً تصمیم‌گیری شده بود");
      }
      await load();
      onChanged?.();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "تصمیم‌گیری ناموفق بود");
    } finally {
      setBusy(null);
    }
  };

  if (proposals !== null && proposals.length === 0) return null; // no queue — no noise

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2">
          <Bot className="size-5" aria-hidden="true" />
          پیشنهادهای در انتظار تأیید تو
        </CardTitle>
        <CardDescription>
          ایجنت در حالت «همکار» فقط پیشنهاد می‌دهد؛ هیچ‌چیز بدون تأیید تو اجرا نمی‌شود.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {proposals === null ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            در حال خواندن پیشنهادها...
          </div>
        ) : (
          proposals.map((p) => {
            const items = parseItems(p.payloadJson);
            return (
              <div key={p.id} className="rounded-lg border border-border/60 p-3 space-y-2">
                <p className="text-sm font-medium">{p.detail || "پیشنهاد برنامهٔ امروز"}</p>
                {items.length > 0 ? (
                  <ul className="text-sm text-muted-foreground space-y-1 list-disc ps-5">
                    {items.slice(0, 5).map((item, i) => (
                      <li key={`${p.id}-${i}`}>
                        {item.title} — {formatMinutes(item.plannedMinutes)}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => decide(p.id, "approve")}
                    disabled={busy !== null}
                    aria-label="تأیید پیشنهاد و ثبت در برنامه"
                  >
                    {busy === `approve-${p.id}` ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Check className="size-4" aria-hidden="true" />
                    )}
                    تأیید و ثبت
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => decide(p.id, "reject")}
                    disabled={busy !== null}
                    aria-label="رد پیشنهاد"
                  >
                    {busy === `reject-${p.id}` ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <X className="size-4" aria-hidden="true" />
                    )}
                    رد
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}

function formatMinutes(minutes: number): string {
  return minutes > 0 ? `${formatFa(minutes)} دقیقه` : "بدون زمان‌بندی";
}

function formatFa(value: number): string {
  try {
    return new Intl.NumberFormat("fa-IR").format(value);
  } catch {
    return String(value);
  }
}
