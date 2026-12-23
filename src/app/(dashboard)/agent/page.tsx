"use client";

/**
 * Agent console (wave #69 — «ایجنت هوشمند» + «کلید قطع اضطراری»).
 *
 * One page that owns the whole agent lifecycle:
 *   1. the kill-switch banner (when the fuse is blown: reason + previous
 *      mode + explicit re-arm dialog — the only path back),
 *   2. the mode ladder (خاموش / مشاور / همکار / خلبان) with an honest
 *      description of what each level may and may not do,
 *   3. today's real briefing (counts from the user's own data — nothing
 *      invented), the top-3 recommendations with their engine reasons,
 *   4. the PILOT auto-action ledger (what actually happened today, capped),
 *   5. the editable prefs (daily action budget + quiet hours) — mirrored in
 *      the settings page card,
 *   6. the big red emergency kill button with an optional reason.
 *
 * Honest scope note is printed on the page: the agent steers work INSIDE
 * FocusOS; no phone-OS control is claimed or faked. Monochrome + semantic
 * tokens only (theme-safe), RTL, mobile-first responsive.
 */

import * as React from "react";
import {
  AlertTriangle,
  BellRing,
  Bot,
  Clock,
  Eye,
  Gauge,
  Glasses,
  Hourglass,
  ListTodo,
  Loader2,
  Play,
  Radar,
  RefreshCw,
  ShieldBan,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/shared/page-header";
import { VoiceGuide } from "@/components/shared/voice-guide";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTimeFa, formatFa } from "@/components/shared/format";
import { api, ApiClientError } from "@/components/shared/api-client";
import { agentModeLabel } from "@/components/shared/agent-indicator";
import { broadcastAgentSnapshot, type AgentSnapshot } from "@/lib/agent-state-store";
import { parseAgentPrefs, canAutoAction, canQuickAction, type AgentMode } from "@/lib/agent-prefs";
import type { ReminderSweepLastView } from "@/modules/notifications/sweep-last";
import { cn } from "@/lib/utils";

type AgentState = AgentSnapshot;

/** One row of the COPILOT approval queue (reconciliation wave 0.27.1-E). */
interface PendingAction {
  id: string;
  type: string;
  detail: string;
  status: string;
  createdAt: string;
  payload: { taskId?: string; title: string; plannedMinutes: number; score: number; reasons: string[] }[];
}

interface Recommendation {
  taskId: string;
  title: string;
  plannedMinutes: number;
  score: number;
  reasons: string[];
}

interface AutoAction {
  type: "PLAN_ENSURED" | "DEADLINE_WARNING" | "SUPERVISION_REPORT" | "COPILOT_PENDING";
  detail: string;
  reason: string;
}

interface TickPayload {
  result: {
    mode: AgentMode;
    killed: boolean;
    killReason: string;
    killPreviousMode: string;
    skipped: { quietHours: boolean; capReached: boolean; noTasks: boolean };
    briefing: {
      today: string;
      capacityMinutes: number;
      plannedMinutes: number;
      planItems: number;
      planDone: number;
      openTasks: number;
      overdueTasks: number;
      focusMinutesToday: number;
      activeMainProjects: number;
      restDay: boolean;
      nextDue: { title: string; dueDate: string; overdue: boolean } | null;
    };
    recommendations: Recommendation[];
    autoActions: AutoAction[];
    actionsUsedToday: number;
    actionsCapToday: number;
    prefs: { maxActionsPerDay: number; quietStartHour: number; quietEndHour: number };
  };
}

const MODES: { value: AgentMode; label: string; title: string; description: string; icon: React.ElementType }[] = [
  {
    value: "OFF",
    label: "خاموش",
    title: "هیچ کاری نمی‌کند",
    description: "ایجنت کاملاً بی‌اثر است — فقط خودت برنامه می‌ریزی.",
    icon: ShieldBan,
  },
  {
    value: "OBSERVER",
    label: "مشاهده‌گر",
    title: "فقط می‌بیند و گزارش می‌دهد",
    description: "وضعیت واقعی امروز را برای تو می‌خواند — بدون هیچ پیشنهاد، بدون هیچ نوشتن، بدون هیچ اعلان. سخت‌گیرانه‌ترین سطح فعال.",
    icon: Glasses,
  },
  {
    value: "ADVISOR",
    label: "مشاور",
    title: "فقط ارزیابی و پیشنهاد",
    description: "وضعیت را تحلیل می‌کند و سه اقدام بعدی را با چرایی پیشنهاد می‌دهد؛ هیچ داده‌ای را تغییر نمی‌دهد.",
    icon: Eye,
  },
  {
    value: "COPILOT",
    label: "همکار",
    title: "پیشنهاد + اقدام با تأیید تو",
    description: "همان هدایت مشاور، به‌اضافهٔ ثبت روزانهٔ پیشنهادها به‌صورت «در انتظار تأیید» — تأیید تو در همین صفحه اقدام را در برنامهٔ امروز می‌گذارد؛ رد تو هیچ نمی‌نویسد.",
    icon: Bot,
  },
  {
    value: "OPERATOR",
    label: "اپراتور",
    title: "اقدام خودکار محدود و ثبت‌شده",
    description: "برنامهٔ روز را خودش می‌سازد و هشدار موعد می‌دهد — هر اقدام لاگ می‌شود، سقف روزانه دارد و با کلید قطع فوراً متوقف می‌شود. (نام کانونی «خلبان» پیشین — ردیف‌های قدیمی همین رفتار را می‌بینند.)",
    icon: Sparkles,
  },
  {
    value: "SUPERVISOR",
    label: "سرپرست",
    title: "اقدام خودکار + گزارش روزانهٔ وضعیت",
    description: "همهٔ کارهای اپراتور، به‌اضافهٔ یک گزارش یک‌باردرروز از پیشرفت برنامه، عقب‌افتاده‌ها، ریسک‌های باز و راهبردهای نیازمند تصمیم تو — فقط از دادهٔ واقعی، با همان سقف روزانه.",
    icon: Radar,
  },
];

export default function AgentPage() {
  const [state, setState] = React.useState<AgentState | null>(null);
  const [tick, setTick] = React.useState<TickPayload["result"] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [killOpen, setKillOpen] = React.useState(false);
  const [killReason, setKillReason] = React.useState("");
  const [rearmOpen, setRearmOpen] = React.useState(false);
  const [rearmMode, setRearmMode] = React.useState<AgentMode>("ADVISOR");
  const [budget, setBudget] = React.useState<string>("6");
  const [quietStart, setQuietStart] = React.useState<string>("23");
  const [quietEnd, setQuietEnd] = React.useState<string>("6");
  // Wave #78 — «آخرین یادآور زمان‌بندی‌شده»: the system's real last sweep
  // summary (privacy-shaped: own failures verbatim, others as a count).
  // Additive: a failure here never breaks the agent console load.
  const [sweepLast, setSweepLast] = React.useState<ReminderSweepLastView | null>(null);
  const [tz, setTz] = React.useState<string>("Asia/Tehran");
  // Reconciliation wave 0.27.1-E — the COPILOT approval queue: the REAL rows
  // the engine persisted today (PENDING status), loaded additively like
  // sweepLast so a failure here never breaks the console load.
  const [pendingActions, setPendingActions] = React.useState<PendingAction[]>([]);
  const load = React.useCallback(async () => {
    try {
      const payload = await api<{ agent: AgentState; timezone: string }>("/api/agent");
      setState(payload.agent);
      setTz(payload.timezone || "Asia/Tehran");
      const p = parseAgentPrefs(payload.agent.prefsRaw);
      setBudget(String(p.maxActionsPerDay));
      setQuietStart(String(p.quietStartHour));
      setQuietEnd(String(p.quietEndHour));
      broadcastAgentSnapshot(payload.agent);
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "بارگذاری وضعیت ایجنت ناموفق بود");
    } finally {
      setLoading(false);
    }
    try {
      const last = await api<ReminderSweepLastView>("/api/notifications/sweep/last");
      setSweepLast(last);
    } catch {
      setSweepLast(null);
    }
    try {
      const actions = await api<{ items: PendingAction[]; pendingCount: number }>(
        "/api/agent/actions?status=PENDING"
      );
      setPendingActions(actions.items);
    } catch {
      setPendingActions([]);
    }
  }, []);

  // Security-audit fix (engine-loop regression): a UI state change must never
  // spawn a new concurrent tick. The old effect depended on the WHOLE `state`
  // object, and runTick rebuilds that object on every response — tick →
  // setState → effect re-run → immediate tick again → an unbounded cascade
  // throttled only by the server's 429s (error-toast storm on the console).
  // The heartbeat now depends ONLY on the two primitives that decide whether
  // a heartbeat should run (mode ≠ OFF, fuse not blown), and an in-flight
  // guard makes overlapping ticks structurally impossible.
  const tickInFlight = React.useRef(false);
  const runTick = React.useCallback(async () => {
    if (tickInFlight.current) return;
    tickInFlight.current = true;
    try {
      const payload = await api<TickPayload>("/api/agent/tick", { method: "POST" });
      setTick(payload.result);
      setState((s) =>
        s
          ? {
              ...s,
              mode: payload.result.mode,
              killed: payload.result.killed,
              killReason: payload.result.killReason,
              killPreviousMode: payload.result.killPreviousMode,
            }
          : s
      );
      if (payload.result.autoActions.length > 0) {
        toast.success(`${payload.result.autoActions.length} اقدام خودکار انجام شد`);
      }
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "ضربان ایجنت ناموفق بود");
    } finally {
      tickInFlight.current = false;
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const heartbeatActive = state != null && !state.killed && state.mode !== "OFF";
  React.useEffect(() => {
    if (!heartbeatActive) return;
    runTick();
    const t = setInterval(runTick, 60_000);
    return () => clearInterval(t);
  }, [heartbeatActive, runTick]);

  const changeMode = async (next: AgentMode) => {
    if (!state || state.killed) return;
    setBusy(next);
    try {
      await api("/api/agent/mode", { method: "POST", body: JSON.stringify({ mode: next }) });
      setState({ ...state, mode: next, killed: false });
      toast.success(next === "OFF" ? "ایجنت خاموش شد" : `ایجنت روی حالت «${agentModeLabel(next)}» قرار گرفت`);
      if (next !== "OFF") await runTick();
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
      setTick(null);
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
      if (rearmMode !== "OFF") await runTick();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "بازنشانی کلید ناموفق بود");
    } finally {
      setBusy(null);
    }
  };

  // Reconciliation wave 0.27.1-E — approve/reject ONE pending COPILOT row.
  // The server's CAS makes a double-decision an honest 409 (shown as-is);
  // approve lands the items in today's plan, reject writes nothing.
  const decideAction = async (action: PendingAction, decision: "approve" | "reject") => {
    setBusy(`${decision}-${action.id}`);
    try {
      await api(`/api/agent/actions/${action.id}/${decision}`, { method: "POST" });
      toast.success(
        decision === "approve"
          ? "تأیید شد — اقدام‌ها به برنامهٔ امروز اضافه شدند"
          : "رد شد — هیچ نوشته‌ای انجام نشد"
      );
      setPendingActions((rows) => rows.filter((r) => r.id !== action.id));
      await load();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "تصمیم‌گیری ناموفق بود");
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

  const startFocus = async (taskId: string, minutes: number) => {
    setBusy(`focus-${taskId}`);
    try {
      await api("/api/focus/start", { method: "POST", body: JSON.stringify({ taskId, plannedMinutes: minutes }) });
      toast.success("جلسهٔ تمرکز شروع شد");
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "شروع تمرکز ناموفق بود");
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="ایجنت هوشمند" description="در حال بارگذاری وضعیت..." />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const killed = state?.killed ?? false;
  const mode = (state?.mode ?? "OFF") as AgentMode;
  const briefing = tick?.briefing;
  const recommendations = tick?.recommendations ?? [];
  const autoActions = tick?.autoActions ?? [];
  const quickActionEnabled = canQuickAction(mode) && !killed;
  const budgetValue = Math.max(1, Math.min(50, Number(budget) || 6));
  const lastTickFa = state?.lastTickAt
    ? new Date(state.lastTickAt).toLocaleString("fa-IR-u-ca-persian", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="ایجنت هوشمند"
        description="هدایت کارها و وظایف درون فوکوس‌او‌اس — با کلید قطع اضطراری"
        voiceClip="agent"
      />

      {/* Honest scope note — no fake phone-OS capability. */}
      <Card className="border-dashed">
        <CardContent className="flex gap-3 pt-4 text-xs leading-6 text-muted-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="space-y-2">
            <p>
              ایجنت فقط درون فوکوس‌او‌اس عمل می‌کند: برنامهٔ روز، وظایف، هشدار موعدها و جلسهٔ تمرکز.
              کنترل سیستم‌عامل گوشی از طریق مرورگر ممکن نیست و هیچ توانایی ساختگی ادعا نمی‌شود. هر
              اقدام خودکار لاگ می‌شود، سقف روزانه دارد و با کلید قطع اضطراری فوراً متوقف می‌گردد.
            </p>
            <p>
              <span className="font-medium text-foreground">ضربان زمان‌بندی‌شده:</span> ایجنت هر ۲
              ساعت یک‌بار در پس‌زمینه بررسی می‌کند — حتی وقتی این صفحه باز نیست؛ ساعات سکوت، سقف
              روزانه و کلید قطع اضطراری همچنان برای هر کاربر معتبرند و کاربر خاموش هرگز لمس
              نمی‌شود.
            </p>
            {lastTickFa ? (
              <p className="flex items-center gap-1.5">
                <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                <span>آخرین ضربان: {lastTickFa}</span>
              </p>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Kill-switch banner */}
      {killed ? (
        <Card className="border-destructive bg-destructive/5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-destructive">
              <ShieldBan className="size-5" aria-hidden="true" />
              کلید قطع اضطراری فعال است
            </CardTitle>
            <CardDescription>
              علت قطع: «{state?.killReason || "قطع اضطراری توسط کاربر"}»
              {state?.killPreviousMode
                ? ` — حالت پیش از قطع: ${agentModeLabel(state.killPreviousMode)}`
                : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              className="border-destructive/40 text-destructive hover:bg-destructive/10"
              onClick={() => setRearmOpen(true)}
              disabled={busy !== null}
            >
              <ShieldCheck className="size-4" aria-hidden="true" />
              بازنشانی کلید و فعال‌سازی مجدد
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {/* Mode ladder */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Bot className="size-5" aria-hidden="true" />
            سطح اختیار ایجنت
          </CardTitle>
          <CardDescription>
            {killed
              ? "تا بازنشانی کلید، تغییر حالت قفل است."
              : "ایجنت هرگز بدون اجازهٔ تو وارد نمی‌شود — هر سطح دقیقاً مشخص است چه می‌کند و چه کاری را نمی‌کند."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {MODES.map((m) => {
            const active = !killed && mode === m.value;
            const disabled = killed || busy !== null;
            return (
              <button
                key={m.value}
                type="button"
                onClick={() => changeMode(m.value)}
                disabled={disabled}
                aria-pressed={active}
                className={cn(
                  "rounded-xl border p-4 text-right transition-colors",
                  active ? "border-foreground/60 bg-foreground/5" : "border-border hover:bg-muted/50",
                  disabled && "cursor-not-allowed opacity-50"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-semibold">
                    <m.icon className="size-4" aria-hidden="true" />
                    {m.label}
                  </span>
                  {busy === m.value ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                  {active ? <span className="text-xs text-muted-foreground">فعال</span> : null}
                </div>
                <p className="mt-1 text-sm font-medium">{m.title}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{m.description}</p>
              </button>
            );
          })}
        </CardContent>
      </Card>

      {/* Briefing */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              <Gauge className="size-5" aria-hidden="true" />
              ارزیابی وضعیت امروز
            </CardTitle>
            <Button variant="ghost" size="sm" onClick={runTick} disabled={killed}>
              <RefreshCw className="size-4" aria-hidden="true" />
              ضربان تازه
            </Button>
          </div>
          <CardDescription>همهٔ اعداد از دادهٔ واقعی خودت — هیچ عددی ساخته نمی‌شود.</CardDescription>
        </CardHeader>
        <CardContent>
          {briefing ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "وظایف باز", value: briefing.openTasks },
                { label: "عقب‌افتاده", value: briefing.overdueTasks },
                { label: "اقدام امروز", value: `${briefing.planDone}/${briefing.planItems}` },
                { label: "تمرکز امروز", value: `${briefing.focusMinutesToday} دقیقه` },
                {
                  label: "برنامه‌ریزی‌شده",
                  value: `${briefing.plannedMinutes}/${briefing.capacityMinutes} دقیقه`,
                },
                { label: "پروژهٔ فعال", value: briefing.activeMainProjects },
                {
                  label: "نزدیک‌ترین موعد",
                  value: briefing.nextDue ? (briefing.nextDue.overdue ? "گذشته" : "پیش‌رو") : "—",
                  title: briefing.nextDue?.title,
                },
                { label: "روز استراحت", value: briefing.restDay ? "بله" : "خیر" },
              ].map((item) => (
                <div key={item.label} className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">{item.label}</p>
                  <p className="mt-1 font-semibold" title={item.title}>
                    {item.value}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {killed || mode === "OFF"
                ? "برای ارزیابی وضعیت، ایجنت را روی یک حالت فعال بگذار یا «ضربان تازه» را بزن."
                : "در حال دریافت وضعیت..."}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Recommendations + quick actions */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <ListTodo className="size-5" aria-hidden="true" />
            سه اقدام بعدی با چرایی
          </CardTitle>
          <CardDescription>
            رتبه‌بندی موتور روزانهٔ فوکوس‌او‌اس روی وظایف واقعی تو — ایجنت وظیفهٔ تازه نمی‌سازد.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {killed || mode === "OFF" ? (
            <EmptyState
              icon={Bot}
              title="ایجنت خاموش است"
              hint="یک سطح اختیار انتخاب کن تا پیشنهادها با چرایی نمایش داده شود."
            />
          ) : recommendations.length === 0 ? (
            <EmptyState
              icon={Hourglass}
              title="وظیفهٔ بازی برای پیشنهاد نیست"
              hint="وقتی وظیفه‌ای اضافه کردی، ایجنت همان‌جا اولویت‌ها را می‌چیند."
            />
          ) : (
            recommendations.map((rec, index) => (
              <div key={rec.taskId} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-sm font-medium">
                    {index + 1}. {rec.title}
                  </p>
                  {quickActionEnabled ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => startFocus(rec.taskId, rec.plannedMinutes)}
                      disabled={busy !== null}
                    >
                      {busy === `focus-${rec.taskId}` ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Play className="size-3.5" aria-hidden="true" />
                      )}
                      شروع تمرکز {rec.plannedMinutes} دقیقه
                    </Button>
                  ) : null}
                </div>
                {rec.reasons.length > 0 ? (
                  <ul className="mt-2 list-disc space-y-0.5 pr-5 text-xs leading-5 text-muted-foreground">
                    {rec.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Reconciliation wave 0.27.1-E — the COPILOT approval queue. The REAL
          pending rows the engine persisted; approve executes exactly once
          (server CAS), reject writes nothing. Rendered whenever the queue is
          non-empty, regardless of the current tier — a stale row decided
          after a mode change is still the user's own decision to make. */}
      {pendingActions.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <ListTodo className="size-5" aria-hidden="true" />
              پیشنهادهای در انتظار تأیید
              <span className="rounded-full bg-foreground/10 px-2 py-0.5 text-xs font-medium">
                {pendingActions.length}
              </span>
            </CardTitle>
            <CardDescription>
              ایجنت همکار امروز این اقدام‌ها را پیشنهاد کرده — تأیید هرکدام آن را به برنامهٔ امروز می‌گذارد، ردش هیچ نمی‌نویسد.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {pendingActions.map((action) => (
              <div key={action.id} className="rounded-lg border p-3">
                <p className="text-sm font-medium">{action.detail}</p>
                <ul className="mt-2 space-y-1.5">
                  {action.payload.map((s, i) => (
                    <li key={`${s.taskId ?? i}-${s.title}`} className="flex items-start justify-between gap-2 text-sm">
                      <span>
                        {i + 1}. {s.title}
                      </span>
                      <span className="text-xs text-muted-foreground">{s.plannedMinutes} دقیقه</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => decideAction(action, "approve")}
                    disabled={busy !== null}
                  >
                    {busy === `approve-${action.id}` ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="size-3.5" aria-hidden="true" />
                    )}
                    تأیید و افزودن به امروز
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => decideAction(action, "reject")}
                    disabled={busy !== null}
                  >
                    {busy === `reject-${action.id}` ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <ShieldBan className="size-3.5" aria-hidden="true" />
                    )}
                    رد
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Auto-action ledger (OPERATOR and SUPERVISOR tiers) */}
      {canAutoAction(mode) && !killed ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="size-5" aria-hidden="true" />
              دفتر اقدامات خودکار امروز
            </CardTitle>
            <CardDescription>
              {tick
                ? `${tick.actionsUsedToday}/${tick.actionsCapToday} از سقف روزانه`
                : "در حال ضربان..."}{" "}
              — هر اقدام در تاریخچهٔ تصمیم‌ها لاگ می‌شود.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {autoActions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {tick?.skipped.capReached
                  ? "سقف اقدامات روزانه پر شده است — فردا یا بعد از تغییر سقف ادامه می‌دهد."
                  : tick?.skipped.quietHours
                    ? "ساعات سکوت فعال است — ایجنت فعلاً هیچ اقدامی نمی‌زند."
                    : "تا این لحظه اقدام خودکاری لازم نبوده است."}
              </p>
            ) : (
              autoActions.map((a) => (
                <div key={a.type} className="rounded-lg border bg-muted/30 p-3 text-sm">
                  <p className="font-medium">{a.detail}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{a.reason}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* Wave #78 — «آخرین یادآور زمان‌بندی‌شده»: the system's real last
          sweep summary, privacy-shaped (own failures verbatim, others as a
          bare count). The cron's own execution is only observable INSIDE the
          Worker (logs + this audit row) — the card shows the RECORDED
          summary honestly and never pretends to probe the cron itself. */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <BellRing className="size-5" aria-hidden="true" />
            آخرین یادآور زمان‌بندی‌شده
          </CardTitle>
          <CardDescription>
            خلاصهٔ واقعی آخرین ضربان دو‌ساعتهٔ یادآورها — از ردیف audit خود سیستم (notifications.sweep)، نه دادهٔ ساختگی.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {!sweepLast || !sweepLast.available ? (
            <p className="text-sm text-muted-foreground">
              هنوز هیچ پایش خودکاری ثبت نشده است — اولین ضربان زمان‌بندی‌شده (هر ۲ ساعت) اولین ردیف را می‌سازد.
            </p>
          ) : !sweepLast.readable ? (
            <p className="text-sm text-muted-foreground">
              ردیف آخرین پایش پیدا شد ولی خلاصهٔ آن خوانا نبود — به‌جای ساختن عدد، صادقانه خالی نشان داده می‌شود.
            </p>
          ) : (
            <>
              <dl className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border p-3">
                  <dt className="text-xs text-muted-foreground">زمان پایش</dt>
                  <dd className="mt-1 text-sm font-medium">{formatDateTimeFa(sweepLast.sweptAt, tz)}</dd>
                  <dd className="mt-1 text-xs text-muted-foreground">
                    {sweepLast.ageMinutes !== null ? `${formatFa(sweepLast.ageMinutes)} دقیقه پیش` : "—"}
                  </dd>
                </div>
                <div className="rounded-lg border p-3">
                  <dt className="text-xs text-muted-foreground">نتیجه</dt>
                  <dd className="mt-1 text-sm font-medium">
                    {formatFa(sweepLast.remindersCreated ?? 0)} یادآور ددلاین ساخته‌شده از {formatFa(sweepLast.candidates ?? 0)} کاربرِ واجد شرط
                  </dd>
                </div>
                <div className="rounded-lg border p-3">
                  <dt className="text-xs text-muted-foreground">یادآور توقف‌های فرسوده (موج #۸۰)</dt>
                  <dd className="mt-1 text-sm font-medium">
                    {sweepLast.pauseRemindersCreated === null
                      ? "در این ردیف ثبت نشده — قبل از موج #۸۰"
                      : `${formatFa(sweepLast.pauseRemindersCreated)} یادآور «تعیین تکلیف» ساخته‌شده`}
                  </dd>
                  <dd className="mt-1 text-xs text-muted-foreground">
                    توقف بازِ فراتر از ۷۲ ساعت، یادآوری تعیین تکلیف می‌گیرد
                  </dd>
                </div>
                <div className="rounded-lg border p-3">
                  <dt className="text-xs text-muted-foreground">همگام‌سازی و سکوت</dt>
                  <dd className="mt-1 text-sm font-medium">
                    {formatFa(sweepLast.synced ?? 0)} همگام‌شده · {formatFa(sweepLast.quietHoursSkipped ?? 0)} در ساعات سکوت رد شد
                  </dd>
                </div>
                <div className="rounded-lg border p-3">
                  <dt className="text-xs text-muted-foreground">خطاها</dt>
                  <dd className="mt-1 text-sm font-medium">
                    {sweepLast.totalFailures === null
                      ? "بدون ردیف خطا"
                      : sweepLast.totalFailures === 0
                        ? "صفر خطا"
                        : `${formatFa(sweepLast.totalFailures)} خطا — ${formatFa(sweepLast.otherFailuresCount ?? 0)} مربوط به کاربران دیگر (جزئیات محرمانه می‌ماند)`}
                  </dd>
                </div>
              </dl>
              {sweepLast.truncated ? (
                <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-6 text-destructive">
                  این پایش به سقف کاربران رسید و بریده شد — بقیه در ضربان بعدی گرفته می‌شوند.
                </p>
              ) : null}
              {sweepLast.stale ? (
                <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-6 text-destructive">
                  آخرین پایش دیرتر از معمول ثبت شده (بیش از ۱۵۰ دقیقه) — ضربان بعدی آن را تازه می‌کند.
                </p>
              ) : null}
              {sweepLast.myFailures.length > 0 ? (
                <div className="space-y-1">
                  {sweepLast.myFailures.map((error, i) => (
                    <p key={i} className="break-words text-xs text-destructive">
                      خطای یادآور حساب شما: {error}
                    </p>
                  ))}
                </div>
              ) : null}
              <p className="text-xs text-muted-foreground">
                مرز صادقانه: اجرای خودِ cron فقط داخل Worker قابل مشاهده است (لاگ Worker و همین ردیف audit) — این کارت فقط خلاصهٔ ثبت‌شده را نشان می‌دهد؛ خطای کاربران دیگر هرگز با هویت نمایش داده نمی‌شود.
              </p>
            </>
          )}
        </CardContent>
      </Card>

      {/* Prefs editor */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Clock className="size-5" aria-hidden="true" />
            تنظیمات ایجنت
          </CardTitle>
          <CardDescription>
            سقف اقدامات خودکار روزانه و ساعات سکوت — همین تنظیمات در صفحهٔ «تنظیمات» هم در دسترس است.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="agent-budget">سقف اقدامات روزانه (۱ تا ۵۰)</Label>
              <Input
                id="agent-budget"
                type="number"
                min={1}
                max={50}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                dir="ltr"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="agent-quiet-start">شروع سکوت (ساعت)</Label>
              <Input
                id="agent-quiet-start"
                type="number"
                min={0}
                max={23}
                value={quietStart}
                onChange={(e) => setQuietStart(e.target.value)}
                dir="ltr"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="agent-quiet-end">پایان سکوت (ساعت)</Label>
              <Input
                id="agent-quiet-end"
                type="number"
                min={0}
                max={23}
                value={quietEnd}
                onChange={(e) => setQuietEnd(e.target.value)}
                dir="ltr"
              />
            </div>
          </div>
          <Button onClick={savePrefs} disabled={busy !== null}>
            {busy === "prefs" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            ذخیرهٔ تنظیمات ایجنت
          </Button>
        </CardContent>
      </Card>

      {/* Emergency kill button */}
      <Card className={cn(!killed && "border-destructive/40")}>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-destructive">
            <ShieldBan className="size-5" aria-hidden="true" />
            کلید قطع اضطراری
            <VoiceGuide clip="agent" compact className="ml-auto" />
          </CardTitle>
          <CardDescription>
            یک ضربه — همهٔ رفتار ایجنت فوراً قطع می‌شود، علت ثبت می‌گردد و تا بازنشانی صریح، هیچ مسیری
            فعال نمی‌شود. این قطع بعد از بستن صفحه هم باقی می‌ماند.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant="destructive"
            size="lg"
            className="w-full sm:w-auto"
            onClick={() => setKillOpen(true)}
            disabled={killed || busy !== null}
          >
            <ShieldBan className="size-4" aria-hidden="true" />
            {killed ? "کلید فعال است" : "قطع فوری ایجنت"}
          </Button>
        </CardContent>
      </Card>

      {/* Kill dialog */}
      <Dialog open={killOpen} onOpenChange={setKillOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>قطع اضطراری ایجنت</DialogTitle>
            <DialogDescription>
              ایجنت بلافاصله خاموش می‌شود و تا بازنشانی صریح کلید، از هیچ مسیری فعال نمی‌شود. اگر علت
              را بنویسی در تاریخچه ثبت می‌شود (اختیاری).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="agent-kill-reason">علت قطع (اختیاری)</Label>
            <Textarea
              id="agent-kill-reason"
              value={killReason}
              onChange={(e) => setKillReason(e.target.value)}
              placeholder="مثلاً: در جلسهٔ مهم هستم، هیچ هشداری نمی‌خواهم"
              rows={3}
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
          <div className="space-y-2">
            <Label htmlFor="agent-rearm-mode">حالت پس از بازنشانی</Label>
            <div className="grid grid-cols-2 gap-2">
              {MODES.filter((m) => m.value !== "OFF").map((m) => (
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
    </div>
  );
}
