/**
 * Local helper — seed one ADVISOR user (+ one overdue task) into the
 * wrangler-dev scratch DB (db/wrangler-dev.db), so the scheduled-sweep
 * verification on the real workerd runtime has a real candidate.
 * NEVER pointed at production: the URL is forced to the scratch file.
 *
 * Usage: DATABASE_URL=file:./db/wrangler-dev.db bun scripts/seed-wrangler-dev.ts
 */
import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";

const url = process.env.DATABASE_URL;
if (!url || !url.startsWith("file:") || !url.includes("wrangler-dev.db")) {
  throw new Error("refusing to run outside the wrangler-dev scratch DB");
}

const adapter = new PrismaLibSQL({ url });
const db = new PrismaClient({ adapter });

const email = "sweep-local@focusos.local";
const existing = await db.user.findUnique({ where: { email } });
if (existing) {
  console.log("already seeded:", email);
} else {
  const user = await db.user.create({
    data: {
      email,
      name: "Local Sweep Seed",
      passwordHash: "$2a$10$C6UzMDM.H6dfI/f/IKcEeO7ZBkU3HnFXz0d2nS8cJmOE0k5UhOkFi", // bcrypt of "Password123"
      settings: {
        create: {
          timezone: "Asia/Tehran",
          dailyCapacityMinutes: 180,
          agentMode: "ADVISOR",
        },
      },
    },
  });
  const project = await db.project.create({
    data: { userId: user.id, title: "پروژهٔ محلی ضربان", role: "MAIN", status: "ACTIVE" },
  });
  await db.task.create({
    data: {
      userId: user.id,
      projectId: project.id,
      title: "وظیفهٔ آزمایشی ضربان محلی",
      priority: "HIGH",
      estimatedMinutes: 25,
    },
  });
  console.log("seeded:", email, user.id);
}
await db.$disconnect();
