/**
 * Client-side copy of the scoring engine definitions (labels, weights, hints)
 * and tier thresholds — mirrors src/modules/scoring/engine.ts exactly.
 */
import type { CriterionKey } from "./api-types";

export interface CriterionDef {
  key: CriterionKey;
  weight: number;
  label: string;
  hint: string;
}

export const CRITERIA: readonly CriterionDef[] = [
  { key: "revenue", weight: 25, label: "قابلیت درآمدزایی", hint: "احتمال و اندازه‌ی درآمد واقعی این ایده چقدر است؟" },
  { key: "feasibility", weight: 20, label: "امکان اجرای فنی", hint: "با مهارت‌ها و ابزارهای موجود، اجرای فنی چقدر واقع‌بینانه است؟" },
  { key: "capital", weight: 15, label: "نیاز به سرمایه کم", hint: "برای رسیدن به اولین نتیجه چقدر سرمایه لازم است؟ (کمتر = امتیاز بالاتر)" },
  { key: "automation", weight: 15, label: "قابلیت خودکارسازی", hint: "چه سهمی از کار قابل خودکارسازی است؟" },
  { key: "customerReach", weight: 10, label: "سهولت جذب مشتری", hint: "رسیدن به اولین مشتری چقدر آسان است؟ (آسان‌تر = امتیاز بالاتر)" },
  { key: "speed", weight: 15, label: "سرعت رسیدن به نتیجه", hint: "داشتن اولین نتیجه‌ی قابل سنجش چقدر طول می‌کشد؟ (سریع‌تر = امتیاز بالاتر)" },
] as const;

export function scoreTier(finalScore: number): { label: string; tone: "good" | "ok" | "weak" } {
  if (finalScore >= 70) return { label: "امتیاز بالا — کاندید تبدیل به پروژه", tone: "good" };
  if (finalScore >= 50) return { label: "امتیاز متوسط — نیاز به تحقیق بیشتر", tone: "ok" };
  return { label: "امتیاز پایین — در صف انتظار بماند", tone: "weak" };
}
