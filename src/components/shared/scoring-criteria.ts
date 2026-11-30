/**
 * Client-side copy of the scoring engine v2 definitions (labels, weights,
 * hints), tier thresholds and bucket labels — mirrors
 * src/modules/scoring/engine.ts exactly.
 */
import type { CriterionKey, IdeaBucket } from "./api-types";

export interface CriterionDef {
  key: CriterionKey;
  weight: number;
  label: string;
  hint: string;
}

export const CRITERIA: readonly CriterionDef[] = [
  { key: "revenue", weight: 20, label: "پتانسیل درآمد", hint: "احتمال و اندازه‌ی درآمد واقعی این ایده چقدر است؟" },
  { key: "problemIntensity", weight: 15, label: "شدت مسئله", hint: "دردی که حل می‌کند چقدر مزاحم و پرهزینه است؟ (درد شدیدتر = امتیاز بالاتر)" },
  { key: "technicalFeasibility", weight: 15, label: "امکان اجرای فنی", hint: "با مهارت‌ها و ابزارهای موجود، اجرای فنی چقدر واقع‌بینانه است؟" },
  { key: "lowCapital", weight: 15, label: "نیاز به سرمایه کم", hint: "برای رسیدن به اولین نتیجه چقدر سرمایه لازم است؟ (کمتر = امتیاز بالاتر)" },
  { key: "automation", weight: 10, label: "قابلیت خودکارسازی", hint: "چه سهمی از کار قابل خودکارسازی است؟" },
  { key: "customerReach", weight: 10, label: "سهولت دسترسی به مشتری", hint: "رسیدن به اولین مشتری چقدر آسان است؟ (آسان‌تر = امتیاز بالاتر)" },
  { key: "testSpeed", weight: 10, label: "سرعت آزمون", hint: "چقدر سریع می‌شود ایده را در دنیای واقعی آزمود؟ (سریع‌تر = امتیاز بالاتر)" },
  { key: "competitiveEdge", weight: 5, label: "مزیت رقابتی", hint: "چرا کاربر به‌جای گزینه‌های موجود این را انتخاب کند؟" },
] as const;

/** Labels of the three INDEPENDENT scores — never merged into one number. */
export const INDEPENDENT_LABELS = {
  attractiveness: "جاذبه‌ی ایده",
  profileFit: "تناسب با شرایط شما",
  evidence: "اعتبار شواهد",
} as const;

export const BUCKET_LABELS: Record<IdeaBucket, string> = {
  EXECUTE_FIRST: "اولویت اجرا",
  NEEDS_RESEARCH: "نیازمند تحقیق بیشتر",
  MERGE_CANDIDATE: "کاندید ادغام",
  FUTURE_FIT: "مناسب آینده",
  HIGH_RISK: "پرریسک",
  ARCHIVED: "آرشیو",
};

export function scoreTier(finalScore: number): { label: string; tone: "good" | "ok" | "weak" } {
  if (finalScore >= 70) return { label: "امتیاز بالا — کاندید تبدیل به پروژه", tone: "good" };
  if (finalScore >= 50) return { label: "امتیاز متوسط — نیاز به تحقیق بیشتر", tone: "ok" };
  return { label: "امتیاز پایین — در صف انتظار بماند", tone: "weak" };
}
