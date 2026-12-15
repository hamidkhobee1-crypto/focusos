/**
 * FocusOS worker entry (wave #71) — the official OpenNext custom-worker
 * pattern (opennext.js.org/cloudflare/howtos/custom-worker): re-use the
 * generated fetch handler and ADD a scheduled handler for the agent
 * heartbeat cron («ضربان زمان‌بندی‌شدهٔ ایجنت»).
 *
 * Why in-process: the scheduled handler builds a synthetic POST to
 * /api/agent/sweep and feeds it through the SAME generated fetch handler —
 * the sweep runs inside the cron's own event context (the same discipline
 * as every request: the 5s DB deadline bounds each operation, so nothing
 * hangs past its own context). No service binding, no public self-call,
 * no extra network hop.
 *
 * The gate: the sweep route requires the AGENT_SWEEP_SECRET header. The
 * deploy pipeline generates that secret ONCE on the Worker (see
 * deploy.yml) — it is never committed and never leaves the Worker: cron →
 * same worker → same route.
 *
 * Honesty: the cron outcome is logged verbatim (status code); a refusal or
 * a failure is logged as one and never faked as success.
 */
// @ts-ignore — .open-next/worker.js is generated at build time by opennextjs-cloudflare
import { default as handler } from "./.open-next/worker.js";

const SWEEP_PATH = "/api/agent/sweep";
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

const focusosWorker = {
  fetch: (handler as GeneratedWorker).fetch,

  async scheduled(_event: ScheduledEvent, env: WorkerEnv, ctx: WorkerCtx): Promise<void> {
    const secret = env.AGENT_SWEEP_SECRET ?? "";
    const request = new Request(`https://focusos-internal${SWEEP_PATH}`, {
      method: "POST",
      headers: { [SWEEP_SECRET_HEADER]: secret },
    });
    try {
      const response = await (handler as GeneratedWorker).fetch(request, env, ctx);
      const body = await response.text();
      if (response.status === 200) {
        // Bounded verbatim summary — the sweep answer is small JSON.
        console.log(`[agent-sweep] scheduled heartbeat ok: ${body.slice(0, 500)}`);
      } else {
        console.error(
          `[agent-sweep] scheduled heartbeat refused (status=${response.status}): ${body.slice(0, 500)}`
        );
      }
    } catch (error) {
      console.error("[agent-sweep] scheduled heartbeat failed:", error);
    }
  },
};

export default focusosWorker;
