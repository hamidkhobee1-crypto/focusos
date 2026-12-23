// POST /api/ai/form-suggest — «دریافت هوشمند» for every creation form
// (decision #40): وظیفهٔ جدید، ریسک جدید، مدرک جدید، تصمیم جدید، تعریف
// آزمایش، استراتژی خروج، بازنگری هفتگی و ثبت فرصت جدید (wave 67).
//
// The route resolves REAL context server-side (the selected project, its
// linked idea, and for the weekly review the week's real numbers), runs the
// shared honest model chain and answers with an editable draft. Failures
// degrade through the same 503/502 honest-degradation layer as every other
// AI surface — no fabricated field is ever returned.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { db } from "@/lib/db";
import { runModelJson } from "@/lib/ai/run";
import { aiUnavailableError } from "@/lib/ai/errors";
import { assertMonthlyAiCap } from "@/lib/ai/quota";
import { startOfDayInTz, weekStartString, dayStringInTz } from "@/lib/time";
import { currentFocus } from "@/modules/execution/focus";
import {
  FORM_SUGGEST_KINDS,
  FORM_SUGGEST_SCHEMAS,
  buildFormSuggestMessages,
  sanitizeFormSuggestOutput,
  type FormSuggestContext,
  type FormSuggestKind,
} from "@/lib/ai/form-suggest";

const bodySchema = z.object({
  kind: z.enum(FORM_SUGGEST_KINDS),
  projectId: z.string().min(1).optional(),
  // Wave #84 — the create-project dialog passes the REAL selected idea so
  // the project draft grounds itself in that idea's own framing.
  ideaId: z.string().min(1).optional(),
  formHint: z.string().max(300).optional(),
});

/** Resolve the user's own project + linked idea (or fall back to the active MAIN project). */
async function resolveContext(
  userId: string,
  projectId: string | undefined,
  formHint: string | undefined,
  kind: FormSuggestKind,
  ideaId?: string
): Promise<FormSuggestContext> {
  const project = projectId
    ? await db.project.findFirst({ where: { id: projectId, userId } })
    : await db.project.findFirst({
        where: { userId, role: "MAIN", status: { in: ["ACTIVE", "BLOCKED"] } },
      });

  const ctx: FormSuggestContext = {
    projectTitle: project?.title ?? undefined,
    projectDescription: project?.description || undefined,
    projectRole: project?.role ?? undefined,
    // Wave 72 — real lifecycle state + real task counts so the pause/complete
    // reason drafts (and every goal/milestone draft) are grounded, not invented.
    projectStatus: project?.status ?? undefined,
    formHint: formHint || undefined,
  };

  if (project) {
    const [done, open] = await Promise.all([
      db.task.count({ where: { projectId: project.id, userId, status: "DONE" } }),
      db.task.count({ where: { projectId: project.id, userId, status: { not: "DONE" } } }),
    ]);
    ctx.taskStats = { done, open };
  }

  if (project?.ideaId) {
    const idea = await db.idea.findFirst({
      where: { id: project.ideaId, userId },
      select: { title: true, problem: true },
    });
    if (idea) {
      ctx.ideaTitle = idea.title;
      ctx.ideaProblem = idea.problem || undefined;
    }
  }

  // Wave #84 — the project draft's ground truth: the idea the user actually
  // selected in the create-project dialog (ownership-checked, honest absence).
  if (kind === "project" && ideaId) {
    const idea = await db.idea.findFirst({
      where: { id: ideaId, userId },
      select: { title: true, problem: true, description: true },
    });
    if (idea) {
      ctx.ideaTitle = idea.title;
      ctx.ideaProblem = idea.problem || undefined;
      ctx.ideaDescription = idea.description || undefined;
    }
  }

  if (kind === "weekly-review") {
    const settings = await db.userSettings.findUnique({ where: { userId } });
    const tz = settings?.timezone ?? "Asia/Tehran";
    const today = dayStringInTz(new Date(), tz);
    const weekStart = startOfDayInTz(tz, weekStartString(today));
    const [doneTasks, focusAgg] = await Promise.all([
      db.task.count({ where: { userId, status: "DONE", completedAt: { gte: weekStart } } }),
      db.timeEntry.aggregate({
        where: { userId, startedAt: { gte: weekStart } },
        _sum: { minutes: true },
      }),
    ]);
    ctx.weekStats = { doneTasks, focusMinutes: focusAgg._sum.minutes ?? 0 };
  }

  // Wave #78 — «در بخش تمرکز کلید هوشمند پر کردن هم داشته باشد»: the draft
  // grounds itself in the ACTIVE session's REAL facts (task + durations).
  // No active session → an honest 409, same code as the stop endpoint.
  if (kind === "focus-session") {
    const session = await currentFocus(userId);
    if (!session) {
      throw new ApiError(
        409,
        "NO_ACTIVE_SESSION",
        "جلسهٔ تمرکز فعالی وجود ندارد؛ پیشنهاد پایان جلسه فقط داخل یک جلسهٔ فعال معنا دارد."
      );
    }
    ctx.focusSession = {
      taskTitle: session.taskTitle,
      plannedMinutes: session.plannedMinutes,
      elapsedMinutes: Math.max(1, Math.round(session.elapsedSeconds / 60)),
    };
  }

  return ctx;
}

export const POST = withApi(
  { auth: true, rateLimit: { key: "ai-form-suggest", max: 12, windowMs: 5 * 60_000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    // Hardening wave — the monthly cap (aiMonthlyRequestCap) is enforced here
    // for the first time; cap 0 = uncapped (per-route limits still apply).
    await assertMonthlyAiCap(user.id);
    const body = bodySchema.parse(await req.json());
    const kind = body.kind as FormSuggestKind;

    const ctx = await resolveContext(user.id, body.projectId, body.formHint, kind, body.ideaId);
    const schema = FORM_SUGGEST_SCHEMAS[kind];

    const result = await runModelJson(buildFormSuggestMessages(kind, ctx), schema, {
      endpoint: "ai/form-suggest",
      userId: user.id,
      role: "EXECUTOR",
    });
    if ("failure" in result) throw aiUnavailableError(result.failure);

    const fields = sanitizeFormSuggestOutput(
      kind,
      result.data as Record<string, unknown>
    );
    return jsonOk({
      fields,
      source: result.model,
      contextUsed: {
        project: ctx.projectTitle ?? null,
        idea: ctx.ideaTitle ?? null,
        weekStats: ctx.weekStats ?? null,
      },
    });
  }
);
