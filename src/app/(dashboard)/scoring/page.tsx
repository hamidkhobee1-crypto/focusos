"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Gauge, Loader2, RefreshCw, Save, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ApiClientError, api } from "@/components/shared/api-client";
import { CRITERIA, scoreTier } from "@/components/shared/scoring-criteria";
import { formatFa } from "@/components/shared/format";
import type {
  CriterionKey,
  CriterionScores,
  Idea,
  IdeaScoreResponse,
} from "@/components/shared/api-types";
import type { ScoreSuggestion } from "@/lib/ai/helpers";
import { cn } from "@/lib/utils";

const ZERO_SCORES: CriterionScores = {
  revenue: 0,
  feasibility: 0,
  capital: 0,
  automation: 0,
  customerReach: 0,
  speed: 0,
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
    setScoreLoading(true);
    try {
      const res = await api<IdeaScoreResponse>(`/api/ideas/${idea.id}/score`);
      setScores({ ...ZERO_SCORES, ...(res.score ?? {}) });
      setTexts({
        strengths: res.strengths ?? "",
        weaknesses: res.weaknesses ?? "",
        costEstimate: res.costEstimate ?? "",
        timeEstimate: res.timeEstimate ?? "",
        assumptions: res.assumptions ?? "",
        missingInfo: res.missingInfo ?? "",
        risks: res.risks ?? "",
        nextResearchAction: res.nextResearchAction ?? "",
        rationale: res.rationale ?? "",
      });
      if (res.breakdown && res.breakdown.length > 0) setResult(res);
    } catch {
      setScores(ZERO_SCORES);
      setTexts(EMPTY_TEXTS);
    } finally {
      setScoreLoading(false);
    }
  };

  /** AI suggests all 6 scores (+ per-criterion reason); sliders stay fully
   *  editable and the rationale lands in its text field for review. */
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
        feasibility: res.suggestion.feasibility.score,
        capital: res.suggestion.capital.score,
        automation: res.suggestion.automation.score,
        customerReach: res.suggestion.customerReach.score,
        speed: res.suggestion.speed.score,
      }));
      setTexts((prev) => ({ ...prev, rationale: res.suggestion.rationale }));
      setSuggestion(res.suggestion);
      toast.success("پیشنهاد هوش مصنوعی اعمال شد — می‌توانید هر عدد را تنظیم کنید.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setSuggesting(false);
    }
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

  const tier = result ? scoreTier(result.finalScore) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="تحلیل ایده‌ها"
        description="هر ایده را با شش معیار وزن‌دار امتیاز بدهید؛ فقط امتیاز بالا کاندید پروژه می‌شود."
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
            <CardDescription>مرتب‌شده بر اساس امتیاز نهایی</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 w-full" />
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
                      className={`flex h-14 w-full items-center justify-between gap-2 rounded-lg border px-3 text-right transition-colors ${
                        selected?.id === idea.id
                          ? "border-primary bg-primary/10"
                          : "border-border bg-card hover:bg-accent/10"
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{idea.title}</span>
                      {idea.score ? (
                        <Badge variant="secondary">{formatFa(Math.round(idea.score.finalScore * 10) / 10)}</Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground">بدون امتیاز</Badge>
                      )}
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
              هر معیار از ۰ تا ۱۰۰ امتیاز دارد؛ امتیاز نهایی از میانگین وزن‌دار محاسبه می‌شود.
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
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : (
              <>
                <div className="space-y-4">
                  {CRITERIA.map((c) => (
                    <div key={c.key} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor={`slider-${c.key}`}>
                          {c.label} <span className="text-muted-foreground">({formatFa(c.weight)}٪)</span>
                        </Label>
                        <span className="text-sm font-semibold tabular-nums">{formatFa(scores[c.key])}</span>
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
                        className="h-2 w-full cursor-pointer accent-primary"
                        aria-label={c.label}
                      />
                      {suggestion ? (
                        <p className="text-xs leading-6 text-primary">
                          پیشنهاد: {formatFa(suggestion[c.key].score)} — {suggestion[c.key].reason}
                        </p>
                      ) : null}
                      <p className="text-xs text-muted-foreground">{c.hint}</p>
                    </div>
                  ))}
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
                    title="شش امتیاز پیشنهادی با دلیل هر معیار"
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
                        {formatFa(Math.round(result.finalScore * 10) / 10)}
                      </p>
                      <div className="flex-1 space-y-1">
                        <Progress value={result.finalScore} aria-label="امتیاز نهایی" />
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
                    <ul className="space-y-2">
                      {result.breakdown.map((b) => (
                        <li key={b.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium">{b.label}</span>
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
