"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Gauge, Loader2, RefreshCw, Save, Sparkles } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ApiClientError, api } from "@/components/shared/api-client";
import {
  BUCKET_LABELS,
  CRITERIA,
  INDEPENDENT_LABELS,
  scoreTier,
} from "@/components/shared/scoring-criteria";
import { formatFa } from "@/components/shared/format";
import type {
  CriterionKey,
  CriterionScores,
  Idea,
  IdeaScoreResponse,
} from "@/components/shared/api-types";
import { SCORE_TEXT_KEYS, type ScoreSuggestion } from "@/lib/ai/helpers";
import { computeFinalScore } from "@/modules/scoring/boost";
import {
  ATTRACTIVENESS_KEYS,
  computeAttractiveness,
  isHighRiskState,
} from "@/modules/scoring/engine";
import { cn } from "@/lib/utils";

const ZERO_SCORES: CriterionScores = {
  revenue: 0,
  problemIntensity: 0,
  technicalFeasibility: 0,
  lowCapital: 0,
  automation: 0,
  customerReach: 0,
  testSpeed: 0,
  competitiveEdge: 0,
};

interface TextFields {
  strengths: string;
  weaknesses: string;
  costEstimate: string;
  timeEstimate: string;
  assumptions: string;
  missingInfo: string;
  risks: string;
  nextResearchAction: string;
  rationale: string;
}

const EMPTY_TEXTS: TextFields = {
  strengths: "",
  weaknesses: "",
  costEstimate: "",
  timeEstimate: "",
  assumptions: "",
  missingInfo: "",
  risks: "",
  nextResearchAction: "",
  rationale: "",
};

const TEXT_FIELD_LABELS: { key: keyof TextFields; label: string }[] = [
  { key: "strengths", label: "نقاط قوت" },
  { key: "weaknesses", label: "نقاط ضعف" },
  { key: "costEstimate", label: "برآورد هزینه" },
  { key: "timeEstimate", label: "برآورد زمان" },
  { key: "assumptions", label: "فرضیات اثبات‌نشده" },
  { key: "missingInfo", label: "اطلاعات گم‌شده" },
  { key: "risks", label: "ریسک‌ها" },
  { key: "nextResearchAction", label: "اقدام تحقیقی بعدی" },
  { key: "rationale", label: "استدلال امتیازدهی" },
];

const BUCKET_TONES: Record<string, string> = {
  EXECUTE_FIRST: "bg-primary/15 text-primary border-primary/30",
  NEEDS_RESEARCH: "bg-muted text-muted-foreground border-border",
  MERGE_CANDIDATE: "bg-accent/20 text-accent-foreground border-accent/40",
  FUTURE_FIT: "bg-muted text-muted-foreground border-border",
  HIGH_RISK: "bg-destructive/10 text-destructive border-destructive/30",
  ARCHIVED: "bg-muted text-muted-foreground border-border",
};

interface BoostStepDto {
  key: CriterionKey;
  label: string;
  weight: number;
  from: number;
  to: number;
  sliderTo: number;
  finalGain: number;
}

interface BoostResponse {
  plan: {
    current: number;
    target: number;
    gap: number;
    reachable: boolean;
    ceiling: number;
    steps: BoostStepDto[];
  };
  projected: number;
  actions: { key: string; action: string }[];
  actionsAvailable: boolean;
  note: string;
}

function extractActiveTitle(details: unknown): string {
  if (details && typeof details === "object" && "activeProject" in details) {
    const ap: unknown = (details as Record<string, unknown>).activeProject;
    if (typeof ap === "string") return ap;
    if (ap && typeof ap === "object" && "title" in ap) {
      return String((ap as Record<string, unknown>).title);
    }
  }
  return "";
}

export default function ScoringPage() {
  const router = useRouter();
  const [ideas, setIdeas] = React.useState<Idea[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [selected, setSelected] = React.useState<Idea | null>(null);
  const [scoreLoading, setScoreLoading] = React.useState(false);
  const [scores, setScores] = React.useState<CriterionScores>(ZERO_SCORES);
  const [texts, setTexts] = React.useState<TextFields>(EMPTY_TEXTS);
  const [result, setResult] = React.useState<IdeaScoreResponse | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [converting, setConverting] = React.useState(false);
  const [switchTarget, setSwitchTarget] = React.useState<{ projectId: string; activeTitle: string } | null>(null);
  const [suggesting, setSuggesting] = React.useState(false);
  const [suggestion, setSuggestion] = React.useState<ScoreSuggestion | null>(null);
  const [autofilled, setAutofilled] = React.useState<ReadonlySet<string>>(new Set());
  const autofillTimer = React.useRef<number | null>(null);
  // Decision #40 — score-boost planner («۶۵ چطور به ۸۲ برسد»).
  const [boostLoading, setBoostLoading] = React.useState(false);
  const [boostTarget, setBoostTarget] = React.useState<string>("15");
  const [boost, setBoost] = React.useState<BoostResponse | null>(null);

  /** Highlight the fields the AI just drafted for a few seconds (#24). */
  const flashFields = React.useCallback((keys: readonly string[]) => {
    if (autofillTimer.current !== null) window.clearTimeout(autofillTimer.current);
    setAutofilled(new Set(keys));
    autofillTimer.current = window.setTimeout(() => {
      setAutofilled(new Set());
      autofillTimer.current = null;
    }, 5000);
  }, []);

  const loadIdeas = React.useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ ideas: Idea[] }>("/api/ideas");
      const list = Array.isArray(data?.ideas) ? [...data.ideas] : [];
      list.sort((a, b) => (b.score?.finalScore ?? -1) - (a.score?.finalScore ?? -1));
      setIdeas(list);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadIdeas();
  }, [loadIdeas]);

  const selectIdea = async (idea: Idea) => {
    setSelected(idea);
    setResult(null);
    setSuggestion(null);
    setBoost(null);
    setScoreLoading(true);
    try {
      const res = await api<IdeaScoreResponse>(`/api/ideas/${idea.id}/score`);
      // The persisted row (criteria + the 9 texts) lives INSIDE res.score —
      // the GET envelope is { score: row | null }. Reading the texts at the
      // top level used to silently wipe saved fields on every re-select
      // (decision #24, bug fix).
      const row = res.score;
      setScores({ ...ZERO_SCORES, ...(row ?? {}) });
      setTexts({
        strengths: row?.strengths ?? "",
        weaknesses: row?.weaknesses ?? "",
        costEstimate: row?.costEstimate ?? "",
        timeEstimate: row?.timeEstimate ?? "",
        assumptions: row?.assumptions ?? "",
        missingInfo: row?.missingInfo ?? "",
        risks: row?.risks ?? "",
        nextResearchAction: row?.nextResearchAction ?? "",
        rationale: row?.rationale ?? "",
      });
      if (res.breakdown && res.breakdown.length > 0) setResult(res);
    } catch {
      setScores(ZERO_SCORES);
      setTexts(EMPTY_TEXTS);
    } finally {
      setScoreLoading(false);
    }
  };

  /** AI drafts the full profile: all 8 scores (+ per-criterion reason) AND
   *  the 8 analytical review fields + rationale (decision #24). Everything
   *  stays editable; non-empty AI texts overwrite, the rest are kept. */
  const suggestScores = async () => {
    if (!selected || suggesting) return;
    setSuggesting(true);
    try {
      const res = await api<{ suggestion: ScoreSuggestion; source: string }>(
        "/api/ideas/suggest-scores",
        { method: "POST", body: JSON.stringify({ ideaId: selected.id }) }
      );
      setScores((prev) => ({
        ...prev,
        revenue: res.suggestion.revenue.score,
        problemIntensity: res.suggestion.problemIntensity.score,
        technicalFeasibility: res.suggestion.technicalFeasibility.score,
        lowCapital: res.suggestion.lowCapital.score,
        automation: res.suggestion.automation.score,
        customerReach: res.suggestion.customerReach.score,
        testSpeed: res.suggestion.testSpeed.score,
        competitiveEdge: res.suggestion.competitiveEdge.score,
      }));
      const drafted: string[] = [];
      setTexts((prev) => {
        const next = { ...prev };
        for (const key of SCORE_TEXT_KEYS) {
          const value = (res.suggestion[key] ?? "").trim();
          if (value) {
            next[key] = value;
            drafted.push(key);
          }
        }
        next.rationale = res.suggestion.rationale;
        return next;
      });
      flashFields([...drafted, "rationale"]);
      setSuggestion(res.suggestion);
      toast.success("پیشنهاد هوش مصنوعی اعمال شد — امتیازها و همه‌ی فیلدهای تحلیلی پر شدند؛ می‌توانید ویرایش کنید.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setSuggesting(false);
    }
  };

  /** Build the deterministic boost plan for the selected idea (decision #40). */
  const fetchBoost = async () => {
    if (!selected || boostLoading) return;
    const target = computeFinalScore(scores) + Number(boostTarget || "0");
    setBoostLoading(true);
    try {
      const res = await api<BoostResponse>("/api/ideas/score-boost", {
        method: "POST",
        body: JSON.stringify({ ideaId: selected.id, target: Math.min(100, Math.round(target)) }),
      });
      setBoost(res);
      if (res.plan.steps.length === 0) {
        toast.info("امتیاز فعلی از هدف بالاتر است — هدف بیشتری انتخاب کنید.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBoostLoading(false);
    }
  };

  /** Apply the plan's rounded raises to the sliders — a simulation the user
   *  reviews and saves themselves (nothing is persisted here). */
  const applyBoost = () => {
    if (!boost || boost.plan.steps.length === 0) return;
    setScores((prev) => {
      const next = { ...prev };
      for (const step of boost.plan.steps) next[step.key] = step.sliderTo;
      return next;
    });
    toast.success(
      `پیش‌نمایش اعمال شد — امتیاز زنده به حدود ${formatFa(boost.projected)} می‌رسد؛ ذخیره با شماست.`
    );
  };

  const saveScore = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const payload = { ...scores, ...texts };
      const res = await api<IdeaScoreResponse>(`/api/ideas/${selected.id}/score`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      setResult(res);
      toast.success("امتیاز ذخیره شد");
      await loadIdeas();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setSaving(false);
    }
  };

  const activateProject = React.useCallback(
    async (projectId: string, confirmSwitch: boolean) => {
      await api<unknown>(`/api/projects/${projectId}/activate`, {
        method: "POST",
        body: JSON.stringify({ confirmSwitch }),
      });
    },
    []
  );

  const convertToProject = async () => {
    if (!selected) return;
    setConverting(true);
    try {
      const res = await api<{ project: { id: string } }>("/api/projects", {
        method: "POST",
        body: JSON.stringify({ ideaId: selected.id, role: "MAIN", title: selected.title }),
      });
      const project = res.project;
      try {
        await activateProject(project.id, false);
        toast.success("پروژه ساخته و فعال شد");
        router.push(`/projects/${project.id}`);
      } catch (error) {
        if (error instanceof ApiClientError && error.code === "PRIMARY_ACTIVE_EXISTS") {
          setSwitchTarget({ projectId: project.id, activeTitle: extractActiveTitle(error.details) });
        } else {
          toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
        }
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setConverting(false);
    }
  };

  const confirmSwitch = async () => {
    if (!switchTarget) return;
    await activateProject(switchTarget.projectId, true);
    toast.success("پروژه‌ی اصلی با موفقیت جایگزین شد");
    const target = switchTarget.projectId;
    setSwitchTarget(null);
    router.push(`/projects/${target}`);
  };

  const tier = result ? scoreTier(result.finalScore ?? 0) : null;
  const independent = result?.independent;
  // The API types the list as string[], but the server only ever sends the
  // 8 criterion keys — a typed view for the engine's exact math (wave #77).
  const unknownKeys = (result?.unknownCriteria ?? []) as CriterionKey[];
  /** Live what-if score — recomputed on every slider move with engine-v2 weights. */
  const liveScore = computeFinalScore(scores);

  // Wave #77 — the honest live risk preview. The SAME documented equation
  // the classifier uses (attractiveness ≥ 65 while evidence ≤ 25), computed
  // on every slider move with the exported engine math — never a parallel
  // formula. Evidence is only known once the idea has a saved score (the
  // same state the boost plan requires); without it no risk is claimed.
  const evidenceScore = independent?.evidence;
  const evidenceKnown = typeof evidenceScore === "number";
  const liveAttractiveness = computeAttractiveness(scores, unknownKeys);
  const liveRisk = evidenceKnown && isHighRiskState(liveAttractiveness, evidenceScore!);

  // The boost plan's projected state: same rule over the sliders AFTER the
  // plan's rounded raises — the warning shows BEFORE «اعمال» is clicked.
  const projectedScores: CriterionScores = boost
    ? (() => {
        const next = { ...scores };
        for (const step of boost.plan.steps) next[step.key] = step.sliderTo;
        return next;
      })()
    : scores;
  const projectedAttractiveness = computeAttractiveness(projectedScores, unknownKeys);
  const projectedRisk =
    boost !== null &&
    boost.plan.steps.length > 0 &&
    evidenceKnown &&
    isHighRiskState(projectedAttractiveness, evidenceScore!);

  return (
    <div className="space-y-6">
      <PageHeader
        title="هوشمندی ایده‌ها"
        description="هر ایده را با ۸ معیار وزن‌دار امتیاز بدهید؛ سه شاخص مستقل (جاذبه، تناسب، شواهد) هرگز در یک عدد ادغام نمی‌شوند."
        voiceClip="scoring"
        actions={
          <Button variant="outline" onClick={() => void loadIdeas()} disabled={loading} className="h-11">
            <RefreshCw className="size-4" aria-hidden="true" />
            به‌روزرسانی
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Idea list — first child renders on the right in RTL */}
        <Card className="lg:order-1">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">لیست ایده‌ها</CardTitle>
            <CardDescription>مرتب‌شده بر اساس امتیاز نهایی، با برچسب دسته‌بندی هوشمند</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : ideas.length === 0 ? (
              <EmptyState
                icon={Gauge}
                title="ایده‌ای برای تحلیل نیست"
                hint="اول از صندوق ایده‌ها یک ایده ثبت کنید."
              />
            ) : (
              <ul className="max-h-[28rem] space-y-2 overflow-y-auto pr-1">
                {ideas.map((idea) => (
                  <li key={idea.id}>
                    <button
                      type="button"
                      onClick={() => void selectIdea(idea)}
                      className={`flex w-full flex-col gap-1.5 rounded-lg border p-3 text-right transition-colors ${
                        selected?.id === idea.id
                          ? "border-primary bg-primary/10"
                          : "border-border bg-card hover:bg-accent/10"
                      }`}
                    >
                      <div className="flex h-6 items-center justify-between gap-2">
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{idea.title}</span>
                        {idea.score ? (
                          <Badge variant="secondary">{formatFa(Math.round((idea.score.finalScore ?? 0) * 10) / 10)}</Badge>
                        ) : (
                          <Badge variant="outline" className="text-muted-foreground">بدون امتیاز</Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {idea.intelligence ? (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${BUCKET_TONES[idea.intelligence.bucket] ?? BUCKET_TONES.NEEDS_RESEARCH}`}
                          >
                            {BUCKET_LABELS[idea.intelligence.bucket]}
                          </span>
                        ) : null}
                        {idea.intelligence?.unknownCriteria?.length ? (
                          <span className="rounded-full border border-dashed px-2 py-0.5 text-[11px] text-muted-foreground">
                            {formatFa(idea.intelligence.unknownCriteria.length)} معیار نامشخص
                          </span>
                        ) : null}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Scoring form + result */}
        <Card className="lg:order-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {selected ? `تحلیل: ${selected.title}` : "فرم امتیازدهی"}
            </CardTitle>
            <CardDescription>
              هر معیار از ۰ تا ۱۰۰ امتیاز دارد؛ امتیاز نهایی از میانگین وزن‌دار ۸ معیار محاسبه می‌شود.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {!selected ? (
              <EmptyState
                icon={Gauge}
                title="یک ایده را انتخاب کنید"
                hint="از فهرست سمت راست یک ایده انتخاب کنید تا فرم امتیازدهی باز شود."
              />
            ) : scoreLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 8 }).map((_, i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : (
              <>
                {selected.intelligence ? (
                  <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 text-xs leading-6">
                    <span className="font-semibold text-primary">
                      دسته‌بندی: {BUCKET_LABELS[selected.intelligence.bucket]}
                    </span>
                    {" — "}
                    {selected.intelligence.reason}
                  </div>
                ) : null}

                <div className="space-y-4">
                  {/* Decision #40 — live what-if score above the sliders */}
                  <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2">
                    <span className="text-sm text-muted-foreground">
                      امتیاز زندهٔ فرم — با هر حرکت اسلایدر همین‌جا تغییر می‌کند
                    </span>
                    <span className="text-lg font-bold tabular-nums text-primary">{formatFa(liveScore)}</span>
                  </div>

                  {/* Decision #40 — deterministic boost planner («۶۵ چطور به ۸۲ برسد») */}
                  <div
                    className={cn(
                      "rounded-xl border p-3",
                      projectedRisk
                        ? "border-destructive/40 bg-destructive/10"
                        : "border-primary/25 bg-primary/5"
                    )}
                  >
                    <p className={cn("text-sm font-semibold", projectedRisk ? "text-destructive" : "text-primary")}>
                      برنامهٔ ارتقای امتیاز
                    </p>
                    <p className="mt-1 text-xs leading-6 text-muted-foreground">
                      چقدر می‌خواهید امتیاز بالاتر برود؟ برنامهٔ دقیق و قابل‌راستی‌آزمایی می‌سازیم —
                      مثلاً از ۶۵ به ۸۲ با تغییر همین پارامترها.
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {["5", "10", "15", "20"].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setBoostTarget(v)}
                          className={cn(
                            "h-8 rounded-full border px-3 text-xs font-medium transition-colors",
                            boostTarget === v
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border bg-background text-muted-foreground hover:border-primary/50"
                          )}
                        >
                          +{formatFa(Number(v))}
                        </button>
                      ))}
                      <Input
                        value={boostTarget}
                        onChange={(e) => {
                          const n = e.target.value.replace(/[^0-9]/g, "");
                          setBoostTarget(n);
                        }}
                        inputMode="numeric"
                        aria-label="هدف دلخواه افزایش امتیاز"
                        placeholder="دلخواه"
                        className="h-8 w-20 text-xs"
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8"
                        onClick={() => void fetchBoost()}
                        disabled={boostLoading || !selected}
                      >
                        {boostLoading ? (
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="size-4 text-primary" aria-hidden="true" />
                        )}
                        برنامهٔ ارتقا را بساز
                      </Button>
                    </div>

                    {boost && boost.plan.steps.length > 0 ? (
                      <div className="mt-3 space-y-2">
                        <p className="text-xs leading-6">
                          <span className="font-semibold">
                            {formatFa(boost.plan.current)} → هدف {formatFa(boost.plan.target)}
                          </span>
                          {" "}
                          — با این تغییرها به حدود {formatFa(boost.projected)} می‌رسید (سقف فعلی:
                          {" "}
                          {formatFa(boost.plan.ceiling)}).
                        </p>
                        <ol className="space-y-2">
                          {boost.plan.steps.map((step) => {
                            const action = boost.actions.find((a) => a.key === step.key);
                            return (
                              <li key={step.key} className="rounded-lg border bg-background p-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-sm font-medium">
                                    {step.label} <span className="text-muted-foreground">(وزن {formatFa(step.weight)}٪)</span>
                                  </span>
                                  <span className="text-xs font-semibold tabular-nums text-primary">
                                    {formatFa(step.from)} → {formatFa(step.sliderTo)}
                                    <span className="text-muted-foreground"> (+{formatFa(Math.round(step.finalGain * 10) / 10)})</span>
                                  </span>
                                </div>
                                {action ? (
                                  <p className="mt-1.5 text-xs leading-6 text-muted-foreground">
                                    اقدام پیشنهادی: {action.action}
                                  </p>
                                ) : null}
                              </li>
                            );
                          })}
                        </ol>
                        {projectedRisk ? (
                          <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-6 text-destructive">
                            هشدار ریسک: اعمال این برنامه جاذبهٔ ایده را به {formatFa(projectedAttractiveness)}
                            {" "}
                            می‌رساند در حالی که شواهد واقعی فقط {formatFa(Math.round(evidenceScore!))} از ۱۰۰ است —
                            ایده به دستهٔ «پرریسک» می‌افتد؛ ارتقای امتیاز بدون تقویت شواهد، ریسک را بالا می‌برد،
                            نه امنیت را. اول تحقیق و آزمایش، بعد امتیاز بالاتر.
                          </p>
                        ) : null}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Button variant="outline" size="sm" className="h-8" onClick={applyBoost}>
                            اعمال روی اسلایدرها (پیش‌نمایش)
                          </Button>
                          <p className="text-[11px] leading-5 text-muted-foreground">{boost.note}</p>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {liveRisk ? (
                    <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-6 text-destructive">
                      هشدار ریسک: با همین امتیازها جاذبهٔ ایده {formatFa(liveAttractiveness)} است اما شواهد
                      واقعی فقط {formatFa(Math.round(evidenceScore!))} از ۱۰۰ — این وضعیت در دسته‌بندی
                      «پرریسک» می‌افتد. نوارهای معیارهایی که جاذبه را بالا می‌برند هشدار رنگ گرفته‌اند؛
                      امتیاز را پایین بیاورید یا شواهد (تحقیق/آزمایش) اضافه کنید.
                    </p>
                  ) : null}

                  {CRITERIA.map((c) => {
                    const isUnknown = unknownKeys.includes(c.key);
                    // Wave #77 — the intelligent bar color: the four sliders
                    // that feed attractiveness carry the risk signal (the
                    // documented HIGH_RISK equation), the rest stay primary.
                    const riskTinted = liveRisk && ATTRACTIVENESS_KEYS.includes(c.key);
                    return (
                      <div key={c.key} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor={`slider-${c.key}`} className={cn(riskTinted && "text-destructive")}>
                            {c.label} <span className="text-muted-foreground">({formatFa(c.weight)}٪)</span>
                            {isUnknown ? (
                              <span className="mr-1 rounded-full border border-dashed px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                نامشخص
                              </span>
                            ) : null}
                          </Label>
                          <span className={cn("text-sm font-semibold tabular-nums", riskTinted && "text-destructive")}>
                            {formatFa(scores[c.key])}
                          </span>
                        </div>
                        <input
                          id={`slider-${c.key}`}
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={scores[c.key]}
                          onChange={(e) =>
                            setScores((prev) => ({ ...prev, [c.key]: Number(e.target.value) }))
                          }
                          className={cn(
                            "h-2 w-full cursor-pointer",
                            riskTinted ? "accent-destructive" : "accent-primary"
                          )}
                          aria-label={c.label}
                          aria-invalid={riskTinted || undefined}
                        />
                        {suggestion ? (
                          <p className="text-xs leading-6 text-primary">
                            پیشنهاد: {formatFa(suggestion[c.key].score)} — {suggestion[c.key].reason}
                          </p>
                        ) : null}
                        <p className="text-xs text-muted-foreground">{c.hint}</p>
                      </div>
                    );
                  })}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {TEXT_FIELD_LABELS.map((f) => (
                    <div key={f.key} className="space-y-1.5">
                      <Label htmlFor={`text-${f.key}`}>{f.label}</Label>
                      <Textarea
                        id={`text-${f.key}`}
                        value={texts[f.key]}
                        onChange={(e) => setTexts((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        rows={2}
                        className={autofilled.has(f.key) ? "ring-2 ring-primary/60" : undefined}
                      />
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => void saveScore()} disabled={saving} className="h-11 flex-1 sm:flex-none">
                    {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
                    ذخیره امتیاز
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void suggestScores()}
                    disabled={suggesting}
                    className="h-11 flex-1 sm:flex-none"
                    title="امتیازها و همه‌ی فیلدهای تحلیلی پیشنهاد می‌شود"
                  >
                    {suggesting ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="size-4 text-primary" aria-hidden="true" />
                    )}
                    پیشنهاد هوش مصنوعی
                  </Button>
                </div>

                {result ? (
                  <div className="space-y-4 rounded-xl border bg-muted/40 p-4">
                    <div className="flex items-center gap-4">
                      <p className="text-4xl font-bold tabular-nums">
                        {formatFa(Math.round((result.finalScore ?? 0) * 10) / 10)}
                      </p>
                      <div className="flex-1 space-y-1">
                        <Progress value={result.finalScore ?? 0} aria-label="امتیاز نهایی" />
                        <p
                          className={cn(
                            "text-xs font-medium",
                            tier?.tone === "good" && "text-primary",
                            tier?.tone === "ok" && "text-accent-foreground dark:text-accent",
                            tier?.tone === "weak" && "text-destructive"
                          )}
                        >
                          {tier?.label}
                        </p>
                      </div>
                    </div>

                    {unknownKeys.length > 0 ? (
                      <p className="rounded-lg border border-dashed bg-background px-3 py-2 text-xs leading-6 text-muted-foreground">
                        {formatFa(unknownKeys.length)} معیار هنوز ارزیابی نشده و در امتیاز نهایی با مقدار خنثی ۵۰ لحاظ شده است:
                        {" "}
                        {unknownKeys
                          .map((k) => CRITERIA.find((c) => c.key === k)?.label ?? k)
                          .join("، ")}
                        .
                      </p>
                    ) : null}

                    {/* Three independent scores — never merged */}
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ["attractiveness", independent?.attractiveness],
                          ["profileFit", independent?.profileFit],
                          ["evidence", independent?.evidence],
                        ] as const
                      ).map(([key, value]) => (
                        <div key={key} className="rounded-lg border bg-background p-2.5 text-center">
                          <p className="text-[11px] text-muted-foreground">{INDEPENDENT_LABELS[key]}</p>
                          <p className="mt-1 text-lg font-bold tabular-nums">
                            {value === undefined ? "—" : formatFa(Math.round(value))}
                          </p>
                        </div>
                      ))}
                    </div>

                    <ul className="space-y-2">
                      {(result.breakdown ?? []).map((b) => (
                        <li key={b.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium">
                              {b.label}
                              {b.unknown ? (
                                <span className="mr-1 rounded-full border border-dashed px-1.5 text-[10px] text-muted-foreground">
                                  نامشخص
                                </span>
                              ) : null}
                            </span>
                            <span className="text-muted-foreground">
                              {formatFa(b.score)}/۱۰۰ — وزن {formatFa(b.weight)}٪ — سهم {formatFa(Math.round(b.contribution * 10) / 10)}
                            </span>
                          </div>
                          <Progress value={b.score} className="h-2" aria-label={b.label} />
                        </li>
                      ))}
                    </ul>
                    <Button
                      onClick={() => void convertToProject()}
                      disabled={converting}
                      className="h-11 w-full"
                    >
                      {converting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ArrowLeft className="size-4" aria-hidden="true" />}
                      تبدیل به پروژه
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={switchTarget !== null}
        onOpenChange={(open) => !open && setSwitchTarget(null)}
        title="تعویض پروژه اصلی"
        description={`پروژه‌ی اصلی فعال${switchTarget?.activeTitle ? ` (${switchTarget.activeTitle})` : ""} متوقف و این پروژه فعال می‌شود. ادامه می‌دهید؟`}
        confirmLabel="توقف پروژه فعلی و فعال‌سازی"
        onConfirm={confirmSwitch}
      />
    </div>
  );
}
