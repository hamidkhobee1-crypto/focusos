"use client";

/**
 * Post-launch section card (wave #65 — «بعد از ساخت»).
 *
 * The execution system does not end when the build ends: income & sales,
 * marketing & advertising, critique & the defense-meeting structure, the
 * continue/stop question, defect-fixing & efficiency work and the honest
 * competitive strategy all become small, recorded, answerable items on ONE
 * project. This shared renderer keeps the seven sections pixel-identical;
 * the page owns the state and the add dialog.
 *
 * Three laws stay visible in the markup:
 *  - تک‌پروژه‌ای: every row hangs off the one project (server-enforced).
 *  - بر داده تصمیم بگیرید: real numbers live in the page's defense card —
 *    this renderer shows items and method resources only, never a metric.
 *  - هیچ‌چیز بی‌جواب نمی‌ماند: weaknesses / threats / stop-questions /
 *    critical questions without a fix path get the loud «بی‌پاسخ» badge.
 */

import * as React from "react";
import {
  Banknote,
  Megaphone,
  MessagesSquare,
  Plus,
  Route,
  Scale,
  Swords,
  Trash2,
  Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/shared/empty-state";
import { ActionResourcesBlock } from "@/components/shared/action-resources-block";
import { formatDateTimeFa } from "@/components/shared/format";
import type { LaunchItem, LaunchItemKind } from "@/components/shared/api-types";

export interface LaunchFormState {
  title: string;
  detail: string;
  action: string;
  stance: string;
  sourceUrl: string;
}

export const EMPTY_LAUNCH_FORM: LaunchFormState = {
  title: "",
  detail: "",
  action: "",
  stance: "",
  sourceUrl: "",
};

export const CRITIQUE_STANCES = [
  { value: "STRENGTH", label: "نقطهٔ قوت" },
  { value: "WEAKNESS", label: "نقطهٔ ضعف" },
  { value: "OPPORTUNITY", label: "فرصت" },
  { value: "THREAT", label: "تهدید" },
] as const;

export const DEFENSE_STANCES = [
  { value: "WHY_CONTINUE", label: "چرا ادامه‌اش می‌دهیم" },
  { value: "WHY_STOP", label: "چرا نباید ادامه دهیم" },
  { value: "QUESTION", label: "پرسش بحرانی" },
] as const;

export function launchStanceLabel(stance: string): string {
  return (
    CRITIQUE_STANCES.find((s) => s.value === stance)?.label ??
    DEFENSE_STANCES.find((s) => s.value === stance)?.label ??
    stance
  );
}

// The nothing-unanswered law, as a UI flag: weaknesses, threats,
// stop-questions and critical questions must carry a fix path / answer.
const UNANSWERED_STANCES = ["WEAKNESS", "THREAT", "WHY_STOP", "QUESTION"];
export function launchIsUnanswered(item: LaunchItem): boolean {
  return (
    item.status === "OPEN" &&
    UNANSWERED_STANCES.includes(item.stance) &&
    !item.action.trim()
  );
}

export const LAUNCH_KIND_META: Record<
  LaunchItemKind,
  { label: string; hint: string; addLabel: string; emptyTitle: string; emptyHint: string; icon: LucideIcon }
> = {
  SALES: {
    label: "درآمد و فروش",
    hint: "اقدام‌های فروش را ثبت کن؛ اعداد واقعی پول فقط از ماژول «مالی» می‌آیند — اینجا رقم جعلی جایی ندارد.",
    addLabel: "اقدام فروش جدید",
    emptyTitle: "اقدام فروشی ثبت نشده",
    emptyHint: "اولین اقدام فروش (درگاه، پیش‌فاکتور، پیگیری مشتری) را ثبت کن.",
    icon: Banknote,
  },
  MARKETING: {
    label: "معرفی و تبلیغات",
    hint: "محصول ساخته شده؛ حالا باید دیده شود. قالب‌های آماده یا اقدام دلخواهت را ثبت کن.",
    addLabel: "اقدام معرفی جدید",
    emptyTitle: "اقدام معرفی ثبت نشده",
    emptyHint: "از قالب‌های آمادهٔ زیر شروع کن یا اقدام خودت را بنویس.",
    icon: Megaphone,
  },
  ROADMAP: {
    label: "ادامهٔ کارها",
    hint: "قدم‌های بعدی محصول پس از انتشار — نسخهٔ بعد، بهبود، گسترش.",
    addLabel: "قدم بعدی جدید",
    emptyTitle: "قدم بعدی ثبت نشده",
    emptyHint: "مسیر ادامهٔ کار را به قدم‌های کوچک قابل‌اجرا بشکن.",
    icon: Route,
  },
  CRITIQUE: {
    label: "نقد و بازخورد",
    hint: "قوت، ضعف، فرصت و تهدید را صادقانه بنویس؛ هر نقطهٔ ضعف باید راه رفع عیب داشته باشد.",
    addLabel: "مورد نقد جدید",
    emptyTitle: "نقدی ثبت نشده",
    emptyHint: "نقد صادقانه پیش از جلسهٔ دفاع بهتر از سؤال غافلگیرکننده در جلسه است.",
    icon: Scale,
  },
  DEFENSE: {
    label: "چرا ادامه؟ چرا توقف؟",
    hint: "ساختار جلسهٔ دفاع: دلایل ادامه، دلایل توقف و پرسش‌های بحرانی — همه با پاسخ ثبت می‌شوند.",
    addLabel: "مورد دفاع جدید",
    emptyTitle: "مورد دفاعی ثبت نشده",
    emptyHint: "حداقل یک «چرا ادامه» و یک «چرا توقف» صادقانه بنویس.",
    icon: MessagesSquare,
  },
  IMPROVEMENT: {
    label: "رفع عیب و افزایش کارایی",
    hint: "هر عیب یا کُندی را با راه اصلاح مشخص ثبت کن؛ بهبود بدون اقدام فقط آرزوست.",
    addLabel: "مورد بهبود جدید",
    emptyTitle: "مورد بهبودی ثبت نشده",
    emptyHint: "از بازخورد کاربران و گزارش‌های واقعی محصول شروع کن.",
    icon: Wrench,
  },
  COMPETITOR: {
    label: "استراتژی رقبا",
    hint: "رقبا را با ارزش واقعی جلو بزن: تمایز روشن، خدمات بهتر و تمرکز بر مسئله‌ای که آن‌ها حل نمی‌کنند — نه تخریب و نه ادعای بی‌منبع.",
    addLabel: "حرکت رقابتی جدید",
    emptyTitle: "حرکت رقابتی ثبت نشده",
    emptyHint: "از رقبای پروفایل عمیق ایدهٔ متصل شروع کن و برای هرکدام یک تمایز واقعی بنویس.",
    icon: Swords,
  },
};

// Generic method templates (advice, not data): each opens the add dialog
// prefilled so the owner stays one click away from recording the action.
export const MARKETING_PRESETS: Array<{ title: string; detail: string; action: string }> = [
  {
    title: "کمپین معرفی در شبکه‌های اجتماعی",
    detail: "معرفی محصول با پیام روشن: چه مشکلی را حل می‌کند و برای چه کسی.",
    action: "پیام معرفی + لینک + یک تصویر آماده کن؛ در دو یا سه کانال واقعی منتشر کن و واکنش‌ها را در بخش نقد ثبت کن.",
  },
  {
    title: "محتوای آموزشی برای مسئلهٔ اصلی",
    detail: "محتوایی که مسئلهٔ مشتری را صادقانه توضیح می‌دهد و راه‌حل را نشان می‌دهد.",
    action: "یک متن یا ویدیوی کوتاه بنویس و منتشر کن؛ نتیجه را با شواهد ثبت کن.",
  },
  {
    title: "معرفی در انجمن‌ها و گروه‌های تخصصی",
    detail: "جایی که مشتری واقعی سؤالش را می‌پرسد، حضور پیدا کن.",
    action: "دو انجمن یا گروه واقعی پیدا کن؛ اول کمک کن، بعد معرفی کن؛ بازخورد را در نقد ثبت کن.",
  },
  {
    title: "جمع‌آوری بازخورد اولین کاربران",
    detail: "اولین کاربران بهترین منبع نقد صادقانه‌اند.",
    action: "پنج کاربر اول را با سه پرسش مشخص مصاحبه کن؛ نتیجه را در بخش نقد ثبت کن.",
  },
];

export interface LaunchSectionProps {
  kind: LaunchItemKind;
  items: LaunchItem[];
  tz: string;
  onAdd: () => void;
  onToggle: (itemId: string, done: boolean) => void;
  onDelete: (itemId: string, title: string) => void;
  extra?: React.ReactNode;
}

export function LaunchSectionCard({ kind, items, tz, onAdd, onToggle, onDelete, extra }: LaunchSectionProps) {
  const meta = LAUNCH_KIND_META[kind];
  const Icon = meta.icon;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Icon className="size-4" aria-hidden="true" />
          {meta.label}
        </CardTitle>
        <CardDescription>{meta.hint}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {extra}
        <div className="flex flex-wrap gap-2">
          <Button onClick={onAdd} className="h-11 shrink-0">
            <Plus className="size-4" aria-hidden="true" />
            {meta.addLabel}
          </Button>
        </div>
        {items.length === 0 ? (
          <EmptyState icon={Icon} title={meta.emptyTitle} hint={meta.emptyHint} />
        ) : (
          <ul className="space-y-2">
            {items.map((item) => {
              const unanswered = launchIsUnanswered(item);
              const actionLabel =
                kind === "CRITIQUE" && (item.stance === "WEAKNESS" || item.stance === "THREAT")
                  ? "راه رفع عیب:"
                  : kind === "DEFENSE" && (item.stance === "WHY_STOP" || item.stance === "QUESTION")
                    ? "پاسخ:"
                    : "قدم بعدی:";
              return (
                <li key={item.id}>
                  <Card className="py-0">
                    <CardContent className="flex items-start gap-3 p-4">
                      <Checkbox
                        id={`launch-${item.id}`}
                        className="mt-1"
                        checked={item.status === "DONE"}
                        onCheckedChange={(v) => onToggle(item.id, v === true)}
                        aria-label={`علامت‌گذاری ${item.title}`}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {item.stance ? <Badge variant="secondary">{launchStanceLabel(item.stance)}</Badge> : null}
                          <label
                            htmlFor={`launch-${item.id}`}
                            className={`text-sm font-medium ${item.status === "DONE" ? "text-muted-foreground line-through" : ""}`}
                          >
                            {item.title}
                          </label>
                          {unanswered ? <Badge variant="destructive">بی‌پاسخ</Badge> : null}
                        </div>
                        {item.detail ? <p className="text-xs text-muted-foreground">{item.detail}</p> : null}
                        {item.action ? (
                          <p className="text-xs">
                            <span className="font-medium">{actionLabel}</span> {item.action}
                          </p>
                        ) : null}
                        {item.sourceUrl ? (
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            dir="ltr"
                            className="block truncate text-xs text-primary underline-offset-4 hover:underline"
                          >
                            {item.sourceUrl}
                          </a>
                        ) : null}
                        <p className="text-xs text-muted-foreground">{formatDateTimeFa(item.createdAt, tz)}</p>
                        <ActionResourcesBlock title={item.title} compact />
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive"
                        onClick={() => onDelete(item.id, item.title)}
                        aria-label={`حذف ${item.title}`}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </CardContent>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
