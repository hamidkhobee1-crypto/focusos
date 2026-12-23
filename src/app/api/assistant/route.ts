// POST /api/assistant — Persian in-app guide backed by Cloudflare Workers AI.
// Model chain first (ASSISTANT_MODELS), local Persian knowledge base as the
// always-available fallback. The reply source is returned honestly so the UI
// can label who answered.
//
// Decision #40 — project-aware assistant: the route injects the user's REAL
// recent projects (title, role, status, open-task count) into the model
// context, so questions like «برای پروژهٔ X چه وظیفه‌ای پیشنهاد می‌کنی؟» get
// answers grounded in the user's own data. The injected block is clearly
// labeled as real account data and never reaches the KB fallback path.

import {
  ASSISTANT_MAX_CONTENT,
  ASSISTANT_OFFLINE_REPLY,
  assistantRequestSchema,
  fallbackAnswer,
  type AssistantChatMessage,
} from "@/lib/assistant";
import { runModelText } from "@/lib/ai/run";
import { sanitizeUntrustedText } from "@/lib/ai/guard";
import { assertMonthlyAiCap } from "@/lib/ai/quota";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { db } from "@/lib/db";

const OPEN_TASK_STATUSES = ["TODO", "IN_PROGRESS", "REVIEW", "BLOCKED"] as const;

/** Build the one-message real-project context block (honest, bounded). */
async function buildProjectContext(userId: string): Promise<AssistantChatMessage | null> {
  const projects = await db.project.findMany({
    where: { userId, status: { in: ["ACTIVE", "RESEARCH", "BLOCKED", "PLANNED"] } },
    orderBy: [{ role: "desc" }, { updatedAt: "desc" }],
    take: 5,
    select: {
      title: true,
      role: true,
      status: true,
      targetMetric: true,
      _count: {
        select: { tasks: { where: { status: { in: [...OPEN_TASK_STATUSES] } } } },
      },
    },
  });
  if (projects.length === 0) return null;
  const lines = projects.map((p) => {
    const role = p.role === "MAIN" ? "اصلی" : "تحقیقاتی";
    const metric = p.targetMetric ? `، معیار هدف: ${p.targetMetric}` : "";
    return `- «${p.title}» (${role}، وضعیت ${p.status}، وظایف باز: ${p._count.tasks}${metric})`;
  });
  const content =
    "زمینهٔ واقعی حساب کاربر — پروژه‌های اخیرش:\n" +
    lines.join("\n") +
    "\n(این داده واقعی است؛ برای پیشنهاد وظیفه یا تحلیل بر همین‌ها تکیه کن و هیچ چیز از خودت اضافه نکن.)";
  return { role: "user", content: sanitizeUntrustedText(content, ASSISTANT_MAX_CONTENT).text };
}

export const POST = withApi(
  { auth: true, rateLimit: { key: "assistant", max: 12, windowMs: 5 * 60_000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    // Hardening wave — the monthly cap (aiMonthlyRequestCap) is enforced here
    // for the first time; cap 0 = uncapped (per-route limits still apply).
    await assertMonthlyAiCap(user.id);
    const body = assistantRequestSchema.parse(await req.json());

    // Inject the real-project context right before the last user message.
    const messages = [...body.messages];
    const lastUserIdx = messages.map((m) => m.role).lastIndexOf("user");
    if (lastUserIdx >= 0) {
      const ctx = await buildProjectContext(user.id);
      if (ctx) messages.splice(lastUserIdx, 0, ctx);
    }

    const aiResult = await runModelText(messages, {
    endpoint: "assistant",
    userId: user.id,
    role: "EXECUTOR",
  });
    if (aiResult) {
      return jsonOk({ reply: aiResult.reply, source: aiResult.model });
    }

    // Fallback: local Persian knowledge base (or the honest offline reply).
    const lastUser = [...body.messages].reverse().find((m) => m.role === "user");
    const kbReply = lastUser ? fallbackAnswer(lastUser.content) : null;
    return jsonOk({
      reply: kbReply ?? ASSISTANT_OFFLINE_REPLY,
      source: "fallback",
    });
  }
);
