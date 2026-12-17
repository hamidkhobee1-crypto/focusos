"use client";

import * as React from "react";
import Link from "next/link";
import {
  Brain,
  ChevronDown,
  CircleCheck,
  CircleHelp,
  FlaskConical,
  Hourglass,
  ListChecks,
  PlayCircle,
  Scale,
  ShieldQuestion,
  XCircle,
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
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { VoiceGuide } from "@/components/shared/voice-guide";
import { StatCard } from "@/components/shared/stat-card";
import { api, ApiClientError } from "@/components/shared/api-client";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDateFa } from "@/components/shared/format";
import { useSettings } from "@/components/shared/settings-context";
import type { WeeklyLearningReport } from "@/components/shared/api-types";
import {
  ATTEMPT_OUTCOME_LABELS,
  FAILURE_CATEGORY_LABELS,
  FAILURE_CONFIDENCE_LABELS,
  FAILURE_TEMPORALITY_LABELS,
  REVIEW_DECISION_LABELS,
  type AttemptOutcome,
  type FailureCategory,
  type FailureConfidence,
  type FailureTemporality,
  type ReviewDecision,
} from "@/lib/adaptive-constants";

/**
 * Wave #82 — «Adaptive Execution & Learning» — the Bounded Persistence Engine
 * and the Strategy Memory Engine's own page. Calm by design (§5: no anxiety):
 * real counts, honest nulls, the caps stated plainly, escalations framed as
 * «نیازمند تصمیم شما» — never as failure alarms. The engine narrates; the
 * user decides.
 */

interface AttemptDto {
  id: string;
  taskId: string;
  taskTitle: string;
  projectId: string;
  strategyTitle: string;
  strategyKey: string;
  hypothesis: string;
  approach: string;
  toolsUsed: string;
  startedAt: string;
  endedAt: string | null;
  outcome: AttemptOutcome | null;
  failureCategory: FailureCategory | null;
  failureReason: string | null;
  failureEvidence: string | null;
  failureConfidence: FailureConfidence | null;
  failureTemporality: FailureTemporality | null;
  successEvidence: string | null;
  resultNote: string | null;
  minutesSpent: number | null;
  costSpent: number | null;
  corrections: string;
  replacesAttemptId: string | null;
  reuseJustification: string | null;
  /** Wave #84 — the factual auto record of a real IN_PROGRESS start. */
  autoOpened: boolean;
}

interface MemoryEntry {
  key: string;
  sampleTitle: string;
  failed: number;
  succeeded: number;
  partial: number;
  unresolved: number;
  sampleCount: number;
  sampleWeight: "LOW_SAMPLE" | "SUFFICIENT";
  lastOutcome: AttemptOutcome | null;
  lastEndedAt: string | null;
  taskTitles: string[];
}

interface MemoryReport {
  taskId: string;
  taskTitle: string;
  sameTask: AttemptDto[];
  sameProject: MemoryEntry[];
  similarTasks: MemoryEntry[];
  advice: { avoid: MemoryEntry[]; prefer: MemoryEntry[]; note: string };
  advisory: true;
}

interface GuardInfo {
  caps: {
    attemptsPerStrategy: number;
    strategies: number;
    totalAttempts: number;
    timeBudgetMinutes: number;
    costBudget: number;
  };
  openAttemptId: string | null;
  totalAttempts: number;
  failedClustersSinceDecision: { sampleTitle: string; attempts: { failureCategory: FailureCategory | null }[] }[];
  escalateReached: boolean;
  escalateReason: "STRATEGIES" | "TOTAL_ATTEMPTS" | null;
  spentMinutesAllTime: number;
  spentCostAllTime: number;
}

interface AdaptiveSummary {
  caps: GuardInfo["caps"];
  totalAttempts: number;
  openAttempts: number;
  byOutcome: Record<AttemptOutcome, number>;
  strategiesTried: number;
  succeededStrategies: number;
  failedStrategies: number;
  spentMinutes: number;
  spentCost: number;
  topFailureCategories: { category: FailureCategory; count: number }[];
  escalatedTasks: {
    taskId: string;
    taskTitle: string;
    failedStrategyClusters: { sampleTitle: string; failed: number; categories: (FailureCategory | null)[] }[];
    totalAttemptsSinceDecision: number;
    spentMinutes: number;
    spentCost: number;
    escalateReason: "STRATEGIES" | "TOTAL_ATTEMPTS" | null;
  }[];
  recentAttempts: AttemptDto[];
}

interface TaskRow {
  id: string;
  title: string;
  status: string;
  projectId: string;
}

const OUTCOME_BADGE: Record<AttemptOutcome, { label: string; className: string }> = {
  SUCCEEDED: { label: ATTEMPT_OUTCOME_LABELS.SUCCEEDED, className: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  PARTIAL: { label: ATTEMPT_OUTCOME_LABELS.PARTIAL, className: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  UNRESOLVED: { label: ATTEMPT_OUTCOME_LABELS.UNRESOLVED, className: "bg-muted text-muted-foreground" },
  FAILED: { label: ATTEMPT_OUTCOME_LABELS.FAILED, className: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
};

const OPEN_STATUSES = ["TODO", "IN_PROGRESS", "REVIEW", "BLOCKED"];

function formatMoney(minor: number): string {
  return new Intl.NumberFormat("fa-IR").format(minor);
}

export default function AdaptivePage() {
  const { settings } = useSettings();
  const [summary, setSummary] = React.useState<AdaptiveSummary | null>(null);
  const [attempts, setAttempts] = React.useState<AttemptDto[]>([]);
  const [openCount, setOpenCount] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [outcomeFilter, setOutcomeFilter] = React.useState<string>("ALL");
  const [loading, setLoading] = React.useState(true);
  const [expanded, setExpanded] = React.useState<string | null>(null);

  // Start-attempt dialog state
  const [startOpen, setStartOpen] = React.useState(false);
  const [openTasks, setOpenTasks] = React.useState<TaskRow[]>([]);
  const [taskId, setTaskId] = React.useState<string>("");
  const [strategyTitle, setStrategyTitle] = React.useState("");
  const [hypothesis, setHypothesis] = React.useState("");
  const [approach, setApproach] = React.useState("");
  const [toolsUsed, setToolsUsed] = React.useState("");
  const [reuseJustification, setReuseJustification] = React.useState("");
  const [needsJustification, setNeedsJustification] = React.useState(false);
  const [starting, setStarting] = React.useState(false);

  // Close-attempt dialog state
  const [closing, setClosing] = React.useState<AttemptDto | null>(null);
  const [closeOutcome, setCloseOutcome] = React.useState<AttemptOutcome>("FAILED");
  const [minutes, setMinutes] = React.useState("30");
  const [cost, setCost] = React.useState("0");
  const [failureCategory, setFailureCategory] = React.useState<FailureCategory>("TECHNICAL");
  const [failureReason, setFailureReason] = React.useState("");
  const [failureEvidence, setFailureEvidence] = React.useState("");
  const [failureConfidence, setFailureConfidence] = React.useState<FailureConfidence>("MEDIUM");
  const [failureTemporality, setFailureTemporality] = React.useState<FailureTemporality>("UNKNOWN");
  const [successEvidence, setSuccessEvidence] = React.useState("");
  const [resultNote, setResultNote] = React.useState("");
  const [corrections, setCorrections] = React.useState("");
  const [closingBusy, setClosingBusy] = React.useState(false);

  // Memory panel state
  const [memory, setMemory] = React.useState<MemoryReport | null>(null);
  const [memoryLoading, setMemoryLoading] = React.useState(false);

  // Review decision dialog state
  const [reviewTask, setReviewTask] = React.useState<AdaptiveSummary["escalatedTasks"][number] | null>(null);
  const [reviewDecision, setReviewDecision] = React.useState<ReviewDecision>("CONTINUE_NEW_ROUND");
  const [reviewReason, setReviewReason] = React.useState("");
  const [reviewBusy, setReviewBusy] = React.useState(false);
  // Wave #83 — the «این هفته» learning panel: one honest read of the REAL
  // ledger for the current Iranian week (Saturday-start). Advisory only.
  const [weekly, setWeekly] = React.useState<WeeklyLearningReport | null>(null);

  const loadWeekly = React.useCallback(async () => {
    try {
      setWeekly(await api<WeeklyLearningReport>("/api/weekly-review/learning"));
    } catch {
      // The panel stays absent honestly if the read fails — never a fake week.
    }
  }, []);

  const loadSummary = React.useCallback(async () => {
    try {
      const data = await api<AdaptiveSummary>("/api/adaptive");
      setSummary(data);
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "خطا در دریافت وضعیت");
    }
  }, []);

  const loadAttempts = React.useCallback(async (targetPage: number, outcome: string) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(targetPage) });
      if (outcome !== "ALL") qs.set("outcome", outcome);
      const data = await api<{ records: AttemptDto[]; openCount: number; hasMore: boolean }>(
        `/api/attempts?${qs.toString()}`
      );
      setAttempts(data.records);
      setOpenCount(data.openCount);
      setHasMore(data.hasMore);
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "خطا در دریافت تلاش‌ها");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOpenTasks = React.useCallback(async () => {
    try {
      const data = await api<{ tasks: TaskRow[] }>("/api/tasks");
      setOpenTasks(data.tasks.filter((t) => OPEN_STATUSES.includes(t.status)).slice(0, 60));
    } catch {
      // The picker stays empty honestly if the task list cannot be read.
    }
  }, []);

  const loadMemory = React.useCallback(async (id: string) => {
    if (!id) {
      setMemory(null);
      return;
    }
    setMemoryLoading(true);
    try {
      setMemory(await api<MemoryReport>(`/api/tasks/${id}/attempts/memory`));
    } catch {
      setMemory(null);
    } finally {
      setMemoryLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadSummary();
    void loadAttempts(1, "ALL");
    void loadOpenTasks();
    void loadWeekly();
  }, [loadSummary, loadAttempts, loadOpenTasks, loadWeekly]);

  const refreshAll = React.useCallback(async () => {
    await Promise.all([loadSummary(), loadAttempts(page, outcomeFilter), loadOpenTasks(), loadWeekly()]);
    if (taskId) void loadMemory(taskId);
  }, [loadSummary, loadAttempts, loadOpenTasks, loadMemory, loadWeekly, page, outcomeFilter, taskId]);

  const openStartDialog = () => {
    setStrategyTitle("");
    setHypothesis("");
    setApproach("");
    setToolsUsed("");
    setReuseJustification("");
    setNeedsJustification(false);
    setStartOpen(true);
  };

  const pickTask = (id: string) => {
    setTaskId(id);
    void loadMemory(id);
  };

  const submitStart = async () => {
    if (!taskId) {
      toast.error("اول وظیفه را انتخاب کنید");
      return;
    }
    setStarting(true);
    try {
      const result = await api<{ attempt: AttemptDto; memory: MemoryReport }>(
        `/api/tasks/${taskId}/attempts`,
        {
          method: "POST",
          body: JSON.stringify({
            strategyTitle,
            hypothesis,
            approach,
            toolsUsed,
            ...(needsJustification && reuseJustification ? { reuseJustification } : {}),
          }),
        }
      );
      setStartOpen(false);
      pickTask(taskId);
      setMemory(result.memory);
      toast.success("تلاش جدید ثبت شد — حافظهٔ مرتبط هم نشان داده شد.");
      await refreshAll();
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.code === "REUSE_JUSTIFICATION_REQUIRED") {
          setNeedsJustification(true);
          toast.error(error.message);
        } else {
          toast.error(error.message);
        }
      } else {
        toast.error("خطای شبکه — دوباره تلاش کنید");
      }
    } finally {
      setStarting(false);
    }
  };

  const openCloseDialog = (attempt: AttemptDto) => {
    setClosing(attempt);
    setCloseOutcome("FAILED");
    setMinutes(String(attempt.minutesSpent ?? 30));
    setCost("0");
    setFailureCategory("TECHNICAL");
    setFailureReason("");
    setFailureEvidence("");
    setFailureConfidence("MEDIUM");
    setFailureTemporality("UNKNOWN");
    setSuccessEvidence("");
    setResultNote("");
    setCorrections("");
  };

  const submitClose = async () => {
    if (!closing) return;
    setClosingBusy(true);
    try {
      const body: Record<string, unknown> = {
        outcome: closeOutcome,
        minutesSpent: Number(minutes) || 0,
        costSpent: Number(cost) || 0,
      };
      if (closeOutcome === "FAILED") {
        body.failureCategory = failureCategory;
        body.failureReason = failureReason;
        body.failureEvidence = failureEvidence;
        body.failureConfidence = failureConfidence;
        body.failureTemporality = failureTemporality;
      } else if (closeOutcome === "SUCCEEDED") {
        body.successEvidence = successEvidence;
      } else {
        body.resultNote = resultNote;
      }
      if (corrections) body.corrections = corrections;
      const result = await api<{ guard: GuardInfo }>(`/api/attempts/${closing.id}/close`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setClosing(null);
      if (result.guard.escalateReached) {
        toast.warning("سقف‌ها پر شده است — تصمیم برای ادامه با شماست (کارت «نیازمند تصمیم شما»).");
      } else {
        toast.success("نتیجهٔ واقعی ثبت شد.");
      }
      await refreshAll();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setClosingBusy(false);
    }
  };

  const submitReview = async () => {
    if (!reviewTask) return;
    setReviewBusy(true);
    try {
      await api(`/api/tasks/${reviewTask.taskId}/adaptive-review`, {
        method: "POST",
        body: JSON.stringify({ decision: reviewDecision, reason: reviewReason }),
      });
      setReviewTask(null);
      setReviewReason("");
      toast.success("تصمیم شما با دلیلش در دفتر ثبت شد.");
      await refreshAll();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setReviewBusy(false);
    }
  };

  const caps = summary?.caps;

  return (
    <div className="space-y-6">
      <PageHeader
        title="اجرا و یادگیری سازگار"
        description="پایداری هوشمند با سقف‌های واقعی + حافظهٔ راهبردها: روش عوض می‌شود، هدف با تصمیم شما."
        voiceClip="adaptive"
        actions={
          <Button onClick={openStartDialog} className="gap-2">
            <PlayCircle className="size-4" aria-hidden="true" />
            تلاش جدید برای یک وظیفه
          </Button>
        }
      />

      {/* Summary — real numbers only; a zero is a real zero. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {summary ? (
          <>
            <StatCard label="کل تلاش‌ها" value={formatMoney(summary.totalAttempts)} icon={ListChecks} hint={`${formatMoney(summary.openAttempts)} تلاش باز`} />
            <StatCard label="راهبردهای آزموده" value={formatMoney(summary.strategiesTried)} icon={FlaskConical} />
            <StatCard label="راهبرد موفق" value={formatMoney(summary.succeededStrategies)} icon={CircleCheck} tone="primary" />
            <StatCard label="راهبرد ناموفق" value={formatMoney(summary.failedStrategies)} icon={XCircle} tone="muted" />
            <StatCard label="زمان واقعی" value={`${formatMoney(summary.spentMinutes)} دقیقه`} icon={Hourglass} tone="muted" />
            <StatCard label="هزینهٔ واقعی" value={formatMoney(summary.spentCost)} icon={Scale} tone="muted" />
          </>
        ) : (
          Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24" />)
        )}
      </div>

      {/* Caps — stated plainly; 0 budget = honestly unbounded, never faked. */}
      {caps ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldQuestion className="size-4" aria-hidden="true" />
              سقف‌های فعلی پایداری
            </CardTitle>
            <CardDescription>
              سقف سنجیده است تا تلاش هدفمند باقی بماند، نه بی‌پایان — و هیچ سقفی وظیفه یا پروژه را حذف نمی‌کند.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 text-sm">
            <Badge variant="outline" className="font-normal">
              حداکثر {formatMoney(caps.attemptsPerStrategy)} شکست برای هر راهبرد
            </Badge>
            <Badge variant="outline" className="font-normal">
              پس از {formatMoney(caps.strategies)} راهبرد مستقلِ ناموفق → بررسی انسانی
            </Badge>
            <Badge variant="outline" className="font-normal">
              سقف کل تلاش‌ها در هر دور: {formatMoney(caps.totalAttempts)}
            </Badge>
            <Badge variant="outline" className="font-normal">
              بودجهٔ زمان: {caps.timeBudgetMinutes > 0 ? `${formatMoney(caps.timeBudgetMinutes)} دقیقه` : "بدون سقف (صادقانه)"}
            </Badge>
            <Badge variant="outline" className="font-normal">
              بودجهٔ هزینه: {caps.costBudget > 0 ? formatMoney(caps.costBudget) : "بدون سقف (صادقانه)"}
            </Badge>
            <Link href="/settings" className="text-xs text-muted-foreground underline-offset-4 hover:underline">
              تغییر سقف‌ها در تنظیمات
            </Link>
          </CardContent>
        </Card>
      ) : null}

      {/* Top failure categories — the learning surface, not an alarm. */}
      {summary && summary.topFailureCategories.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">علت‌های پرتکرار شکست</CardTitle>
            <CardDescription>برای اینکه علت بعدی تکرار نشود.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 text-sm">
            {summary.topFailureCategories.map((c) => (
              <Badge key={c.category} variant="outline" className="font-normal">
                {FAILURE_CATEGORY_LABELS[c.category]}: {formatMoney(c.count)} بار
              </Badge>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Wave #83 — the «این هفته» panel: the REAL week from the ledger,
          shown calmly next to the caps and decisions. Renders only when the
          weekly read succeeded; an empty week renders its real zeros. */}
      {weekly ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">یادگیری این هفته</CardTitle>
            <CardDescription>
              از دفتر واقعی تلاش‌ها — هفتهٔ {formatDateFa(weekly.weekStart, settings?.timezone ?? "Asia/Tehran")} تا {formatDateFa(weekly.weekEnd, settings?.timezone ?? "Asia/Tehran")}؛ مشورتی، هرگز قطعی نیست.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline" className="font-normal">{formatMoney(weekly.attemptsThisWeek.total)} تلاش این هفته</Badge>
              {weekly.attemptsThisWeek.autoOpened > 0 ? (
                <Badge variant="outline" className="font-normal text-muted-foreground">
                  ثبت خودکار شروع: {formatMoney(weekly.attemptsThisWeek.autoOpened)}
                </Badge>
              ) : null}
              <Badge variant="outline" className="font-normal">موفق: {formatMoney(weekly.attemptsThisWeek.byOutcome.SUCCEEDED)}</Badge>
              <Badge variant="outline" className="font-normal">ناقص: {formatMoney(weekly.attemptsThisWeek.byOutcome.PARTIAL)}</Badge>
              <Badge variant="outline" className="font-normal">ناموفق: {formatMoney(weekly.attemptsThisWeek.byOutcome.FAILED)}</Badge>
              <Badge variant="outline" className="font-normal">نامشخص: {formatMoney(weekly.attemptsThisWeek.byOutcome.UNRESOLVED)}</Badge>
              <Badge variant="outline" className="font-normal">زمان واقعی: {formatMoney(weekly.attemptsThisWeek.spentMinutes)} دقیقه</Badge>
            </div>
            {weekly.strategiesThisWeek.length > 0 ? (
              <ul className="space-y-1">
                {weekly.strategiesThisWeek.slice(0, 6).map((s) => (
                  <li key={s.key} className="text-muted-foreground">
                    «{s.sampleTitle}» — {s.succeeded > 0 ? `${formatMoney(s.succeeded)} موفق` : `${formatMoney(s.failed)} شکست`}
                    {s.taskTitles && s.taskTitles.length > 0 ? ` (${s.taskTitles.join("، ")})` : ""}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">این هفته تلاش ثبت‌نشده‌ای در دفتر نیست — صفرِ واقعی، نه نبود داده.</p>
            )}
            {weekly.openEscalations.length > 0 ? (
              <p className="text-amber-600 dark:text-amber-400">
                {formatMoney(weekly.openEscalations.length)} تصمیم معلق — کارت «نیازمند تصمیم شما» پایین‌تر.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* Escalated tasks — the engine stopped and waits; calm, decision-focused. */}
      {summary && summary.escalatedTasks.length > 0 ? (
        <Card className="border-amber-500/30">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <CircleHelp className="size-4" aria-hidden="true" />
              نیازمند تصمیم شما ({formatMoney(summary.escalatedTasks.length)} وظیفه)
            </CardTitle>
            <CardDescription>
              چند راهبرد مستقل شکست خورده است. سیستم متوقف شده و گزارش می‌دهد — هیچ‌چیز خودکار لغو نمی‌شود.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {summary.escalatedTasks.map((escalated) => (
              <div key={escalated.taskId} className="rounded-lg border p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/tasks`} className="font-medium hover:underline">
                    {escalated.taskTitle}
                  </Link>
                  <Badge variant="outline" className="font-normal">
                    {escalated.escalateReason === "STRATEGIES" ? "راهبردهای مستقلِ شکست‌خورده" : "سقف کل تلاش‌ها"}
                  </Badge>
                </div>
                <ul className="space-y-1 text-sm text-muted-foreground">
                  {escalated.failedStrategyClusters.map((cluster, idx) => (
                    <li key={idx}>
                      «{cluster.sampleTitle}» — {formatMoney(cluster.failed)} شکست
                      {cluster.categories.filter(Boolean).length > 0
                        ? ` (${cluster.categories.filter(Boolean).map((c) => FAILURE_CATEGORY_LABELS[c as FailureCategory]).join("، ")})`
                        : ""}
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">
                  زمان واقعی صرف‌شده: {formatMoney(escalated.spentMinutes)} دقیقه — تلاش‌های این دور:{" "}
                  {formatMoney(escalated.totalAttemptsSinceDecision)}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setReviewTask(escalated);
                    setReviewDecision("CONTINUE_NEW_ROUND");
                    setReviewReason("");
                  }}
                >
                  ثبت تصمیم من
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Memory panel for the selected task */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Brain className="size-4" aria-hidden="true" />
            حافظهٔ راهبردها
          </CardTitle>
          <CardDescription>
            مشورتی است: تجربهٔ همین وظیفه، پروژه و وظایف مشابه — با شمارش واقعی نمونه‌ها.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="memory-task">انتخاب وظیفه برای مرور حافظه</Label>
            <Select value={taskId} onValueChange={pickTask}>
              <SelectTrigger id="memory-task" className="w-full sm:w-96">
                <SelectValue placeholder="یک وظیفهٔ باز را انتخاب کنید" />
              </SelectTrigger>
              <SelectContent>
                {openTasks.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {memoryLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : memory ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-sm font-medium">پرهیز از تکرار بی‌دلیل</p>
                  {memory.advice.avoid.length === 0 ? (
                    <p className="text-sm text-muted-foreground">فعلاً چیزی برای پرهیز نیست.</p>
                  ) : (
                    memory.advice.avoid.map((e) => (
                      <div key={e.key} className="rounded-lg border p-3 text-sm space-y-1">
                        <p className="font-medium">{e.sampleTitle}</p>
                        <p className="text-muted-foreground">
                          {formatMoney(e.failed)} شکست — {formatMoney(e.succeeded)} موفق ·{" "}
                          {e.sampleWeight === "LOW_SAMPLE" ? "نمونهٔ کم" : "نمونهٔ کافی"}
                        </p>
                      </div>
                    ))
                  )}
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium">پیشنهاد بر اساس موفقیت‌های مشابه</p>
                  {memory.advice.prefer.length === 0 ? (
                    <p className="text-sm text-muted-foreground">فعلاً تجربهٔ موفق مشابهی ثبت نشده.</p>
                  ) : (
                    memory.advice.prefer.map((e) => (
                      <div key={e.key} className="rounded-lg border p-3 text-sm space-y-1">
                        <p className="font-medium">{e.sampleTitle}</p>
                        <p className="text-muted-foreground">
                          {formatMoney(e.succeeded)} موفق — {formatMoney(e.failed)} شکست ·{" "}
                          {e.sampleWeight === "LOW_SAMPLE" ? "نمونهٔ کم" : "نمونهٔ کافی"}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{memory.advice.note}</p>
              <div className="text-xs text-muted-foreground">
                تلاش‌های همین وظیفه: {formatMoney(memory.sameTask.length)} — تجربه‌های پروژه:{" "}
                {formatMoney(memory.sameProject.length)} راهبرد — وظایف مشابه: {formatMoney(memory.similarTasks.length)} راهبرد
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">وظیفه‌ای انتخاب کنید تا حافظهٔ مرتبطش بیاید.</p>
          )}
        </CardContent>
      </Card>

      {/* Attempts ledger */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">دفتر تلاش‌ها</CardTitle>
              <CardDescription>
                هر تلاش با نتیجهٔ واقعی‌اش — {openCount > 0 ? `${formatMoney(openCount)} تلاش باز` : "هیچ تلاش بازی نیست"}
              </CardDescription>
            </div>
            <Select
              value={outcomeFilter}
              onValueChange={(v) => {
                setOutcomeFilter(v);
                setPage(1);
                void loadAttempts(1, v);
              }}
            >
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">همهٔ نتیجه‌ها</SelectItem>
                {Object.entries(ATTEMPT_OUTCOME_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)
          ) : attempts.length === 0 ? (
            <EmptyState
              icon={FlaskConical}
              title="هنوز تلاشی ثبت نشده"
              hint="اولین راهبرد را برای یک وظیفه شروع کنید؛ نتیجهٔ واقعی‌اش همین‌جا زندگی می‌کند."
              action={
                <Button variant="outline" size="sm" onClick={openStartDialog}>
                  شروع تلاش
                </Button>
              }
            />
          ) : (
            attempts.map((attempt) => (
              <div key={attempt.id} className="rounded-lg border">
                <button
                  type="button"
                  onClick={() => setExpanded(expanded === attempt.id ? null : attempt.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-2 p-4 text-start"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {attempt.strategyTitle}
                      {attempt.autoOpened ? (
                        <Badge variant="secondary" className="font-normal text-muted-foreground">
                          ثبت خودکار شروع واقعی
                        </Badge>
                      ) : null}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      وظیفه: {attempt.taskTitle} · شروع: {formatDateFa(attempt.startedAt, "Asia/Tehran")}
                      {attempt.endedAt ? ` · پایان: ${formatDateFa(attempt.endedAt, "Asia/Tehran")}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {attempt.outcome ? (
                      <Badge className={OUTCOME_BADGE[attempt.outcome].className}>
                        {OUTCOME_BADGE[attempt.outcome].label}
                      </Badge>
                    ) : (
                      <Badge variant="outline">در جریان</Badge>
                    )}
                    <ChevronDown
                      className={`size-4 text-muted-foreground transition-transform ${expanded === attempt.id ? "rotate-180" : ""}`}
                      aria-hidden="true"
                    />
                  </div>
                </button>
                {expanded === attempt.id ? (
                  <div className="space-y-3 border-t p-4 text-sm">
                    {attempt.hypothesis ? (
                      <p>
                        <span className="text-muted-foreground">فرضیه: </span>
                        {attempt.hypothesis}
                      </p>
                    ) : null}
                    {attempt.approach ? (
                      <p>
                        <span className="text-muted-foreground">روش اجرا: </span>
                        {attempt.approach}
                      </p>
                    ) : null}
                    {attempt.toolsUsed ? (
                      <p>
                        <span className="text-muted-foreground">ابزارها: </span>
                        {attempt.toolsUsed}
                      </p>
                    ) : null}
                    {attempt.reuseJustification ? (
                      <p className="text-muted-foreground">
                        توجیه تکرار راهبردِ شکست‌خورده: {attempt.reuseJustification}
                      </p>
                    ) : null}
                    {attempt.outcome === "FAILED" ? (
                      <div className="space-y-1 rounded-lg bg-muted/40 p-3">
                        <p>
                          <span className="text-muted-foreground">علت شکست: </span>
                          {attempt.failureCategory ? FAILURE_CATEGORY_LABELS[attempt.failureCategory] : "—"}
                        </p>
                        <p>{attempt.failureReason}</p>
                        <p>
                          <span className="text-muted-foreground">شاهد: </span>
                          {attempt.failureEvidence}
                        </p>
                        <p className="text-muted-foreground">
                          اطمینان تحلیل: {attempt.failureConfidence ? FAILURE_CONFIDENCE_LABELS[attempt.failureConfidence] : "—"} ·
                          نوع شکست: {attempt.failureTemporality ? FAILURE_TEMPORALITY_LABELS[attempt.failureTemporality] : "—"}
                        </p>
                      </div>
                    ) : null}
                    {attempt.outcome === "SUCCEEDED" && attempt.successEvidence ? (
                      <p className="rounded-lg bg-emerald-500/5 p-3">
                        <span className="text-muted-foreground">شواهد موفقیت: </span>
                        {attempt.successEvidence}
                      </p>
                    ) : null}
                    {attempt.resultNote ? (
                      <p>
                        <span className="text-muted-foreground">یادداشت نتیجه: </span>
                        {attempt.resultNote}
                      </p>
                    ) : null}
                    {attempt.corrections ? (
                      <p>
                        <span className="text-muted-foreground">اصلاحات: </span>
                        {attempt.corrections}
                      </p>
                    ) : null}
                    {attempt.minutesSpent !== null ? (
                      <p className="text-xs text-muted-foreground">
                        زمان واقعی: {formatMoney(attempt.minutesSpent)} دقیقه
                        {attempt.costSpent ? ` · هزینه: ${formatMoney(attempt.costSpent)}` : ""}
                      </p>
                    ) : null}
                    {!attempt.outcome ? (
                      <Button variant="outline" size="sm" onClick={() => openCloseDialog(attempt)}>
                        ثبت نتیجهٔ واقعی
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))
          )}
          {hasMore ? (
            <div className="flex justify-center gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 1}
                onClick={() => {
                  const p = page - 1;
                  setPage(p);
                  void loadAttempts(p, outcomeFilter);
                }}
              >
                قبلی
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const p = page + 1;
                  setPage(p);
                  void loadAttempts(p, outcomeFilter);
                }}
              >
                بعدی
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Start-attempt dialog */}
      <Dialog open={startOpen} onOpenChange={setStartOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>شروع تلاش با یک راهبرد</DialogTitle>
            <DialogDescription>
              هدف همان است که هست — اینجا فقط «روش» ثبت می‌شود. حافظهٔ مرتبط بعد از شروع نشان داده می‌شود.
            </DialogDescription>
            <VoiceGuide clip="adaptive" />
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="start-task">وظیفه</Label>
              <Select value={taskId} onValueChange={(v) => setTaskId(v)}>
                <SelectTrigger id="start-task">
                  <SelectValue placeholder="وظیفهٔ باز را انتخاب کنید" />
                </SelectTrigger>
                <SelectContent>
                  {openTasks.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="strategy-title">عنوان راهبرد *</Label>
              <Input
                id="strategy-title"
                value={strategyTitle}
                onChange={(e) => setStrategyTitle(e.target.value)}
                placeholder="مثلاً: فروش با تماس تلفنی"
                maxLength={200}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="strategy-hypothesis">فرضیه</Label>
              <Input
                id="strategy-hypothesis"
                value={hypothesis}
                onChange={(e) => setHypothesis(e.target.value)}
                placeholder="مثلاً: ده تماس، یک مشتری"
                maxLength={2000}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="strategy-approach">روش اجرا</Label>
              <Textarea
                id="strategy-approach"
                value={approach}
                onChange={(e) => setApproach(e.target.value)}
                placeholder="قدم‌های اجرایی این راهبرد"
                rows={2}
                maxLength={2000}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="strategy-tools">ابزارها</Label>
              <Input
                id="strategy-tools"
                value={toolsUsed}
                onChange={(e) => setToolsUsed(e.target.value)}
                placeholder="مثلاً: CRM، شماره‌گیر"
                maxLength={500}
              />
            </div>
            {needsJustification ? (
              <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
                <Label htmlFor="reuse-justification">توجیه تکرار راهبرد شکست‌خورده *</Label>
                <Textarea
                  id="reuse-justification"
                  value={reuseJustification}
                  onChange={(e) => setReuseJustification(e.target.value)}
                  placeholder="چه چیزی عوض شده؟ (شرایط، ابزار یا فرضیه)"
                  rows={2}
                  maxLength={2000}
                />
                <p className="text-xs text-muted-foreground">
                  شکست قبلی ممنوعیت دائمی نیست؛ اما تکرار بدون دلیل ثبت نمی‌شود.
                </p>
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setStartOpen(false)}>
              انصراف
            </Button>
            <Button onClick={submitStart} disabled={starting || strategyTitle.trim().length < 3}>
              {starting ? "در حال ثبت…" : "شروع تلاش"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Close-attempt dialog */}
      <Dialog open={!!closing} onOpenChange={(open) => !open && setClosing(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>ثبت نتیجهٔ واقعی تلاش</DialogTitle>
            <DialogDescription>
              {closing?.strategyTitle} — نتیجه همان ثبت می‌شود که واقعاً رخ داده؛ موفقیت فقط با شواهد.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-2">
              <Label>نتیجه</Label>
              <Select value={closeOutcome} onValueChange={(v) => setCloseOutcome(v as AttemptOutcome)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(ATTEMPT_OUTCOME_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="close-minutes">دقیقهٔ واقعی *</Label>
                <Input id="close-minutes" type="number" min={0} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="close-cost">هزینه (به خرد پول)</Label>
                <Input id="close-cost" type="number" min={0} value={cost} onChange={(e) => setCost(e.target.value)} />
              </div>
            </div>
            {closeOutcome === "FAILED" ? (
              <>
                <div className="space-y-2">
                  <Label>دستهٔ علت شکست *</Label>
                  <Select value={failureCategory} onValueChange={(v) => setFailureCategory(v as FailureCategory)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(FAILURE_CATEGORY_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="failure-reason">توضیح علت *</Label>
                  <Textarea
                    id="failure-reason"
                    value={failureReason}
                    onChange={(e) => setFailureReason(e.target.value)}
                    rows={2}
                    maxLength={2000}
                    placeholder="حداقل یک جمله — چه چیزی جواب نداد و چرا"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="failure-evidence">شاهد *</Label>
                  <Textarea
                    id="failure-evidence"
                    value={failureEvidence}
                    onChange={(e) => setFailureEvidence(e.target.value)}
                    rows={2}
                    maxLength={2000}
                    placeholder="خروجی، پیام خطا، بازخورد واقعی"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label>اطمینان تحلیل *</Label>
                    <Select value={failureConfidence} onValueChange={(v) => setFailureConfidence(v as FailureConfidence)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(FAILURE_CONFIDENCE_LABELS).map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>نوع شکست *</Label>
                    <Select value={failureTemporality} onValueChange={(v) => setFailureTemporality(v as FailureTemporality)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(FAILURE_TEMPORALITY_LABELS).map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </>
            ) : null}
            {closeOutcome === "SUCCEEDED" ? (
              <div className="space-y-2">
                <Label htmlFor="success-evidence">شواهد موفقیت *</Label>
                <Textarea
                  id="success-evidence"
                  value={successEvidence}
                  onChange={(e) => setSuccessEvidence(e.target.value)}
                  rows={2}
                  maxLength={2000}
                  placeholder="چه چیزی واقعاً به دست آمد؟ (عدد، سند، بازخورد)"
                />
              </div>
            ) : null}
            {closeOutcome === "PARTIAL" || closeOutcome === "UNRESOLVED" ? (
              <div className="space-y-2">
                <Label htmlFor="result-note">یادداشت نتیجهٔ واقعی *</Label>
                <Textarea
                  id="result-note"
                  value={resultNote}
                  onChange={(e) => setResultNote(e.target.value)}
                  rows={2}
                  maxLength={2000}
                  placeholder="چه پیش رفت و چه چیز روشن نیست"
                />
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="close-corrections">اصلاحات انجام‌شده</Label>
              <Input
                id="close-corrections"
                value={corrections}
                onChange={(e) => setCorrections(e.target.value)}
                maxLength={2000}
                placeholder="اختیاری — چه چیزی در میانهٔ راه عوض شد"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setClosing(null)}>
              انصراف
            </Button>
            <Button onClick={submitClose} disabled={closingBusy}>
              {closingBusy ? "در حال ثبت…" : "ثبت نتیجه"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Review decision dialog */}
      <Dialog open={!!reviewTask} onOpenChange={(open) => !open && setReviewTask(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>تصمیم شما برای «{reviewTask?.taskTitle}»</DialogTitle>
            <DialogDescription>
              هیچ‌چیز خودکار حذف یا لغو نمی‌شود؛ هدف فقط با تصمیم شما عوض می‌شود. دلیل تصمیم در دفتر می‌ماند.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-2">
              <Label>تصمیم</Label>
              <Select value={reviewDecision} onValueChange={(v) => setReviewDecision(v as ReviewDecision)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(REVIEW_DECISION_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {reviewDecision === "CONTINUE_NEW_ROUND" ? (
                <p className="text-xs text-muted-foreground">
                  دور تازه باز می‌شود: سقف‌ها از این لحظه دوباره می‌شمارند — راهبردهای شکست‌خورده همچنان توجیه می‌خواهند.
                </p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="review-reason">دلیل تصمیم *</Label>
              <Textarea
                id="review-reason"
                value={reviewReason}
                onChange={(e) => setReviewReason(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="حداقل یک جمله — چرا این مسیر؟"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReviewTask(null)}>
              انصراف
            </Button>
            <Button onClick={submitReview} disabled={reviewBusy || reviewReason.trim().length < 10}>
              {reviewBusy ? "در حال ثبت…" : "ثبت تصمیم"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
