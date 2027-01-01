"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Bot,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  FolderKanban,
  Lightbulb,
  ListChecks,
  Loader2,
  PauseCircle,
  Radar,
  RefreshCw,
  Sparkles,
  Timer,
  Wallet,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { StatCard } from "@/components/shared/stat-card";
import { PageHeader } from "@/components/shared/page-header";
import { api } from "@/components/shared/api-client";
import { FocusTrendChart, type TrendsDto } from "@/components/shared/trend-charts";
import { FailureIntelligenceCard, type FailureIntelState } from "@/components/shared/failure-intelligence-card";
import type { FailureIntelligenceDto } from "@/modules/execution/failure-intelligence";
import {
  CompletionRegisterCard,
  type CompletionRegisterState,
} from "@/components/shared/completion-register-card";
import type { CompletionRegister } from "@/modules/completion/guardian";
import { extractPlan } from "@/components/shared/plan-utils";
import { useSettings } from "@/components/shared/settings-context";
import { formatFa, formatMinutes } from "@/components/shared/format";
import { ActionResourcesBlock } from "@/components/shared/action-resources-block";
import { PAUSE_CATEGORY_LABELS } from "@/lib/pause-constants";
import { buildFounderStudySuggestions } from "@/modules/execution/action-resources";
import type {
  DailyPlan,
  FocusStateDto,
  Project,
  ProjectsListResponse,
  Report,
} from "@/components/shared/api-types";

interface DashboardData {
  report: Report;
  plan: DailyPlan | null;
  focus: FocusStateDto;
}

/**
 * Wave #60 — the «golden ecosystem» dashboard (owner template redesign),
 * REVISED by wave 0.42.0 (owner request: «کاربر با ورود بداند کار امروز چیه
 * و چکار باید بکنند — حرفه‌ای، به جای انقدر اضافه کردن قسمت ها»).
 *
 * The page now answers TODAY first, by consolidation — not by adding
 * sections (two old grid cards are FOLDED into the hero, deduplicated):
 *   1. «کار امروز» hero (today-command strip, same focusos-hero template
 *      look) — the real Persian date, the plan progress (done/total), the
 *      NEXT undone action with its reasons/approach/resources, the focus
 *      CTA and the generate action for an honest empty day. This replaces
 *      the wave #60 marketing hero AND absorbs the old deep grid cards
 *      («سه اقدام مهم امروز», «پیشنهاد اقدام بعدی») so nothing is rendered
 *      twice.
 *   2. دستیار هوشمند — ONE sentence → REAL /api/ideas/intake extraction.
 *      NOTHING is saved from here: the honest preview hands the sentence to
 *      the ideas page (?intake= deep-link) where the locked review/confirm/
 *      save flow lives — no second save path exists.
 *   3. Four quick-action cards — real descriptors from the loaded report.
 *   4. The two honest mirrors (failure intelligence + completion register).
 *   5. Recent projects — real GET /api/projects rows, honest empty/error.
 *   6. The execution grid WITHOUT its duplicated today cards (primary
 *      project leads; focus, warnings, pauses, performance, ideas…).
 *
 * Every number comes from a real API; every empty state says what is missing.
 */

/** Starter chips — short labels that fill a full sentence (intake needs ≥10 chars). */
const IDEA_STARTERS: ReadonlyArray<{ label: string; sentence: string }> = [
  { label: "آموزش آنلاین", sentence: "می‌خواهم یک پلتفرم آموزش آنلاین برای فروش دوره‌های دیجیتال راه بیندازم." },
  { label: "فروشگاه آنلاین", sentence: "می‌خواهم یک فروشگاه آنلاین با پرداخت آنلاین راه بیندازم و محصولاتم را بفروشم." },
  { label: "ربات تلگرام", sentence: "می‌خواهم یک ربات تلگرام بسازم که برای کاربران سرویس خودکار ارائه دهد." },
  { label: "پلتفرم سرمایه‌گذاری", sentence: "می‌خواهم یک پلتفرم سرمایه‌گذاری و مدیریت مالی شخصی برای کاربران فارسی بسازم." },
];

const UNKNOWN_LABELS: Record<string, string> = {
  problem: "مسئله",
  targetCustomer: "مشتری هدف",
  revenueModel: "مدل درآمد",
  capital: "سرمایه",
  risk: "ریسک",
  difficulty: "دشواری اجرا",
  tags: "دسته‌بندی",
};

/** EXTRACTED proposal from /api/ideas/intake — never saved by this page. */
interface IntakeProposalPreview {
  title: string;
  description: string;
  unknowns: string[];
  revenuePaths: Array<{ model: string }>;
  features: Array<{ title: string }>;
  competitors: Array<{ name: string }>;
  confidence: number;
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <PageHeader title="داشبورد" voiceClip="dashboard" />
      <Skeleton className="h-36 w-full rounded-2xl sm:h-44" />
      <Skeleton className="h-44 w-full rounded-2xl" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="pb-2">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-4 w-40" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { settings } = useSettings();
  const [data, setData] = React.useState<DashboardData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [generateBusy, setGenerateBusy] = React.useState(false);
  // Decision #43 — sample-workspace seeding from the empty dashboard.
  const [seedBusy, setSeedBusy] = React.useState(false);
  // Decision #40 — 14-day focus trend for the professional dashboard chart.
  const [trends, setTrends] = React.useState<TrendsDto | null>(null);
  // Wave #60 — recent projects (real GET /api/projects, additive & non-blocking).
  const [projects, setProjects] = React.useState<Project[] | null>(null);
  // Wave #60 — smart idea assistant (real intake, nothing saved here).
  const [intakeSentence, setIntakeSentence] = React.useState("");
  const [intakeLoading, setIntakeLoading] = React.useState(false);
  // Wave 0.42.0 — the hero carries the REAL Persian (Jalali) date. It is
  // set only after mount: server and client must never disagree about
  // «today» (a static render would risk a hydration mismatch).
  const [todayLabel, setTodayLabel] = React.useState<string | null>(null);
  React.useEffect(() => {
    setTodayLabel(
      new Intl.DateTimeFormat("fa-IR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date())
    );
  }, []);
  // Failure Intelligence — the dashboard's honest mirror. Wave 0.27.1: the
  // card is NEVER silently invisible — loading shows a skeleton shell, an
  // error shows an honest retry card, and the card sits right after the
  // plan (it used to sit at 84% page depth — effectively invisible).
  const [failureIntel, setFailureIntel] = React.useState<FailureIntelligenceDto | null>(null);
  const [failureIntelState, setFailureIntelState] = React.useState<FailureIntelState>("loading");

  const loadFailureIntel = React.useCallback(async () => {
    setFailureIntelState("loading");
    try {
      const r = await api<FailureIntelligenceDto>("/api/insights/failures");
      setFailureIntel(r);
      setFailureIntelState("ready");
    } catch {
      setFailureIntel(null);
      setFailureIntelState("error");
    }
  }, []);
  // Completion Register — the Completion Guardian's derived register (P2
  // wave 0.34.0). Its own stateful load, same contract as failure intel:
  // skeleton → ready/error, a failure never blocks the dashboard.
  const [completionRegister, setCompletionRegister] = React.useState<CompletionRegister | null>(null);
  const [completionState, setCompletionState] = React.useState<CompletionRegisterState>("loading");

  const loadCompletionRegister = React.useCallback(async () => {
    setCompletionState("loading");
    try {
      const r = await api<CompletionRegister>("/api/completion/register");
      setCompletionRegister(r);
      setCompletionState("ready");
    } catch {
      setCompletionRegister(null);
      setCompletionState("error");
    }
  }, []);
  const [intakeProposal, setIntakeProposal] = React.useState<IntakeProposalPreview | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [report, planRaw, focus] = await Promise.all([
        api<Report>("/api/reports/summary"),
        api<unknown>("/api/planner/today"),
        api<FocusStateDto>("/api/focus"),
      ]);
      setData({ report, plan: extractPlan(planRaw), focus });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
    // Additive chart data — its failure never blocks the dashboard.
    void api<TrendsDto>("/api/reports/trends")
      .then((t) => setTrends(t))
      .catch(() => setTrends(null));
    // Additive recent-projects list — a failure shows an honest hint only.
    void api<ProjectsListResponse>("/api/projects")
      .then((res) => setProjects(Array.isArray(res?.projects) ? res.projects : []))
      .catch(() => setProjects(null));
    // Failure Intelligence — its own stateful load (skeleton → ready/error).
    void loadFailureIntel();
    // Completion Register — its own stateful load (skeleton → ready/error).
    void loadCompletionRegister();
  }, [load, loadFailureIntel, loadCompletionRegister]);

  const togglePlanItem = async (itemId: string, done: boolean) => {
    try {
      await api(`/api/planner/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ done }),
      });
      setData((prev) =>
        prev && prev.plan
          ? {
              ...prev,
              plan: {
                ...prev.plan,
                items: prev.plan.items.map((it) => (it.id === itemId ? { ...it, done } : it)),
              },
            }
          : prev
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const generatePlan = async () => {
    setGenerateBusy(true);
    try {
      const res = await api<{ plan: DailyPlan | null }>("/api/planner/generate", {
        method: "POST",
        body: JSON.stringify({ replacePending: false }),
      });
      setData((prev) => (prev ? { ...prev, plan: extractPlan(res.plan) } : prev));
      toast.success("پیشنهاد امروز ساخته شد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setGenerateBusy(false);
    }
  };

  // Decision #43 — one call fills the account with the coherent sample
  // workspace, so an empty dashboard still teaches the product.
  const seedDemo = async () => {
    if (seedBusy) return;
    setSeedBusy(true);
    try {
      const res = await api<{ message: string }>("/api/demo/seed", { method: "POST" });
      toast.success(res.message ?? "دادهٔ نمونه بارگذاری شد");
      await load();
      void api<ProjectsListResponse>("/api/projects")
        .then((res2) => setProjects(Array.isArray(res2?.projects) ? res2.projects : []))
        .catch(() => setProjects(null));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setSeedBusy(false);
    }
  };

  /** Wave #60 — step 1 of the smart assistant: extract, never save. */
  const extractIdea = async () => {
    const sentence = intakeSentence.trim();
    if (sentence.length < 10 || intakeLoading) return;
    setIntakeLoading(true);
    setIntakeProposal(null);
    try {
      const res = await api<{
        proposal: {
          title: string;
          description: string;
          unknowns: string[];
          revenuePaths: Array<{ model: string }>;
          features: Array<{ title: string }>;
          competitors: Array<{ name: string }>;
          confidence: number;
        };
        similarIdeas: unknown[];
      }>("/api/ideas/intake", {
        method: "POST",
        body: JSON.stringify({ sentence }),
      });
      setIntakeProposal({
        title: res.proposal?.title ?? "",
        description: res.proposal?.description ?? "",
        unknowns: Array.isArray(res.proposal?.unknowns) ? res.proposal.unknowns : [],
        revenuePaths: Array.isArray(res.proposal?.revenuePaths) ? res.proposal.revenuePaths : [],
        features: Array.isArray(res.proposal?.features) ? res.proposal.features : [],
        competitors: Array.isArray(res.proposal?.competitors) ? res.proposal.competitors : [],
        confidence: typeof res.proposal?.confidence === "number" ? res.proposal.confidence : 0,
      });
      toast.success(
        `استخراج انجام شد (اطمینان مدل: ${formatFa(res.proposal?.confidence ?? 0)}٪) — هیچ‌چیز ذخیره نشده است`
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setIntakeLoading(false);
    }
  };

  /** Wave #60 — hand-off to the ideas page review flow (the ONLY save path). */
  const continueToIntake = () => {
    const sentence = intakeSentence.trim();
    if (sentence.length < 10) return;
    window.location.href = `/ideas?intake=${encodeURIComponent(sentence)}`;
  };

  if (loading && !data) {
    return <DashboardSkeleton />;
  }

  if (!data) {
    return (
      <div className="space-y-6">
        <PageHeader title="داشبورد" voiceClip="dashboard" />
        <EmptyState
          icon={AlertTriangle}
          title="دریافت اطلاعات ناموفق بود"
          hint="اتصال را بررسی کنید و دوباره تلاش کنید."
          action={
            <Button onClick={() => void load()} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              تلاش دوباره
            </Button>
          }
        />
      </div>
    );
  }

  const { report, plan, focus } = data;
  const currency = settings?.currency ?? "TOMAN"; // wave #85 — Toman, never Rial
  const topItems = plan
    ? plan.items
        .filter((it) => !it.done)
        .sort((a, b) => a.order - b.order)
        .slice(0, 3)
    : [];
  const hasPrimary = report.execution.primaryProject !== null;
  const hasOverdue = report.warnings.some((w) => w.includes("از موعدش گذشته"));
  const hasPlanItems = (plan?.items.length ?? 0) > 0;
  // Wave 0.42.0 — the today-hero numbers are derived from the SAME plan the
  // checklist renders; nothing is estimated. nextAction is the first undone
  // item in the planner's order; the rest of the top list follows beneath it.
  const planDone = plan ? plan.items.filter((it) => it.done).length : 0;
  const planTotal = plan?.items.length ?? 0;
  const planPercent = planTotal > 0 ? Math.round((planDone / planTotal) * 100) : 0;
  const nextAction = topItems[0] ?? null;
  const restActions = topItems.slice(1);

  const suggestion = (() => {
    if (!hasPrimary) {
      return { text: "پروژه اصلی انتخاب کنید", href: "/projects", label: "رفتن به پروژه‌ها" };
    }
    if (hasOverdue) {
      return { text: "وظایف عقب‌افتاده را بازبینی کنید", href: "/tasks", label: "بازبینی وظایف" };
    }
    if (!hasPlanItems) {
      return { text: "برنامه امروز را بسازید", href: "/tasks?tab=plan", label: "ساخت برنامه" };
    }
    if (focus.session) {
      return { text: "جلسه تمرکز فعال دارید — ادامه دهید", href: "/tasks?tab=focus", label: "ادامه تمرکز" };
    }
    return { text: "تمرکز را روی اقدام بعدی شروع کنید", href: "/tasks?tab=focus", label: "شروع تمرکز" };
  })();

  const recentProjects = (projects ?? []).slice(0, 3);
  const planTodayCount = plan?.items.length ?? 0;
  // Decision #64 — honest study actions for an empty day, from the REAL
  // primary-project title (generic founder actions when there is none).
  const studySuggestions =
    topItems.length === 0
      ? buildFounderStudySuggestions(report.execution.primaryProject?.title ?? null)
      : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="داشبورد"
        description="نمای کلی اجرای امروز و وضعیت پروژه‌ها"
        voiceClip="dashboard"
        actions={
          <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
            <RefreshCw className="size-4" aria-hidden="true" />
            به‌روزرسانی
          </Button>
        }
      />

      {/* ── Wave 0.42.0 §1 — «کار امروز»: the entry answer. The wave #60
          marketing hero is replaced (the owner asked the dashboard to answer
          «what is today's work» the moment it loads) and the old deep grid
          cards («سه اقدام مهم امروز» + «پیشنهاد اقدام بعدی») are FOLDED here
          — consolidation, never duplication. Same focusos-hero template
          look, same responsive ladder. Every number is real: plan progress
          comes from the plan items themselves and an empty day says so. */}
      <section className="focusos-hero relative overflow-hidden rounded-2xl p-5 sm:p-7 lg:p-8 animate-fade-up">
        {/* Decorative template icons — aria-hidden, gold-tinted glass tiles. */}
        <div className="pointer-events-none absolute -top-4 start-6 hidden select-none sm:flex sm:items-center sm:gap-3" aria-hidden="true">
          <span className="grid size-16 place-items-center rounded-2xl border border-primary/40 bg-primary/15 shadow-lg">
            <CalendarDays className="size-8 text-primary" strokeWidth={1.6} aria-hidden="true" />
          </span>
          <span className="grid size-12 translate-y-6 place-items-center rounded-2xl border border-primary/30 bg-primary/10 shadow-md">
            <Timer className="size-6 text-primary" strokeWidth={1.6} aria-hidden="true" />
          </span>
        </div>
        <div className="relative max-w-2xl space-y-4">
          <div className="space-y-1.5">
            {todayLabel ? (
              <p className="text-xs font-bold tracking-wide text-primary" aria-label="تاریخ امروز">
                {todayLabel}
              </p>
            ) : null}
            <h2 className="text-xl font-extrabold leading-8 tracking-tight sm:text-2xl sm:leading-10 lg:text-3xl lg:leading-12">
              کار امروز
            </h2>
            <p className="text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
              {hasPlanItems
                ? `${formatFa(planDone)} از ${formatFa(planTotal)} اقدام امروز انجام شده — ادامه را از «اقدام بعدی» شروع کنید.`
                : "برنامه‌ای برای امروز ساخته نشده — با یک کلیک پیشنهاد امروز را بساز."}
            </p>
          </div>

          {hasPlanItems ? (
            <div className="flex items-center gap-3" aria-label={`پیشرفت امروز: ${formatFa(planPercent)} درصد`}>
              <Progress value={planPercent} className="h-2 flex-1" aria-hidden="true" />
              <span className="shrink-0 text-xs font-bold tabular-nums">{formatFa(planPercent)}٪</span>
            </div>
          ) : null}

          {nextAction ? (
            <div className="rounded-xl border border-primary/30 bg-background/40 p-3.5 sm:p-4">
              <p className="text-[11px] font-bold tracking-wider text-primary">اقدام بعدی</p>
              <div className="mt-2 flex items-start gap-2.5">
                <Checkbox
                  id={`dash-item-${nextAction.id}`}
                  className="mt-0.5"
                  checked={nextAction.done}
                  onCheckedChange={(v) => void togglePlanItem(nextAction.id, v === true)}
                  aria-label={`علامت‌گذاری ${nextAction.title}`}
                />
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor={`dash-item-${nextAction.id}`}
                    className="block cursor-pointer text-sm font-bold leading-6 sm:text-base sm:leading-7"
                  >
                    {nextAction.title}
                  </label>
                  <p className="text-xs text-muted-foreground">{formatMinutes(nextAction.plannedMinutes)}</p>
                  <ActionResourcesBlock
                    compact
                    title={nextAction.title}
                    reasons={nextAction.reasons}
                    approach={nextAction.approach}
                    resources={nextAction.resources}
                  />
                </div>
              </div>
              {restActions.length > 0 ? (
                <ul className="mt-3 space-y-2.5 border-t border-primary/20 pt-3">
                  {restActions.map((item) => (
                    <li key={item.id} className="flex items-start gap-2">
                      <Checkbox
                        id={`dash-item-${item.id}`}
                        className="mt-0.5"
                        checked={item.done}
                        onCheckedChange={(v) => void togglePlanItem(item.id, v === true)}
                        aria-label={`علامت‌گذاری ${item.title}`}
                      />
                      <div className="min-w-0 flex-1">
                        <label
                          htmlFor={`dash-item-${item.id}`}
                          className="block cursor-pointer text-sm font-medium leading-5"
                        >
                          {item.title}
                        </label>
                        <p className="text-xs text-muted-foreground">{formatMinutes(item.plannedMinutes)}</p>
                        <ActionResourcesBlock
                          compact
                          title={item.title}
                          reasons={item.reasons}
                          approach={item.approach}
                          resources={item.resources}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : hasPlanItems ? (
            <div className="rounded-xl border border-primary/30 bg-background/40 p-4">
              <p className="flex items-center gap-2 text-sm font-bold">
                <CheckCircle2 className="size-5 text-primary" aria-hidden="true" />
                همهٔ اقدام‌های امروز انجام شده — عالی!
              </p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                جلسهٔ تمرکز بعدی را شروع کنید یا فردا را از وظایف باز بچینید.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <Button onClick={() => void generatePlan()} disabled={generateBusy} className="h-11">
                {generateBusy ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="size-4" aria-hidden="true" />
                )}
                تولید پیشنهاد امروز
              </Button>
              {/* Decision #64 — even an empty day gets honest study actions
                  with real links, built from the user's real project title. */}
              {studySuggestions.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold">اقدام‌های مطالعه‌ای پیشنهادی امروز</p>
                  <p className="text-[11px] leading-4 text-muted-foreground">
                    پیشنهادهای عمومی بر پایهٔ عنوان پروژهٔ واقعی شما — نه دادهٔ ساختگی.
                  </p>
                  {studySuggestions.map((s) => (
                    <div key={s.title} className="rounded-lg border bg-muted/30 px-3 py-2">
                      <p className="text-xs font-medium leading-5">{s.title}</p>
                      <ActionResourcesBlock
                        compact
                        title={s.title}
                        approach={s.approach}
                        resources={s.resources}
                      />
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {/* One honest primary CTA: with a plan → the focus/suggestion flow;
                with a project but no plan → generate it right here; with
                neither → the real projects page. No plan = never a fake start. */}
            {hasPlanItems || !hasPrimary ? (
              <Button asChild className="h-11 px-6 font-semibold">
                <Link href={suggestion.href}>
                  {suggestion.label}
                  <ArrowLeft className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <Button onClick={() => void generatePlan()} disabled={generateBusy} className="h-11 px-6 font-semibold">
                {generateBusy ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="size-4" aria-hidden="true" />
                )}
                تولید پیشنهاد امروز
              </Button>
            )}
            <Button asChild variant="outline" className="h-11">
              <a href="#idea-assistant">ثبت ایدهٔ جدید</a>
            </Button>
          </div>
        </div>
      </section>

      {/* ── Wave #60 §2 — دستیار هوشمند FocusOS (real intake, zero save) ── */}
      <section
        id="idea-assistant"
        className="scroll-mt-20 rounded-2xl border bg-card p-4 shadow-sm animate-fade-up sm:p-6"
      >
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center rounded-xl border border-primary/40 bg-primary/10"
          >
            <Bot className="size-6 text-primary" strokeWidth={1.7} />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-bold sm:text-lg">دستیار هوشمند FocusOS</h3>
            <p className="text-xs text-muted-foreground sm:text-sm">
              ایده خود را وارد کنید یا از پیشنهادهای زیر انتخاب کنید:
            </p>
          </div>
        </div>
        <div className="mt-4 space-y-3">
          <Textarea
            value={intakeSentence}
            onChange={(e) => setIntakeSentence(e.target.value)}
            placeholder="مثلاً: یک پلتفرم آموزش آنلاین برای فروش محصولات دیجیتال…"
            rows={2}
            maxLength={500}
            aria-label="جمله‌ی ایده"
          />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Button
              onClick={() => void extractIdea()}
              disabled={intakeLoading || intakeSentence.trim().length < 10}
              className="h-11 w-full font-semibold sm:w-auto"
            >
              {intakeLoading ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="size-4" aria-hidden="true" />
              )}
              {intakeLoading ? "در حال استخراج…" : "تولید هوشمند ایده"}
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              {IDEA_STARTERS.map((starter) => (
                <button
                  key={starter.label}
                  type="button"
                  onClick={() => setIntakeSentence(starter.sentence)}
                  className="rounded-full border bg-secondary px-3 py-1.5 text-xs font-medium text-secondary-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  {starter.label}
                </button>
              ))}
            </div>
          </div>
          <p className="text-[11px] leading-5 text-muted-foreground">
            استخراج با هوش مصنوعی است و چیزی ذخیره نمی‌شود؛ پیشنهاد فقط برای مرور ساخته می‌شود و ثبت
            نهایی بعد از تأیید تو در صندوق ایده‌ها انجام می‌گیرد.
          </p>
        </div>

        {/* Honest extracted-proposal preview — EXTRACTED, never saved here. */}
        {intakeProposal ? (
          <div className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge className="bg-primary text-primary-foreground">
                اطمینان مدل: {formatFa(intakeProposal.confidence)}٪
              </Badge>
              <Badge variant="outline">پیشنهاد استخراج‌شده — ذخیره‌نشده</Badge>
            </div>
            <p className="mt-3 text-base font-bold">{intakeProposal.title}</p>
            {intakeProposal.description ? (
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                {intakeProposal.description}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <Badge variant="secondary">{formatFa(intakeProposal.revenuePaths.length)} راه درآمد</Badge>
              <Badge variant="secondary">{formatFa(intakeProposal.features.length)} امکان</Badge>
              <Badge variant="secondary">{formatFa(intakeProposal.competitors.length)} رقیب</Badge>
            </div>
            {intakeProposal.unknowns.length > 0 ? (
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                نامشخص:{" "}
                {intakeProposal.unknowns.map((u) => UNKNOWN_LABELS[u] ?? u).join("، ")} — بعداً در
                فرم کامل تکمیل می‌شود.
              </p>
            ) : null}
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Button onClick={continueToIntake} className="h-11 flex-1 font-semibold">
                ادامهٔ ثبت در صندوق ایده‌ها
                <ArrowLeft className="size-4" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setIntakeProposal(null);
                  setIntakeSentence("");
                }}
                className="h-11"
              >
                پاک کردن
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      {/* ── Wave #60 §3 — quick-action cards (real descriptors) ─────────── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          href="/tasks?tab=plan"
          className="group flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-sm transition-colors hover:border-emerald-500/40 hover:bg-emerald-500/5"
        >
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">برنامه اجرایی پروژه</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {hasPlanItems
                ? `${formatFa(planTodayCount)} اقدام برای امروز`
                : "پیشنهاد امروز ساخته نشده"}
            </p>
          </div>
          <span
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
          >
            <CalendarDays className="size-6" strokeWidth={1.8} />
          </span>
          <ChevronLeft
            className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-0.5"
            aria-hidden="true"
          />
        </Link>

        <Link
          href="/finance"
          className="group flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-sm transition-colors hover:border-amber-500/40 hover:bg-amber-500/5"
        >
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">مدل درآمد و مالی</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {report.finance.hasTransactions
                ? `دریافت‌شده: ${formatFa(report.finance.receivedRevenue)} ${currency}`
                : "اولین تراکنش را ثبت کن"}
            </p>
          </div>
          <span
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-400"
          >
            <Wallet className="size-6" strokeWidth={1.8} />
          </span>
          <ChevronLeft
            className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-0.5"
            aria-hidden="true"
          />
        </Link>

        <Link
          href="/finance?tab=opportunities"
          className="group flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-sm transition-colors hover:border-violet-500/40 hover:bg-violet-500/5"
        >
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">بررسی بازار و فرصت‌ها</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {formatFa(report.ideas.backlog)} ایده در صندوق
            </p>
          </div>
          <span
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-violet-500/10 text-violet-700 dark:text-violet-400"
          >
            <Radar className="size-6" strokeWidth={1.8} />
          </span>
          <ChevronLeft
            className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-0.5"
            aria-hidden="true"
          />
        </Link>

        <Link
          href="/reports"
          className="group flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-sm transition-colors hover:border-sky-500/40 hover:bg-sky-500/5"
        >
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">گزارش و تحلیل رقبا</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              تمرکز این هفته: {formatMinutes(report.time.focusMinutesWeek)}
            </p>
          </div>
          <span
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-400"
          >
            <BarChart3 className="size-6" strokeWidth={1.8} />
          </span>
          <ChevronLeft
            className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      </div>

      {/* Failure Intelligence — the honest mirror, deliberately HIGH on the
          page (right after the quick actions): the audit finding was that a
          bottom-of-page card is an invisible card. */}
      <FailureIntelligenceCard data={failureIntel} state={failureIntelState} onRetry={loadFailureIntel} />

      {/* Completion Register — the Completion Guardian (P2 wave 0.34.0):
          what is genuinely unfinished across money / execution / market,
          derived at request time from real rows — deliberately beside the
          failure mirror, the two honest mirrors of the dashboard. */}
      <CompletionRegisterCard data={completionRegister} state={completionState} onRetry={loadCompletionRegister} />

      {/* ── Wave #60 §4 — recent projects (real rows, honest emptiness) ── */}
      <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-base font-bold sm:text-lg">
            <FolderKanban className="size-5 text-primary" aria-hidden="true" />
            پروژه‌های اخیر
          </h3>
          <Button asChild variant="ghost" size="sm" className="h-9 text-primary">
            <Link href="/projects">
              مشاهده همه
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <div className="mt-4">
          {projects === null ? (
            <p className="text-sm text-muted-foreground">
              فهرست پروژه‌ها در دسترس نیست — «به‌روزرسانی» را بزنید.
            </p>
          ) : recentProjects.length === 0 ? (
            <EmptyState
              icon={FolderKanban}
              title="پروژه‌ای ثبت نشده است"
              hint="از میان ایده‌های تحلیل‌شده پروژه بساز، یا با دادهٔ نمونه محصول را بشناس."
              action={
                <div className="flex flex-col items-center gap-2">
                  <Button asChild className="h-11">
                    <Link href="/projects">ساخت پروژه</Link>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void seedDemo()}
                    disabled={seedBusy}
                    className="h-9"
                  >
                    <Sparkles className="size-4" aria-hidden="true" />
                    {seedBusy ? "در حال بارگذاری…" : "بارگذاری دادهٔ نمونه"}
                  </Button>
                </div>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {recentProjects.map((project) => {
                const total = project._count?.tasks ?? 0;
                const done = project.tasksDone ?? 0;
                const percent = total > 0 ? Math.round((done / total) * 100) : 0;
                return (
                  <Link
                    key={project.id}
                    href={`/projects/${project.id}`}
                    className="rounded-xl border p-3 transition-colors hover:bg-accent/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 flex-1 truncate text-sm font-semibold">{project.title}</p>
                      {project.role === "MAIN" ? (
                        <Badge className="shrink-0 bg-primary text-primary-foreground">اصلی</Badge>
                      ) : project.role === "RESEARCH" ? (
                        <Badge variant="secondary" className="shrink-0">تحقیقاتی</Badge>
                      ) : null}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <StatusBadge status={project.status} />
                      {total > 0 ? (
                        <span className="text-xs text-muted-foreground">
                          {formatFa(done)} از {formatFa(total)} وظیفه
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">وظیفه‌ای ثبت نشده</span>
                      )}
                    </div>
                    <Progress value={percent} className="mt-2 h-1.5" aria-label={`پیشرفت ${project.title}`} />
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ── §5 — the execution grid (plan, focus, warnings, ideas) ──────── */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {/* Primary project */}
        <Card className="md:col-span-2 xl:col-span-1">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">پروژه اصلی</CardTitle>
          </CardHeader>
          <CardContent>
            {hasPrimary && report.execution.primaryProject ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/projects/${report.execution.primaryProject.id}`}
                    className="truncate font-medium underline-offset-4 hover:underline"
                  >
                    {report.execution.primaryProject.title}
                  </Link>
                  <StatusBadge status={report.execution.primaryProject.status} />
                </div>
                <Progress value={report.execution.progressPercent} aria-label="پیشرفت پروژه اصلی" />
                <p className="text-sm text-muted-foreground">
                  پیشرفت: {formatFa(report.execution.progressPercent)}٪ — تعداد نقاط عطف باز:{" "}
                  {formatFa(report.execution.milestones.length)}
                </p>
              </div>
            ) : (
              <EmptyState
                icon={FolderKanban}
                title="پروژه‌ی اصلی فعالی ندارید"
                hint="از میان ایده‌های تحلیل‌شده یک پروژه اصلی انتخاب کنید، یا با دادهٔ نمونه محصول را بشناسید."
                action={
                  <div className="flex flex-col items-center gap-2">
                    <Button asChild className="h-11">
                      <Link href="/projects">انتخاب پروژه اصلی</Link>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void seedDemo()}
                      disabled={seedBusy}
                      className="h-9"
                    >
                      <Sparkles className="size-4" aria-hidden="true" />
                      {seedBusy ? "در حال بارگذاری…" : "بارگذاری دادهٔ نمونه"}
                    </Button>
                  </div>
                }
              />
            )}
          </CardContent>
        </Card>

        {/* Wave 0.42.0 — the old «سه اقدام مهم امروز» card lived here; it is
            now the hero's «اقدام بعدی» block (one instance, no duplication).
            The grid leads with the primary project instead. */}

        {/* Focus time */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">زمان تمرکز</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <StatCard
                label="امروز"
                value={formatMinutes(report.time.focusMinutesToday)}
                definition={{
                  formula: "مجموع دقیقه‌های ثبت‌شده در جلسات تمرکز از آغاز روزِ منطقهٔ زمانی شما — فقط زمان واقعی، نه تخمینی.",
                  source: "TimeEntry (ثبت خودکار حالت تمرکز)",
                }}
              />
              <StatCard
                label="این هفته"
                value={formatMinutes(report.time.focusMinutesWeek)}
                definition={{
                  formula: "مجموع دقیقه‌های ثبت‌شده از شنبه (آغاز هفتهٔ کاری شما) تا همین لحظه.",
                  source: "TimeEntry — هفتهٔ شنبه‌آغاز در منطقهٔ زمانی شما",
                }}
              />
            </div>
            {/* Decision #40 — 14-day real focus trend, honest zeros. */}
            {trends ? <FocusTrendChart data={trends.focusDaily} /> : null}
            {focus.session ? (
              <Button asChild variant="secondary" className="h-11 w-full">
                <Link href="/tasks?tab=focus">
                  جلسه تمرکز فعال است — ادامه
                  <ArrowLeft className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <Button asChild variant="outline" className="h-11 w-full">
                <Link href="/tasks?tab=focus">
                  <Timer className="size-4" aria-hidden="true" />
                  شروع جلسه تمرکز
                </Link>
              </Button>
            )}
          </CardContent>
        </Card>

        {/* Warnings */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">هشدارها</CardTitle>
          </CardHeader>
          <CardContent>
            {report.warnings.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
                همه‌چیز تحت کنترل است
              </p>
            ) : (
              <ul className="space-y-2">
                {report.warnings.map((w, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Wave #80 — دفتر توقف‌ها: the Recovery engine's own dashboard line.
            Every number is real; a rate with no denominator stays hidden
            (never a fabricated percentage). The block is additive — a server
            without it renders nothing here. */}
        {report.recovery ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">دفتر توقف‌ها</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <StatCard
                label="توقف‌های باز"
                value={formatFa(report.recovery.openPauses)}
                icon={PauseCircle}
                definition={{
                  formula: "تعداد توقف‌های بدون تاریخ حل در دفتر توقف‌ها — هر توقف با دلیلِ ثبت‌شده زنده می‌ماند تا خودتان تصمیمش را بگیرید.",
                  source: "PauseRecord (resolvedAt خالی)",
                }}
              />
              <StatCard
                label="وقفه‌های این هفته"
                value={formatFa(report.recovery.weekInterruptions)}
                tone={report.recovery.openPauses > 0 ? "accent" : undefined}
                definition={{
                  formula: "تعداد توقف‌ها و قطع‌های ثبت‌شده از شنبه تا امروز در منطقهٔ زمانی شما.",
                  source: "PauseRecord (هفتهٔ شنبه‌آغاز)",
                }}
              />
            </div>
            {report.recovery.interruptionRate !== null ? (
              <p className="text-xs text-muted-foreground">
                نسبت وقفه به جلسهٔ تکمیل‌شدهٔ این هفته: {formatFa(report.recovery.interruptionRate)} —
                {report.recovery.avgRecoveryHours !== null
                  ? ` میانگین زمان بازگشت: ${formatFa(report.recovery.avgRecoveryHours)} ساعت`
                  : " میانگین بازگشت هنوز ثبت نشده"}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                هنوز جلسهٔ تکمیل‌شده‌ای این هفته ثبت نشده — نسبت وقفه فقط وقتی معنا دارد که مخرجش واقعی باشد.
              </p>
            )}
            <Button asChild variant="outline" className="h-11 w-full">
              <Link href="/adaptive?tab=pauses">
                <PauseCircle className="size-4" aria-hidden="true" />
                دفتر توقف‌ها
              </Link>
            </Button>
          </CardContent>
        </Card>
        ) : null}

        {/* Wave #81 — گزارش‌نامهٔ عملکرد: the Performance Intelligence block.
            Every number is real; a rate with no plan items stays hidden and
            cross-period deltas are absolute (never a growth % against a zero
            week). Additive — a server without the block renders nothing. */}
        {report.performance ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">عملکرد این هفته</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <StatCard
                label="روزهای فعال"
                value={`${formatFa(report.performance.weeklyConsistency.activeDays)} از ${formatFa(report.performance.weeklyConsistency.daysElapsed)}`}
                icon={BarChart3}
                hint="روزهای با تمرکز ثبت‌شدهٔ واقعی"
                definition={{
                  formula: "از روزهای سپری‌شدهٔ هفته، روزهایی که حداقل یک ثبت تمرکز واقعی دارند — مخرج یعنی روزهای گذشتهٔ هفته، نه کل ۷ روز.",
                  source: "TimeEntry + منطقهٔ زمانی تنظیمات",
                }}
              />
              <StatCard
                label="وظایف تکمیل‌شده"
                value={formatFa(report.performance.crossPeriod.tasksDone.thisWeek)}
                icon={ListChecks}
                tone={report.performance.crossPeriod.tasksDone.delta > 0 ? "accent" : undefined}
                definition={{
                  formula: "وظایف با وضعیت «انجام‌شده» که زمان بستن‌شان داخل هفتهٔ جاری است؛ اختلاف با هفتهٔ قبل مطلق است، نه درصدی.",
                  source: "Task (status DONE، completedAt)",
                }}
              />
            </div>
            {report.performance.planCompletionRate !== null ? (
              <p className="text-xs text-muted-foreground">
                نرخ تکمیل برنامهٔ روز: {formatFa(report.performance.planCompletionRate)}٪ (
                {formatFa(report.performance.planItems.done)} از{" "}
                {formatFa(report.performance.planItems.planned)} آیتم این هفته)
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                هنوز آیتم برنامهٔ روزی این هفته ثبت نشده — نرخ تکمیل فقط وقتی معنا دارد که برنامه‌ای وجود داشته باشد.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              تمرکز: این هفته {formatMinutes(report.performance.crossPeriod.focusMinutes.thisWeek)} —
              هفتهٔ قبل {formatMinutes(report.performance.crossPeriod.focusMinutes.previousWeek)} (اختلاف{" "}
              {report.performance.crossPeriod.focusMinutes.delta > 0 ? "+" : ""}
              {formatFa(report.performance.crossPeriod.focusMinutes.delta)} دقیقه)
            </p>
            {report.performance.weeklyConsistency.goalMetDays !== null ? (
              <p className="text-xs text-muted-foreground">
                روزهای رسیده به هدف روزانه ({formatFa(report.performance.weeklyConsistency.dailyGoalMinutes)} دقیقه):{" "}
                {formatFa(report.performance.weeklyConsistency.goalMetDays)}
              </p>
            ) : null}
            {(() => {
              const attrs = Object.entries(report.performance.pauseAttribution).filter(
                ([, n]) => n > 0
              );
              if (attrs.length === 0) return null;
              return (
                <p className="text-xs text-muted-foreground">
                  توقفات این هفته به تفکیک دلیل:{" "}
                  {attrs.map(([k, n]) => `${PAUSE_CATEGORY_LABELS[k as keyof typeof PAUSE_CATEGORY_LABELS]} ${formatFa(n)}`).join("، ")}
                </p>
              );
            })()}
          </CardContent>
        </Card>
        ) : null}

        {/* Ideas summary */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">ایده‌ها</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <StatCard
                label="در صندوق"
                value={formatFa(report.ideas.backlog)}
                icon={Lightbulb}
                definition={{
                  formula: "ایده‌های ثبت‌شده‌ای که هنوز وضعیت نهایی نگرفته‌اند — صندوق ایده‌ها جای بدون قضاوت است.",
                  source: "Idea (وضعیت باز)",
                }}
              />
              <StatCard
                label="تحلیل‌شده"
                value={formatFa(report.ideas.scored)}
                tone="accent"
                definition={{
                  formula: "ایده‌هایی که امتیاز هشت‌معیاره ثبت کرده‌اند (آستانهٔ تبدیل به پروژه: ۷۰).",
                  source: "IdeaScore — وزن‌ها ثابت و در صفحهٔ امتیازدهی نمایش داده می‌شود",
                }}
              />
            </div>
            <Button asChild variant="outline" className="h-11 w-full">
              <Link href="/ideas">مشاهده ایده‌ها</Link>
            </Button>
          </CardContent>
        </Card>

        {/* Validation — omitted entirely while NOT_STARTED */}
        {report.validation.status !== "NOT_STARTED" ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">وضعیت اعتبارسنجی</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                وضعیت فعلی: {report.validation.status === "IN_PROGRESS"
                  ? "در حال اعتبارسنجی"
                  : report.validation.status === "VALIDATED"
                    ? "اعتبارسنجی‌شده"
                    : report.validation.status === "FAILED"
                      ? "اعتبارسنجی ناموفق"
                      : report.validation.status}
              </p>
            </CardContent>
          </Card>
        ) : null}

        {/* Finance — only with real transactions */}
        {report.finance.hasTransactions ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">خلاصه مالی</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3">
              <StatCard
                label="دریافت‌شده"
                value={`${formatFa(report.finance.receivedRevenue)} ${currency}`}
                icon={Wallet}
                tone="primary"
              />
              <StatCard
                label="سود خالص"
                value={`${formatFa(report.finance.netProfit)} ${currency}`}
                icon={Wallet}
                tone={report.finance.netProfit >= 0 ? "primary" : "destructive"}
              />
            </CardContent>
          </Card>
        ) : null}

        {/* Wave 0.42.0 — the old «پیشنهاد اقدام بعدی» card is
            folded into the hero's primary CTA (same suggestion logic,
            exactly one instance). */}
      </div>
    </div>
  );
}
