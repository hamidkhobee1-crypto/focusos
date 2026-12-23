"use client";

/**
 * Agent settings card (wave #69 — «ایجنت هوشمند»): the settings-page face of
 * the agent. Mirrors the /agent console — mode selection, the editable prefs
 * (daily auto-action budget + quiet hours) and the emergency kill switch with
 * its explicit re-arm. Self-contained: fetches /api/agent itself and
 * broadcasts every state change so the shell chip stays in sync. Theme-safe
 * tokens only, RTL, mobile-first.
 */

import * as React from "react";
import { Bot, Loader2, Save, ShieldBan, ShieldCheck } from "lucide-react";
import { toast } from "@/lib/toast";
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
import { VoiceGuide } from "@/components/shared/voice-guide";
import { api, ApiClientError } from "@/components/shared/api-client";
import {
  agentModeLabel,
} from "@/components/shared/agent-indicator";
import { broadcastAgentSnapshot, type AgentSnapshot } from "@/lib/agent-state-store";
import { parseAgentPrefs } from "@/lib/agent-prefs";
import { cn } from "@/lib/utils";

import { AGENT_MODES, type AgentMode } from "@/lib/agent-prefs";

const MODE_OPTIONS: { value: AgentMode; label: string; hint: string }[] = [
  { value: "OFF", label: "خاموش", hint: "هیچ کاری نمی‌کند" },
  { value: "OBSERVER", label: "ناظر", hint: "فقط ارزیابی؛ هیچ نوشتنی ندارد" },
  { value: "ADVISOR", label: "مشاور", hint: "توصیه + هشدار موعد" },
  { value: "COPILOT", label: "همکار", hint: "پیشنهاد واقعی؛ ثبت فقط با تأیید تو" },
  { value: "OPERATOR", label: "اپراتور", hint: "اقدام خودکار محدود و ثبت‌شده" },
  { value: "SUPERVISOR", label: "سرپرست", hint: "اپراتور + اجرای پیشنهادهای در انتظار" },
];

export function AgentSettingsCard() {
  const [state, setState] = React.useState<AgentSnapshot | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [killOpen, setKillOpen] = React.useState(false);
  const [rearmOpen, setRearmOpen] = React.useState(false);
  const [rearmMode, setRearmMode] = React.useState<AgentMode>("ADVISOR");
  const [killReason, setKillReason] = React.useState("");
  const [budget, setBudget] = React.useState("6");
  const [quietStart, setQuietStart] = React.useState("23");
  const [quietEnd, setQuietEnd] = React.useState("6");

  const load = React.useCallback(async () => {
    try {
      const payload = await api<{ agent: AgentSnapshot }>("/api/agent");
      setState(payload.agent);
      const p = parseAgentPrefs(payload.agent.prefsRaw);
      setBudget(String(p.maxActionsPerDay));
      setQuietStart(String(p.quietStartHour));
      setQuietEnd(String(p.quietEndHour));
      broadcastAgentSnapshot(payload.agent);
    } catch {
      /* the card degrades quietly; the console page owns the loud errors */
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const changeMode = async (next: AgentMode) => {
    setBusy(`mode-${next}`);
    try {
      await api("/api/agent/mode", { method: "POST", body: JSON.stringify({ mode: next }) });
      toast.success(next === "OFF" ? "ایجنت خاموش شد" : `ایجنت روی حالت «${agentModeLabel(next)}» قرار گرفت`);
      await load();
    } catch (error) {
      if (error instanceof ApiClientError && error.code === "AGENT_KILLED") {
        toast.error("ابتدا کلید قطع اضطراری را بازنشانی کنید");
      } else {
        toast.error(error instanceof ApiClientError ? error.message : "تغییر حالت ناموفق بود");
      }
    } finally {
      setBusy(null);
    }
  };

  const savePrefs = async () => {
    setBusy("prefs");
    try {
      await api("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({
          agentPrefs: {
            maxActionsPerDay: Math.max(1, Math.min(50, Number(budget) || 6)),
            quietStartHour: Math.max(0, Math.min(23, Number(quietStart) || 0)),
            quietEndHour: Math.max(0, Math.min(23, Number(quietEnd) || 0)),
          },
        }),
      });
      toast.success("تنظیمات ایجنت ذخیره شد");
      await load();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "ذخیرهٔ تنظیمات ناموفق بود");
    } finally {
      setBusy(null);
    }
  };

  const kill = async () => {
    setBusy("kill");
    try {
      await api("/api/agent/kill", {
        method: "POST",
        body: JSON.stringify({ reason: killReason.trim() || undefined }),
      });
      toast.success("کلید قطع اضطراری فعال شد — ایجنت کاملاً متوقف است");
      setKillOpen(false);
      setKillReason("");
      await load();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "قطع اضطراری ناموفق بود");
    } finally {
      setBusy(null);
    }
  };

  const rearm = async () => {
    setBusy("rearm");
    try {
      await api("/api/agent/rearm", { method: "POST", body: JSON.stringify({ mode: rearmMode }) });
      toast.success(`کلید بازنشانی شد — ایجنت روی حالت «${agentModeLabel(rearmMode)}»`);
      setRearmOpen(false);
      await load();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "بازنشانی کلید ناموفق بود");
    } finally {
      setBusy(null);
    }
  };

  const killed = state?.killed ?? false;
  const mode = state?.mode ?? "OFF";

  return (
    <Card className={cn(killed && "border-destructive")}>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Bot className="size-4" aria-hidden="true" />
          ایجنت هوشمند
          <VoiceGuide clip="agent" compact className="ml-auto" />
        </CardTitle>
        <CardDescription>
          {killed
            ? "کلید قطع اضطراری فعال است — همهٔ رفتار ایجنت متوقف مانده است."
            : "سطح اختیار ایجنت، سقف اقدامات روزانه و ساعات سکوت. جزئیات کامل در صفحهٔ «ایجنت هوشمند»."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {killed ? (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
            <p className="font-medium text-destructive">
              علت قطع: «{state?.killReason || "قطع اضطراری توسط کاربر"}»
              {state?.killPreviousMode ? ` — حالت پیش از قطع: ${agentModeLabel(state.killPreviousMode)}` : ""}
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-2 border-destructive/40 text-destructive hover:bg-destructive/10"
              onClick={() => setRearmOpen(true)}
              disabled={busy !== null}
            >
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              بازنشانی کلید
            </Button>
          </div>
        ) : null}

        <div className="space-y-2">
          <Label>سطح اختیار</Label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {MODE_OPTIONS.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => changeMode(m.value)}
                disabled={killed || busy !== null}
                aria-pressed={mode === m.value}
                className={cn(
                  "rounded-lg border p-2.5 text-center transition-colors",
                  mode === m.value && !killed
                    ? "border-foreground/60 bg-foreground/5"
                    : "border-border hover:bg-muted/50",
                  (killed || busy !== null) && "cursor-not-allowed opacity-50"
                )}
              >
                <span className="block text-sm font-medium">{m.label}</span>
                <span className="block text-xs text-muted-foreground">{m.hint}</span>
                {busy === `mode-${m.value}` ? (
                  <Loader2 className="mx-auto mt-1 size-3.5 animate-spin" aria-hidden="true" />
                ) : null}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="settings-agent-budget">سقف اقدامات روزانه</Label>
            <Input
              id="settings-agent-budget"
              type="number"
              min={1}
              max={50}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              dir="ltr"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-agent-quiet-start">شروع سکوت (ساعت)</Label>
            <Input
              id="settings-agent-quiet-start"
              type="number"
              min={0}
              max={23}
              value={quietStart}
              onChange={(e) => setQuietStart(e.target.value)}
              dir="ltr"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-agent-quiet-end">پایان سکوت (ساعت)</Label>
            <Input
              id="settings-agent-quiet-end"
              type="number"
              min={0}
              max={23}
              value={quietEnd}
              onChange={(e) => setQuietEnd(e.target.value)}
              dir="ltr"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button onClick={savePrefs} disabled={busy !== null} className="h-11">
            {busy === "prefs" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-4" aria-hidden="true" />
            )}
            ذخیرهٔ تنظیمات ایجنت
          </Button>
          {!killed ? (
            <Button
              variant="destructive"
              className="h-11"
              onClick={() => setKillOpen(true)}
              disabled={busy !== null}
            >
              <ShieldBan className="size-4" aria-hidden="true" />
              کلید قطع اضطراری
            </Button>
          ) : null}
        </div>
      </CardContent>

      {/* Kill dialog */}
      <Dialog open={killOpen} onOpenChange={setKillOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>قطع اضطراری ایجنت</DialogTitle>
            <DialogDescription>
              ایجنت بلافاصله خاموش می‌شود و تا بازنشانی صریح کلید، از هیچ مسیری فعال نمی‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="settings-agent-kill-reason">علت قطع (اختیاری)</Label>
            <Input
              id="settings-agent-kill-reason"
              value={killReason}
              onChange={(e) => setKillReason(e.target.value)}
              placeholder="مثلاً: در جلسهٔ مهم هستم"
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setKillOpen(false)}>
              انصراف
            </Button>
            <Button variant="destructive" onClick={kill} disabled={busy !== null}>
              {busy === "kill" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              قطع فوری
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Re-arm dialog */}
      <Dialog open={rearmOpen} onOpenChange={setRearmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>بازنشانی کلید قطع اضطراری</DialogTitle>
            <DialogDescription>
              کلید پاک می‌شود و ایجنت روی حالتی که انتخاب می‌کنی دوباره شروع می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2">
            {MODE_OPTIONS.filter((m) => m.value !== "OFF").map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => setRearmMode(m.value)}
                aria-pressed={rearmMode === m.value}
                className={cn(
                  "rounded-lg border p-3 text-sm font-medium transition-colors",
                  rearmMode === m.value
                    ? "border-foreground/60 bg-foreground/5"
                    : "border-border hover:bg-muted/50"
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRearmOpen(false)}>
              انصراف
            </Button>
            <Button onClick={rearm} disabled={busy !== null}>
              {busy === "rearm" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              بازنشانی و فعال‌سازی
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
