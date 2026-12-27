"use client";

import * as React from "react";
import Link from "next/link";
import {
  BadgeCheck,
  CircleHelp,
  Clock,
  Cpu,
  Globe,
  GraduationCap,
  Puzzle,
  RefreshCw,
  Target,
  Wallet,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { AiInsightButton } from "@/components/shared/ai-insight-button";
import { VoiceGuide } from "@/components/shared/voice-guide";
import { useSettings } from "@/components/shared/settings-context";
import { AvatarCard } from "@/components/shared/avatar-card";
import { currencyLabel, formatDateTimeFa, formatFa } from "@/components/shared/format";

/**
 * صفحهٔ پروفایل عملیاتی — a read-only, honest view of the Personal Operating
 * Profile. Data comes from the app-wide settings context (/api/auth/me), the
 * same single source /settings edits. Empty/0/UNKNOWN is always rendered as
 * «نامشخص» — nothing is fabricated, matching the DB defaults and the scoring
 * engine's treatment of unknown criteria.
 */

const UNKNOWN_LABEL = "نامشخص";

const EXPERIENCE_LABELS: Record<string, string> = {
  BEGINNER: "مقدماتی",
  INTERMEDIATE: "متوسط",
  EXPERIENCED: "باتجربه",
  EXPERT: "حرفه‌ای",
  UNKNOWN: UNKNOWN_LABEL,
};

const AUTOMATION_LABELS: Record<string, string> = {
  LOW: "کم",
  MEDIUM: "متوسط",
  HIGH: "زیاد",
  UNKNOWN: UNKNOWN_LABEL,
};

/** وزن‌های واقعیِ «تناسب با شرایط شما» در موتور امتیازدهی (PROFILE_FIT_MIX). */
const PROFILE_FIT_MIX_FA = [
  { label: "توان فنی", weight: "۳۰٪" },
  { label: "سرمایهٔ کم", weight: "۲۵٪" },
  { label: "سرعت آزمایش", weight: "۲۵٪" },
  { label: "خودکارسازی", weight: "۲۰٪" },
];

function parseSkills(raw: string | undefined): string[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(parsed)
      ? parsed.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export default function ProfilePage() {
  const { settings, loading, refresh } = useSettings();
  const [refreshing, setRefreshing] = React.useState(false);

  const doRefresh = async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  };

  const skills = parseSkills(settings?.skills);
  const weeklyFreeHours = settings?.weeklyFreeHours ?? 0;
  const budgetCap = settings?.budgetCap ?? 0;
  const devices = (settings?.devices ?? "").trim();
  const experience = settings?.experienceLevel ?? "UNKNOWN";
  const projectPreferences = (settings?.projectPreferences ?? "").trim();
  const automation = settings?.automationLevel ?? "UNKNOWN";
  const constraints = (settings?.constraints ?? "").trim();
  const shortTermGoals = (settings?.shortTermGoals ?? "").trim();
  const longTermGoals = (settings?.longTermGoals ?? "").trim();
  // P1-W2 (0.31.0) — the Revenue Profile completion fields.
  const languages = (settings?.languages ?? "").trim();
  const marketRegion = (settings?.marketRegion ?? "").trim();
  const paymentConstraints = (settings?.paymentConstraints ?? "").trim();
  const availableResources = (settings?.availableResources ?? "").trim();

  const providedCount = [
    skills.length > 0,
    weeklyFreeHours > 0,
    budgetCap > 0,
    devices.length > 0,
    experience !== "UNKNOWN",
    projectPreferences.length > 0,
    automation !== "UNKNOWN",
    constraints.length > 0,
    shortTermGoals.length > 0,
    longTermGoals.length > 0,
    languages.length > 0,
    marketRegion.length > 0,
    paymentConstraints.length > 0,
    availableResources.length > 0,
  ].filter(Boolean).length;
  const completed = providedCount === 14;

  if (loading) {
    return (
      <div className="space-y-4">
        <PageHeader title="پروفایل عملیاتی" voiceClip="profile" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-40 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="space-y-4">
        <PageHeader title="پروفایل عملیاتی" voiceClip="profile" />
        <EmptyState
          icon={CircleHelp}
          title="دریافت پروفایل ناموفق بود"
          hint="اتصال را بررسی کنید و دوباره تلاش کنید."
          action={
            <Button onClick={() => void doRefresh()} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              تلاش دوباره
            </Button>
          }
        />
      </div>
    );
  }

  const fields: Array<{
    icon: React.ElementType;
    label: string;
    value: React.ReactNode;
    known: boolean;
  }> = [
    {
      icon: Puzzle,
      label: "مهارت‌ها",
      known: skills.length > 0,
      value:
        skills.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {skills.map((s) => (
              <Badge key={s} variant="secondary" className="font-normal">
                {s}
              </Badge>
            ))}
          </div>
        ) : null,
    },
    {
      icon: Clock,
      label: "ساعات آزاد هفتگی",
      known: weeklyFreeHours > 0,
      value: weeklyFreeHours > 0 ? `${formatFa(weeklyFreeHours)} ساعت در هفته` : null,
    },
    {
      icon: Wallet,
      label: "سقف سرمایه",
      known: budgetCap > 0,
      value:
        budgetCap > 0
          ? `${formatFa(budgetCap)} ${currencyLabel(settings.currency)}`
          : null,
    },
    {
      icon: Cpu,
      label: "دستگاه‌ها و ابزارها",
      known: devices.length > 0,
      value: devices.length > 0 ? devices : null,
    },
    {
      icon: GraduationCap,
      label: "سطح تجربه",
      known: experience !== "UNKNOWN",
      value: EXPERIENCE_LABELS[experience] ?? UNKNOWN_LABEL,
    },
    {
      icon: Target,
      label: "ترجیح پروژه",
      known: projectPreferences.length > 0,
      value: projectPreferences.length > 0 ? projectPreferences : null,
    },
    {
      icon: Wrench,
      label: "سطح خودکارسازی",
      known: automation !== "UNKNOWN",
      value: AUTOMATION_LABELS[automation] ?? UNKNOWN_LABEL,
    },
    {
      icon: CircleHelp,
      label: "محدودیت‌ها",
      known: constraints.length > 0,
      value: constraints.length > 0 ? constraints : null,
    },
    {
      icon: Target,
      label: "اهداف کوتاه‌مدت",
      known: shortTermGoals.length > 0,
      value: shortTermGoals.length > 0 ? shortTermGoals : null,
    },
    {
      icon: Target,
      label: "اهداف بلندمدت",
      known: longTermGoals.length > 0,
      value: longTermGoals.length > 0 ? longTermGoals : null,
    },
    // P1-W2 (0.31.0) — the Revenue Profile completion fields: the four facts
    // that materially change a revenue recommendation.
    {
      icon: Globe,
      label: "زبان‌ها",
      known: languages.length > 0,
      value: languages.length > 0 ? languages : null,
    },
    {
      icon: Globe,
      label: "بازهٔ بازار",
      known: marketRegion.length > 0,
      value: marketRegion.length > 0 ? marketRegion : null,
    },
    {
      icon: Wallet,
      label: "محدودیت‌های دریافت پول",
      known: paymentConstraints.length > 0,
      value: paymentConstraints.length > 0 ? paymentConstraints : null,
    },
    {
      icon: Wrench,
      label: "منابع در دسترس",
      known: availableResources.length > 0,
      value: availableResources.length > 0 ? availableResources : null,
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="پروفایل عملیاتی"
        voiceClip="profile"
        description="این پروفایل مبنای تحلیل «تناسب با شرایط شما» است — خالی یعنی نامشخص؛ هرگز جعلی پر نمی‌شود."
        actions={
          <>
            <AiInsightButton section="profile" />
            <Button
              variant="outline"
              onClick={() => void doRefresh()}
              disabled={refreshing}
              className="h-11"
            >
              <RefreshCw
                className={"size-4" + (refreshing ? " animate-spin" : "")}
                aria-hidden="true"
              />
              بازخوانی
            </Button>
            <Button asChild className="h-11">
              <Link href="/settings">ویرایش در تنظیمات</Link>
            </Button>
          </>
        }
      />

      {/* Decision #39 — profile picture: upload/preview/remove, shown everywhere identity appears */}
      <AvatarCard />

      {/* وضعیت تکمیل — فقط شمارش واقعی فیلدهای پرشده */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <BadgeCheck className="size-5 text-primary" aria-hidden="true" />
            وضعیت تکمیل پروفایل
          </CardTitle>
          <CardDescription>
            {completed
              ? "همهٔ ۱۴ فیلد مشخص شده‌اند — هوشمندی ایده‌ها کامل روی شرایط شما حساب می‌کند."
              : "هرچه بیشتر پر کنید، تحلیل «تناسب با شرایط شما» دقیق‌تر می‌شود. فیلد خالی = نامشخص و در امتیاز لحاظ نمی‌شود."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">فیلدهای مشخص‌شده</span>
            <span className="font-medium">
              {formatFa(providedCount)} از {formatFa(14)}
            </span>
          </div>
          <Progress
            value={(providedCount / 14) * 100}
            aria-label={`تکمیل پروفایل: ${providedCount} از ۱۴`}
          />
          <p className="text-xs text-muted-foreground">
            {settings.profileCompletedAt
              ? `آخرین ذخیرهٔ صریح پروفایل: ${formatDateTimeFa(settings.profileCompletedAt, settings.timezone)}`
              : "پروفایل هنوز با دکمهٔ «ذخیرهٔ پروفایل» در تنظیمات به‌صورت کامل ثبت نشده است."}
          </p>
        </CardContent>
      </Card>

      {/* فیلدهای پروفایل — مقدار واقعی یا «نامشخص» */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {fields.map((f) => {
          const Icon = f.icon;
          return (
            <Card key={f.label}>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <Icon className="size-4" aria-hidden="true" />
                  {f.label}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {f.known && f.value ? (
                  <div className="text-sm leading-6">{f.value}</div>
                ) : (
                  <Badge variant="outline" className="text-muted-foreground">
                    {UNKNOWN_LABEL}
                  </Badge>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* این پروفایل کجا به کار می‌رود — با وزن‌های واقعی موتور امتیازدهی */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">این پروفایل کجا به کار می‌رود؟</CardTitle>
          <CardDescription>
            امتیاز «تناسب با شرایط شما» (یکی از سه شاخص مستقل ایده‌ها) از ترکیب وزنی این معیارها ساخته می‌شود:
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PROFILE_FIT_MIX_FA.map((m) => (
              <div
                key={m.label}
                className="rounded-lg border bg-muted/40 p-3 text-center"
              >
                <p className="text-sm font-medium">{m.label}</p>
                <p className="text-lg font-bold text-primary">{m.weight}</p>
              </div>
            ))}
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            معیارِ نامشخص در این محاسبه کنار گذاشته می‌شود و وزنش میان بقیه بازتوزیع
            می‌شود — یعنی نبود داده هرگز به‌جای امتیاز ساختگی، صادقانه گزارش می‌شود.
            ضمناً این امتیاز جایگزین شواهد واقعی (آزمایش، سند، لینک تحقیق) نیست؛
            اعتبار شواهد شاخص مستقل دیگری است.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
