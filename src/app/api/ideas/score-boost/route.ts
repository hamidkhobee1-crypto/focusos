// POST /api/ideas/score-boost — «چطور امتیاز ۶۵ را به ۸۲ برسانم» (decision #40).
//
// TWO-layer answer, both honest:
//  1. DETERMINISTIC plan (always available, no AI): the exact per-criterion
//     raise needed to reach the target, computed with the same weights as the
//     scoring engine v2 — verifiable arithmetic, never model-dependent.
//  2. AI ACTIONS (advisory, per step): one concrete this-week action per
//     criterion the plan touches. If the model chain fails, the plan is still
//     returned with `actionsAvailable: false` and a clear note — the math is
//     the deliverable, the AI only annotates it.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { db } from "@/lib/db";
import { runModelJson } from "@/lib/ai/run";
import { hardenSystemPrompt, sanitizeUntrustedText } from "@/lib/ai/guard";
import { stripForeignScript, type LlmMessage } from "@/lib/ai/helpers";
import { buildBoostPlan, computeFinalScore, type BoostStep } from "@/modules/scoring/boost";
import type { CriterionScores } from "@/components/shared/api-types";

const bodySchema = z.object({
  ideaId: z.string().min(1),
  target: z.number().int().min(5).max(100),
});

const boostActionsSchema = z.object({
  actions: z
    .array(z.object({ key: z.string().min(3), action: z.string().min(10).max(300) }))
    .min(1)
    .max(8),
});

function buildBoostMessages(
  ideaTitle: string,
  steps: BoostStep[]
): LlmMessage[] {
  const stepLines = steps
    .map((s) => `- ${s.label} (وزن ${s.weight}٪): از ${Math.round(s.from)} به ${Math.round(s.to)}`)
    .join("\n");
  const system = `تو مشاور ارتقای ایده در FocusOS هستی. برای هر معیاری که باید بالا برود، یک اقدام کوچکِ همین‌هفته‌قابل‌انجام و مشخص می‌نویسی که واقعاً آن معیار را بهتر می‌کند.

قواعد:
- خروجی فقط JSON معتبر، بدون \`\`\` و بدون متن اضافه، دقیقاً این ساختار:
{"actions":[{"key":"کلید همان معیار به انگلیسی","action":"یک اقدام مشخص"}]}
- برای هر معیارِ فهرست‌شده دقیقاً یک اقدام بنویس؛ کلید همان کلید داده‌شده باشد.
- اقدام باید در همین هفته و بدون سرمایهٔ بزرگ اجرا شود و صادقانه باشد؛ هیچ آمار یا منبعی از خودت نساز.
- فقط فارسی بنویس.`;
  return [
    { role: "system", content: hardenSystemPrompt(system) },
    {
      role: "user",
      content: `ایدهٔ کاربر: ${sanitizeUntrustedText(ideaTitle, 200).text}\nمعیارهای باید ارتقا یابند:\n${stepLines}\nاقدام‌ها را در JSON بده.`,
    },
  ];
}

export const POST = withApi(
  { auth: true, rateLimit: { key: "ideas-score-boost", max: 12, windowMs: 5 * 60_000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { ideaId, target } = bodySchema.parse(await req.json());

    const row = await db.ideaScore.findFirst({
      where: { ideaId, userId: user.id },
      select: {
        revenue: true,
        problemIntensity: true,
        technicalFeasibility: true,
        lowCapital: true,
        automation: true,
        customerReach: true,
        testSpeed: true,
        competitiveEdge: true,
        idea: { select: { title: true } },
      },
    });
    if (!row) {
      throw new ApiError(404, "SCORE_NOT_FOUND", "اول امتیاز این ایده را ذخیره کنید تا برنامهٔ ارتقا ساخته شود.");
    }

    const scores = {
      revenue: row.revenue,
      problemIntensity: row.problemIntensity,
      technicalFeasibility: row.technicalFeasibility,
      lowCapital: row.lowCapital,
      automation: row.automation,
      customerReach: row.customerReach,
      testSpeed: row.testSpeed,
      competitiveEdge: row.competitiveEdge,
    };

    const plan = buildBoostPlan(scores, target);
    const projectedScores: typeof scores = { ...scores };
    for (const s of plan.steps) projectedScores[s.key] = s.sliderTo;
    const projected = plan.steps.length > 0 ? computeFinalScore(projectedScores) : plan.current;

    // The deterministic plan is the primary deliverable — ship it even when
    // the model chain is down; the AI annotations are marked advisory.
    let actions: { key: string; action: string }[] = [];
    let actionsSource: string | null = null;
    if (plan.steps.length > 0) {
      const result = await runModelJson(
        buildBoostMessages(row.idea.title, plan.steps),
        boostActionsSchema,
        { endpoint: "ideas/score-boost", userId: user.id, role: "ANALYST" }
      );
      if (!("failure" in result)) {
        const validKeys = new Set(plan.steps.map((s) => s.key));
        actions = result.data.actions
          .filter((a) => validKeys.has(a.key as keyof CriterionScores))
          .map((a) => ({ key: a.key, action: stripForeignScript(a.action) }));
        actionsSource = result.model;
      }
    }

    return jsonOk({
      plan,
      projected,
      actions,
      actionsAvailable: actions.length > 0,
      actionsSource,
      note:
        actions.length > 0
          ? "اقدام‌ها مشورتی‌اند؛ ریاضیِ برنامه قطعی و قابل‌راستی‌آزمایی است."
          : "ریاضیِ برنامه قطعی است؛ اقدام‌های جزئی همین حالا در دسترس نیست — دوباره تلاش کنید.",
    });
  }
);
