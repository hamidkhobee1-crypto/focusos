/**
 * FocusOS worker entry (wave #71, extended by waves #76 and #101) — the
 * official OpenNext custom-worker pattern
 * (opennext.js.org/cloudflare/howtos/custom-worker): re-use the generated
 * fetch handler and ADD a scheduled handler for the 2h heartbeat with THREE
 * bounded phases:
 *   1. «ضربان زمان‌بندی‌شدهٔ ایجنت» — POST /api/agent/sweep (wave #71);
 *   2. «یادآور زمان‌بندی‌شده» — POST /api/notifications/sweep (wave #76):
 *      deadline reminders materialize on a schedule, so the wave-#74 real
 *      phone push delivers them even when no page is open;
 *   3. «پاک‌سازی نگهداری داده» — POST /api/retention/sweep (wave #101):
 *      the operational tables (RateLimitWindow / AIRequest / Notification)
 *      age out under their explicit documented policies — batched,
 *      resumable, throttled to one real run per 22h inside the service;
 *      AuditLog is deliberately untouched until an explicit policy exists.
 *
 * Why in-process: the scheduled handler builds synthetic POSTs and feeds
 * them through the SAME generated fetch handler — each phase runs inside
 * the cron's own event context (the same discipline as every request: the
 * 5s DB deadline bounds each operation, so nothing hangs past its own
 * context). No service binding, no public self-call, no extra network hop.
 *
 * The gate: all three sweep routes require the AGENT_SWEEP_SECRET header —
 * one secret, one gate, three phases. The deploy pipeline generates that secret
 * ONCE on the Worker (see deploy.yml) — it is never committed and never
 * leaves the Worker: cron → same worker → same route.
 *
 * Honesty: each phase's outcome is logged verbatim (status code); a
 * refusal or a failure is logged as one and never faked as success, and
 * one phase failing never stops the others (independent try/catch).
 */
// @ts-ignore — .open-next/worker.js is generated at build time by opennextjs-cloudflare
import { default as handler } from "./.open-next/worker.js";

const SWEEP_PATH = "/api/agent/sweep";
const REMINDER_SWEEP_PATH = "/api/notifications/sweep";
const RETENTION_SWEEP_PATH = "/api/retention/sweep";
const SWEEP_SECRET_HEADER = "x-agent-sweep-secret";

interface ScheduledEvent {
  cron: string;
  scheduledTime: number;
}
interface WorkerCtx {
  waitUntil: (promise: Promise<unknown>) => void;
}
interface WorkerEnv {
  AGENT_SWEEP_SECRET?: string;
}
interface GeneratedWorker {
  fetch: (request: Request, env: WorkerEnv, ctx: WorkerCtx) => Promise<Response>;
}

/**
 * One bounded in-process phase: synthetic POST → same fetch handler →
 * verbatim log. Never throws — a phase that fails is logged, not masked.
 */
async function runHeartbeatPhase(
  handler: GeneratedWorker,
  env: WorkerEnv,
  ctx: WorkerCtx,
  path: string,
  logTag: string,
  secret: string,
): Promise<void> {
  const request = new Request(`https://focusos-internal${path}`, {
    method: "POST",
    headers: { [SWEEP_SECRET_HEADER]: secret },
  });
  try {
    const response = await handler.fetch(request, env, ctx);
    const body = await response.text();
    if (response.status === 200) {
      // Bounded verbatim summary — the sweep answer is small JSON.
      console.log(`[${logTag}] scheduled heartbeat ok: ${body.slice(0, 500)}`);
    } else {
      console.error(
        `[${logTag}] scheduled heartbeat refused (status=${response.status}): ${body.slice(0, 500)}`
      );
    }
  } catch (error) {
    console.error(`[${logTag}] scheduled heartbeat failed:`, error);
  }
}

const focusosWorker = {
  fetch: (handler as GeneratedWorker).fetch,

  async scheduled(_event: ScheduledEvent, env: WorkerEnv, ctx: WorkerCtx): Promise<void> {
    const secret = env.AGENT_SWEEP_SECRET ?? "";
    // Phase 1 — the agent sweep. Phase 2 — the reminder sweep. Phase 3 — the
    // retention sweep (security-audit fix: bounded lifecycle for the three
    // unbounded-growth tables; AuditLog deliberately untouched). Independent:
    // one phase's refusal/failure never stops the others' real run.
    await runHeartbeatPhase(
      handler as GeneratedWorker,
      env,
      ctx,
      SWEEP_PATH,
      "agent-sweep",
      secret,
    );
    await runHeartbeatPhase(
      handler as GeneratedWorker,
      env,
      ctx,
      REMINDER_SWEEP_PATH,
      "reminder-sweep",
      secret,
    );
    await runHeartbeatPhase(
      handler as GeneratedWorker,
      env,
      ctx,
      RETENTION_SWEEP_PATH,
      "retention-sweep",
      secret,
    );
  },
};

export default focusosWorker;
