// POST /api/tasks/suggest — AI breaks a project into 3-5 small executable
// tasks (title, estimate, priority) without duplicating existing task titles.
// Suggestions only: nothing is created until the user adds them one by one.

import { z } from "zod";
import {
  buildTaskSuggestionMessages,
  taskSuggestionSchema,
} from "@/lib/ai/helpers";
import { runModelJson } from "@/lib/ai/run";
import { aiUnavailableError } from "@/lib/ai/errors";
import { idString } from "@/lib/validation/schemas";
import { db } from "@/lib/db";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";

const bodySchema = z.object({ projectId: idString });

export const POST = withApi(
  { auth: true, rateLimit: { key: "task-suggest", max: 15, windowMs: 5 * 60_000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { projectId } = bodySchema.parse(await req.json());

    const project = await db.project.findFirst({
      where: { id: projectId, userId: user.id },
      select: { title: true, description: true, targetMetric: true },
    });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");

    const existing = await db.task.findMany({
      where: { projectId, userId: user.id },
      select: { title: true },
      take: 50,
    });

    const result = await runModelJson(
      buildTaskSuggestionMessages({
        title: project.title,
        description: project.description,
        targetMetric: project.targetMetric,
        existingTasks: existing.map((t) => t.title),
      }),
      taskSuggestionSchema,
      { endpoint: "tasks/suggest", userId: user.id, role: "EXECUTOR" }
    );
    if ("failure" in result) throw aiUnavailableError(result.failure);

    return jsonOk({
      suggestions: result.data.tasks,
      note: result.data.note ?? "",
      source: result.model,
    });
  }
);
