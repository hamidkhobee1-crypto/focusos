"use client";

/**
 * «نمایش در یک نگاه» (wave #66) — the comprehensive READ-ONLY idea view.
 *
 * Owner complaint: the idea inbox card showed only a title, a few badges and
 * a 2-line description, and the only way to READ an idea was opening the
 * EDIT form — so the inbox felt neither user-friendly nor complete. This
 * dialog is the fix: EVERY stored field of the idea (including the deep
 * profile — revenue paths, features, competitor analysis with pros/cons —
 * plus dates in Jalali) is laid out in one scannable view.
 *
 * Honesty contract: a field the user never filled is NOT hidden and NOT
 * invented — it renders as «ثبت نشده». Competitors carry a RESEARCHED badge
 * only when a source URL exists (the same rule the form uses); dates come
 * from the stored rows; no score is recomputed here.
 */

import * as React from "react";
import { CalendarDays, ExternalLink, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDateTimeFa, formatFa } from "@/components/shared/format";
import { useSettings } from "@/components/shared/settings-context";
import { BUCKET_LABELS } from "@/components/shared/scoring-criteria";
import type {
  Idea,
  IdeaAcquisitionChannelEntry,
  IdeaAdvertisingChannelEntry,
  IdeaCompetitorEntry,
  IdeaFeatureEntry,
  IdeaProductionStepEntry,
  IdeaRevenuePathEntry,
  IdeaStrengthEntry,
  IdeaWeaknessEntry,
  ResearchLink,
} from "@/components/shared/api-types";

// ---------- pure JSON-or-string parsers (node-testable) ----------

/** Deep-profile rows: array of objects (API) or a JSON string (DB column). */
export function glanceDeepRows(
  value: unknown,
  key: string,
): Array<Record<string, string>> {
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  const rows: Array<Record<string, string>> = [];
  for (const item of parsed) {
    if (typeof item !== "object" || item === null) continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec[key] !== "string" || (rec[key] as string).trim() === "") continue;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(rec)) {
      out[k] = typeof v === "string" ? v : "";
    }
    rows.push(out);
  }
  return rows;
}

export function glanceTags(value: unknown): string[] {
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(parsed)
    ? parsed.filter((x): x is string => typeof x === "string" && x.trim() !== "")
    : [];
}

export function glanceLinks(value: unknown): ResearchLink[] {
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (x): x is ResearchLink =>
      typeof x === "object" &&
      x !== null &&
      typeof (x as ResearchLink).url === "string" &&
      (x as ResearchLink).url.trim() !== "",
  );
}

// ---------- small presentational helpers ----------

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        {title}
        {typeof count === "number" ? (
          <Badge variant="secondary" className="text-muted-foreground">
            {formatFa(count)}
          </Badge>
        ) : null}
      </h3>
      {children}
    </section>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  const empty = value.trim() === "";
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {empty ? (
        <p className="text-sm italic text-muted-foreground/70">ثبت نشده</p>
      ) : (
        <p className="whitespace-pre-wrap text-sm leading-6">{value}</p>
      )}
    </div>
  );
}

function EmptyHint({ text }: { text: string }) {
  return <p className="text-sm italic text-muted-foreground/70">{text}</p>;
}

interface IdeaGlanceDialogProps {
  idea: Idea | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Switch from reading to editing (opens the full form). */
  onEdit: (idea: Idea) => void;
}

export function IdeaGlanceDialog({ idea, open, onOpenChange, onEdit }: IdeaGlanceDialogProps) {
  const { settings } = useSettings();
  const tz = settings?.timezone ?? "Asia/Tehran";

  const revenuePaths = idea
    ? (glanceDeepRows(idea.revenuePaths, "model") as unknown as IdeaRevenuePathEntry[])
    : [];
  const features = idea
    ? (glanceDeepRows(idea.features, "title") as unknown as IdeaFeatureEntry[])
    : [];
  const competitors = idea
    ? (glanceDeepRows(idea.competitors, "name") as unknown as IdeaCompetitorEntry[])
    : [];
  // Wave 67 — the comprehensive profile families render here too.
  const strengths = idea
    ? (glanceDeepRows(idea.strengths, "point") as unknown as IdeaStrengthEntry[])
    : [];
  const weaknesses = idea
    ? (glanceDeepRows(idea.weaknesses, "point") as unknown as IdeaWeaknessEntry[])
    : [];
  const productionSteps = idea
    ? (glanceDeepRows(idea.productionSteps, "stage") as unknown as IdeaProductionStepEntry[])
    : [];
  const advertisingChannels = idea
    ? (glanceDeepRows(idea.advertisingChannels, "channel") as unknown as IdeaAdvertisingChannelEntry[])
    : [];
  const acquisitionChannels = idea
    ? (glanceDeepRows(idea.acquisitionChannels, "channel") as unknown as IdeaAcquisitionChannelEntry[])
    : [];
  const tags = idea ? glanceTags(idea.tags) : [];
  const links = idea ? glanceLinks(idea.researchLinks) : [];

  if (!idea) return null;

  const deepTotal =
    revenuePaths.length +
    features.length +
    competitors.length +
    strengths.length +
    weaknesses.length +
    productionSteps.length +
    advertisingChannels.length +
    acquisitionChannels.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-lg leading-7">{idea.title}</DialogTitle>
          <DialogDescription className="sr-only">
            نمایش کامل ایده در یک نگاه — همهٔ فیلدهای ثبت‌شده بدون ویرایش.
          </DialogDescription>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <StatusBadge status={idea.status} />
            {idea.score ? (
              <Badge variant="secondary">
                امتیاز: {formatFa(Math.round(idea.score.finalScore * 10) / 10)}
              </Badge>
            ) : (
              <Badge variant="outline" className="border-dashed text-muted-foreground">
                امتیاز داده نشده
              </Badge>
            )}
            {idea.intelligence && idea.intelligence.bucket ? (
              <Badge variant="outline">{BUCKET_LABELS[idea.intelligence.bucket] ?? idea.intelligence.bucket}</Badge>
            ) : null}
            {idea.category ? <Badge variant="outline">{idea.category}</Badge> : null}
            {idea.intelligence && idea.intelligence.unknownCriteria.length > 0 ? (
              <Badge variant="outline" className="border-dashed text-muted-foreground">
                {formatFa(idea.intelligence.unknownCriteria.length)} معیار نامشخص در امتیاز
              </Badge>
            ) : null}
            <Badge variant="outline" className="text-muted-foreground">
              {idea.intakeSource === "AI_INTAKE" ? "ثبت هوشمند" : "ثبت دستی"}
            </Badge>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <CalendarDays className="size-3.5" aria-hidden="true" />
              ثبت: {formatDateTimeFa(idea.createdAt, tz)}
            </span>
            <span className="flex items-center gap-1">
              <CalendarDays className="size-3.5" aria-hidden="true" />
              آخرین ویرایش: {formatDateTimeFa(idea.updatedAt, tz)}
            </span>
          </div>
        </DialogHeader>

        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="مسئلهٔ حل‌شده" value={idea.problem} />
            <Field label="مشتری هدف" value={idea.targetCustomer} />
            <Field label="مدل درآمد کلی" value={idea.revenueModel} />
            <Field label="یادداشت سرمایه" value={idea.capitalNotes} />
            <Field label="یادداشت دشواری اجرا" value={idea.difficultyNotes} />
            <Field label="ریسک‌ها" value={idea.riskNotes} />
          </div>
          {idea.description.trim() !== "" ? (
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">توضیح</p>
              <p className="whitespace-pre-wrap text-sm leading-6">{idea.description}</p>
            </div>
          ) : null}

          <Separator />

          {/* Wave 57 deep profile — stored rows shown verbatim, never ranked. */}
          <Section title="راه‌های درآمدی" count={revenuePaths.length}>
            {revenuePaths.length === 0 ? (
              <EmptyHint text="هیچ راه درآمدی ثبت نشده — در فرم ویرایش، هر راه یک ردیف است: مدل، قیمت‌گذاری و شرط واقعی‌شدن." />
            ) : (
              <ul className="space-y-2">
                {revenuePaths.map((row, i) => (
                  <li key={i} className="rounded-lg border p-2.5">
                    <p className="text-sm font-medium">{row.model}</p>
                    {row.pricing ? (
                      <p className="mt-0.5 text-xs text-muted-foreground">قیمت‌گذاری: {row.pricing}</p>
                    ) : null}
                    {row.notes ? <p className="mt-1 text-xs leading-5 text-muted-foreground">{row.notes}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="امکانات ایده" count={features.length}>
            {features.length === 0 ? (
              <EmptyHint text="هیچ امکانی ثبت نشده — در فرم ویرایش، هر امکان یک ردیف است: عنوان کوتاه و توضیح یک‌جمله‌ای." />
            ) : (
              <ul className="space-y-2">
                {features.map((row, i) => (
                  <li key={i} className="rounded-lg border p-2.5">
                    <p className="text-sm font-medium">{row.title}</p>
                    {row.detail ? <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{row.detail}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="تحلیل رقبا" count={competitors.length}>
            {competitors.length === 0 ? (
              <EmptyHint text="هیچ رقیبی ثبت نشده — در فرم ویرایش، هر رقیب یک ردیف است: امکانات، مزایا و معایب؛ با لینک منبع «تحقیق‌شده» می‌شود." />
            ) : (
              <ul className="space-y-2">
                {competitors.map((row, i) => (
                  <li key={i} className="space-y-1.5 rounded-lg border p-2.5">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {row.name}
                      {row.url.trim() !== "" ? (
                        <>
                          <Badge variant="secondary" className="text-[10px]">
                            تحقیق‌شده
                          </Badge>
                          <a
                            href={row.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-xs text-primary underline underline-offset-4"
                          >
                            منبع
                            <ExternalLink className="size-3" aria-hidden="true" />
                          </a>
                        </>
                      ) : (
                        <Badge variant="outline" className="border-dashed text-[10px] text-muted-foreground">
                          منبع نامشخص
                        </Badge>
                      )}
                    </p>
                    {row.capabilities ? (
                      <p className="text-xs leading-5 text-muted-foreground">امکانات: {row.capabilities}</p>
                    ) : null}
                    {row.pros ? <p className="text-xs leading-5 text-muted-foreground">مزایا: {row.pros}</p> : null}
                    {row.cons ? <p className="text-xs leading-5 text-muted-foreground">معایب: {row.cons}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {/* Wave 67 — the comprehensive profile: strengths, weaknesses with
              fix paths, production structure, advertising and acquisition. */}
          <Section title="مزیت‌های ایده" count={strengths.length}>
            {strengths.length === 0 ? (
              <EmptyHint text="هیچ مزیتی ثبت نشده — در فرم ویرایش، هر مزیت یک ردیف است: نقطهٔ قوت + چرایی اثرگذارش." />
            ) : (
              <ul className="space-y-2">
                {strengths.map((row, i) => (
                  <li key={i} className="rounded-lg border p-2.5">
                    <p className="text-sm font-medium">{row.point}</p>
                    {row.why ? <p className="mt-0.5 text-xs leading-5 text-muted-foreground">چرایی: {row.why}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="معایب و راه تقویت" count={weaknesses.length}>
            {weaknesses.length === 0 ? (
              <EmptyHint text="هیچ عیبی ثبت نشده — در فرم ویرایش، هر عیب یک ردیف است: عیب صادقانه + راهِ رفع یا تقویت آن." />
            ) : (
              <ul className="space-y-2">
                {weaknesses.map((row, i) => (
                  <li key={i} className="rounded-lg border p-2.5">
                    <p className="text-sm font-medium">{row.point}</p>
                    {row.fix ? (
                      <p className="mt-0.5 text-xs leading-5 text-muted-foreground">راه رفع: {row.fix}</p>
                    ) : (
                      <p className="mt-0.5 text-xs italic text-muted-foreground/70">راه رفع ثبت نشده</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="ساختار احتمالی وارد تولید" count={productionSteps.length}>
            {productionSteps.length === 0 ? (
              <EmptyHint text="ساختار تولید ثبت نشده — در فرم ویرایش، هر مرحله یک ردیف است: مرحله (نمونه‌سازی، تأمین، بسته‌بندی…) + توضیح کوتاه." />
            ) : (
              <ul className="space-y-2">
                {productionSteps.map((row, i) => (
                  <li key={i} className="rounded-lg border p-2.5">
                    <p className="text-sm font-medium">
                      {formatFa(i + 1)}. {row.stage}
                    </p>
                    {row.detail ? <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{row.detail}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="راه‌های تبلیغات احتمالی" count={advertisingChannels.length}>
            {advertisingChannels.length === 0 ? (
              <EmptyHint text="راه تبلیغی ثبت نشده — در فرم ویرایش، هر کانال یک ردیف است: کانال + تاکتیک مشخص + شرط جواب دادن." />
            ) : (
              <ul className="space-y-2">
                {advertisingChannels.map((row, i) => (
                  <li key={i} className="rounded-lg border p-2.5">
                    <p className="text-sm font-medium">{row.channel}</p>
                    {row.tactic ? <p className="mt-0.5 text-xs leading-5 text-muted-foreground">تاکتیک: {row.tactic}</p> : null}
                    {row.notes ? <p className="mt-1 text-xs leading-5 text-muted-foreground">{row.notes}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="راه‌های مشتری‌گیری احتمالی" count={acquisitionChannels.length}>
            {acquisitionChannels.length === 0 ? (
              <EmptyHint text="راه مشتری‌گیری ثبت نشده — در فرم ویرایش، هر راه یک ردیف است: کانال + روش دقیق گرفتن مشتری اول." />
            ) : (
              <ul className="space-y-2">
                {acquisitionChannels.map((row, i) => (
                  <li key={i} className="rounded-lg border p-2.5">
                    <p className="text-sm font-medium">{row.channel}</p>
                    {row.approach ? <p className="mt-0.5 text-xs leading-5 text-muted-foreground">روش: {row.approach}</p> : null}
                    {row.notes ? <p className="mt-1 text-xs leading-5 text-muted-foreground">{row.notes}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {tags.length > 0 || links.length > 0 ? (
            <Section title="برچسب‌ها و پیوندها">
              {tags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <Badge key={t} variant="outline" className="text-muted-foreground">
                      {t}
                    </Badge>
                  ))}
                </div>
              ) : null}
              {links.length > 0 ? (
                <ul className="space-y-1">
                  {links.map((l, i) => (
                    <li key={i}>
                      <a
                        href={l.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-full items-center gap-1 truncate text-xs text-primary underline underline-offset-4"
                      >
                        <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                        {l.title.trim() !== "" ? l.title : l.url}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Section>
          ) : null}

          <p className="text-xs leading-5 text-muted-foreground">
            {deepTotal > 0
              ? `پروفایل عمیق: ${formatFa(revenuePaths.length)} راه درآمد، ${formatFa(features.length)} امکان، ${formatFa(competitors.length)} رقیب، ${formatFa(strengths.length)} مزیت، ${formatFa(weaknesses.length)} عیب، ${formatFa(productionSteps.length)} مرحلهٔ تولید، ${formatFa(advertisingChannels.length)} تبلیغ و ${formatFa(acquisitionChannels.length)} مشتری‌گیری ثبت شده است.`
              : "پروفایل عمیق هنوز خالی است — راه‌های درآمدی، امکانات، تحلیل رقبا، مزایا و معایب، ساختار تولید، تبلیغات و مشتری‌گیری در فرم ویرایش اضافه می‌شوند و امتیازدهی را واقعی‌تر می‌کنند."}
          </p>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            بستن
          </Button>
          <Button onClick={() => onEdit(idea)}>
            <Pencil className="size-4" aria-hidden="true" />
            ویرایش ایده
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
