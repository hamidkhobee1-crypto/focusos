"use client";

/**
 * Direction chain page (hardening/structure wave) — the visible top half of
 * the planning chain: Vision → Objective → KeyResult → Project → Milestone →
 * Task → Evidence. Until this page existed the product had NOTHING above a
 * project: the user's direction lived nowhere and progress was an opinion
 * instead of a number. Everything here is user-authored; 0/empty values are
 * honest "not provided yet" (never fabricated), and KR progress is an
 * explicit audited update.
 *
 * Mobile-first, RTL-native (the app is Persian-first), theme-safe tokens
 * only, and every icon-only control carries an aria-label.
 */

import * as React from "react";
import { Compass, Loader2, Plus, Target, Trash2, TrendingUp } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/shared/empty-state";
import { api, ApiClientError } from "@/components/shared/api-client";
import { formatFa } from "@/components/shared/format";

interface KeyResult {
  id: string;
  objectiveId: string;
  title: string;
  unit: string;
  baselineValue: number;
  targetValue: number;
  currentValue: number;
  status: string;
}

interface Objective {
  id: string;
  visionId: string;
  title: string;
  status: string;
  keyResults: KeyResult[];
  projectCount: number;
  /** Serialized Prisma include (`_count.projects`) — read defensively. */
  _count?: { projects: number };
}

interface Vision {
  id: string;
  title: string;
  statement: string;
  horizonYear: number;
  active: boolean;
  objectives: Objective[];
}

interface TreePayload {
  visions: Array<Vision & { objectives: Array<Objective & { projectCount?: number; _count?: { projects: number } }> }>;
}

function krProgressPercent(kr: KeyResult): number | null {
  const span = kr.targetValue - kr.baselineValue;
  if (span === 0) return null; // honest: an unmeasurable KR shows no fake percent
  const pct = Math.round(((kr.currentValue - kr.baselineValue) / span) * 100);
  return Math.max(0, Math.min(100, pct));
}

export function DirectionClient() {
  const [visions, setVisions] = React.useState<TreePayload["visions"] | null>(null);
  const [visionTitle, setVisionTitle] = React.useState("");
  const [visionStatement, setVisionStatement] = React.useState("");
  const [objectiveTitle, setObjectiveTitle] = React.useState("");
  const [krTitle, setKrTitle] = React.useState("");
  const [krTarget, setKrTarget] = React.useState("");
  const [krUnit, setKrUnit] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [lastVisionId, setLastVisionId] = React.useState<string | null>(null);
  const [lastObjectiveId, setLastObjectiveId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    try {
      const payload = await api<TreePayload>("/api/visions");
      setVisions(payload.visions);
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "خواندن چشم‌اندازها ناموفق بود");
      setVisions([]);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const createVision = async () => {
    if (!visionTitle.trim()) return;
    setBusy("vision");
    try {
      await api("/api/visions", {
        method: "POST",
        body: JSON.stringify({ title: visionTitle.trim(), statement: visionStatement.trim() || undefined }),
      });
      toast.success("چشم‌انداز ثبت شد");
      setVisionTitle("");
      setVisionStatement("");
      await load();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "ثبت چشم‌انداز ناموفق بود");
    } finally {
      setBusy(null);
    }
  };

  const createObjective = async (visionId: string) => {
    if (!objectiveTitle.trim()) return;
    setBusy(`obj-${visionId}`);
    try {
      const res = await api<{ objective: { id: string } }>("/api/objectives", {
        method: "POST",
        body: JSON.stringify({ visionId, title: objectiveTitle.trim() }),
      });
      toast.success("هدف ثبت شد");
      setObjectiveTitle("");
      setLastVisionId(visionId);
      setLastObjectiveId(res.objective.id);
      await load();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "ثبت هدف ناموفق بود");
    } finally {
      setBusy(null);
    }
  };

  const createKr = async (objectiveId: string) => {
    if (!krTitle.trim()) return;
    setBusy(`kr-${objectiveId}`);
    try {
      await api("/api/key-results", {
        method: "POST",
        body: JSON.stringify({
          objectiveId,
          title: krTitle.trim(),
          unit: krUnit.trim() || undefined,
          targetValue: krTarget ? Number(krTarget) : undefined,
        }),
      });
      toast.success("نتیجهٔ کلیدی ثبت شد");
      setKrTitle("");
      setKrTarget("");
      setKrUnit("");
      await load();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "ثبت نتیجهٔ کلیدی ناموفق بود");
    } finally {
      setBusy(null);
    }
  };

  const updateKrValue = async (kr: KeyResult) => {
    const input = window.prompt(`مقدار فعلی «${kr.title}» را وارد کنید (اکنون: ${kr.currentValue})`, String(kr.currentValue));
    if (input === null) return;
    const value = Number(input);
    if (!Number.isFinite(value)) {
      toast.error("مقدار باید یک عدد باشد");
      return;
    }
    setBusy(`krv-${kr.id}`);
    try {
      await api(`/api/key-results/${kr.id}`, { method: "PATCH", body: JSON.stringify({ currentValue: value }) });
      toast.success("مقدار به‌روزرسانی شد (در تاریخچهٔ تصمیم‌ها لاگ شد)");
      await load();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "به‌روزرسانی ناموفق بود");
    } finally {
      setBusy(null);
    }
  };

  const deleteVision = async (id: string) => {
    setBusy(`del-${id}`);
    try {
      await api(`/api/visions/${id}`, { method: "DELETE" });
      toast.success("چشم‌انداز حذف شد — پروژه‌های مرتبط دست‌نخورده ماندند");
      await load();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "حذف ناموفق بود");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">

      {/* Create a vision */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Compass className="size-5" aria-hidden="true" />
            چشم‌انداز جدید
          </CardTitle>
          <CardDescription>جهت کلی را با جملهٔ خودت بنویس؛ سال افق اختیاری است.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="vision-title">عنوان چشم‌انداز</Label>
            <Input
              id="vision-title"
              value={visionTitle}
              onChange={(e) => setVisionTitle(e.target.value)}
              maxLength={120}
              placeholder="مثلاً: سال استقلال مالی"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="vision-statement">شرح (اختیاری)</Label>
            <Input
              id="vision-statement"
              value={visionStatement}
              onChange={(e) => setVisionStatement(e.target.value)}
              maxLength={2000}
              placeholder="یک جملهٔ صادقانه دربارهٔ مقصد"
            />
          </div>
          <Button onClick={createVision} disabled={busy !== null || !visionTitle.trim()}>
            {busy === "vision" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
            ثبت چشم‌انداز
          </Button>
        </CardContent>
      </Card>

      {/* The tree */}
      {visions === null ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground" aria-live="polite">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          در حال خواندن نقشهٔ جهت...
        </div>
      ) : visions.length === 0 ? (
        <EmptyState
          icon={Compass}
          title="هنوز هیچ چشم‌اندازی ثبت نشده"
          hint="اولین چشم‌انداز را بنویس تا اهداف و پروژه‌ها به آن وصل شوند."
        />
      ) : (
        visions.map((v) => (
          <Card key={v.id}>
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <CardTitle className="text-base">{v.title}</CardTitle>
                  {v.statement ? <CardDescription>{v.statement}</CardDescription> : null}
                  {v.horizonYear > 0 ? (
                    <p className="text-xs text-muted-foreground">افق: سال {formatFa(v.horizonYear)}</p>
                  ) : null}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => deleteVision(v.id)}
                  disabled={busy !== null}
                  aria-label={`حذف چشم‌انداز ${v.title}`}
                >
                  {busy === `del-${v.id}` ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 className="size-4" aria-hidden="true" />
                  )}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {v.objectives.length === 0 ? (
                <p className="text-sm text-muted-foreground">هنوز هدفی برای این چشم‌انداز ثبت نشده است.</p>
              ) : (
                v.objectives.map((o) => {
                  const projectCount = o.projectCount ?? o._count?.projects ?? 0;
                  return (
                  <div key={o.id} className="rounded-lg border border-border/60 p-3 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex items-center gap-2 text-sm font-semibold">
                        <Target className="size-4" aria-hidden="true" />
                        {o.title}
                      </p>
                      <span className="text-xs text-muted-foreground">
                        {projectCount > 0 ? `${formatFa(projectCount)} پروژهٔ متصل` : "بدون پروژهٔ متصل"}
                      </span>
                    </div>
                    {o.keyResults.length === 0 ? (
                      <p className="text-xs text-muted-foreground">این هدف هنوز قابل اندازه‌گیری نیست — یک نتیجهٔ کلیدی اضافه کن.</p>
                    ) : (
                      <ul className="space-y-2">
                        {o.keyResults.map((kr) => {
                          const pct = krProgressPercent(kr);
                          return (
                            <li key={kr.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-2">
                              <div className="min-w-0 flex-1">
                                <p className="flex items-center gap-1.5 text-sm">
                                  <TrendingUp className="size-3.5 shrink-0" aria-hidden="true" />
                                  <span className="truncate">{kr.title}</span>
                                </p>
                                <p className="mt-0.5 text-xs text-muted-foreground" dir="ltr">
                                  {formatFa(kr.currentValue)} / {formatFa(kr.targetValue)} {kr.unit}
                                </p>
                              </div>
                              {pct !== null ? (
                                <span className="rounded-full bg-foreground/10 px-2 py-0.5 text-xs font-medium tabular-nums">
                                  {formatFa(pct)}٪
                                </span>
                              ) : null}
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => updateKrValue(kr)}
                                disabled={busy !== null}
                                aria-label={`به‌روزرسانی مقدار فعلی ${kr.title}`}
                              >
                                {busy === `krv-${kr.id}` ? (
                                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                                ) : null}
                                ثبت مقدار
                              </Button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {/* Add a KR to THIS objective */}
                    {lastObjectiveId === o.id || o.keyResults.length === 0 ? (
                      <div className="grid gap-2 sm:grid-cols-[1fr_120px_100px_auto]">
                        <Input
                          aria-label="عنوان نتیجهٔ کلیدی"
                          value={krTitle}
                          onChange={(e) => setKrTitle(e.target.value)}
                          maxLength={120}
                          placeholder="نتیجهٔ کلیدی (قابل اندازه‌گیری)"
                        />
                        <Input
                          aria-label="مقدار هدف"
                          value={krTarget}
                          onChange={(e) => setKrTarget(e.target.value)}
                          inputMode="decimal"
                          dir="ltr"
                          placeholder="هدف"
                        />
                        <Input
                          aria-label="واحد"
                          value={krUnit}
                          onChange={(e) => setKrUnit(e.target.value)}
                          maxLength={30}
                          placeholder="واحد"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => createKr(o.id)}
                          disabled={busy !== null || !krTitle.trim()}
                          aria-label="ثبت نتیجهٔ کلیدی"
                        >
                          {busy === `kr-${o.id}` ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
                          افزودن
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  );
                })
              )}

              {/* Add an objective to THIS vision */}
              <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                <Input
                  aria-label={`عنوان هدف جدید برای ${v.title}`}
                  value={lastVisionId === v.id ? objectiveTitle : ""}
                  onChange={(e) => {
                    setLastVisionId(v.id);
                    setObjectiveTitle(e.target.value);
                  }}
                  maxLength={120}
                  placeholder="هدف جدید برای این چشم‌انداز"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => createObjective(v.id)}
                  disabled={busy !== null || (lastVisionId === v.id && !objectiveTitle.trim())}
                  aria-label="ثبت هدف"
                >
                  {busy === `obj-${v.id}` ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
                  ثبت هدف
                </Button>
              </div>
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
