/**
 * Database safety decisions — §3 of the 2026-12-11 independent audit.
 *
 * The audit confirmed that `db:push --accept-data-loss`, `db:migrate` and
 * `db:reset` were a single fat-finger away from production data loss: nothing
 * refused them when DATABASE_URL pointed at the remote Turso instance or when
 * NODE_ENV=production. This module answers one question only: is a
 * destructive/dev command REALLY allowed to run against the database it is
 * about to target? The CLI wrapper (scripts/db-safety.ts) sits in front of
 * all three npm scripts via package.json.
 *
 * Contract (pure, unit-tested):
 *  - `db:push` / `db:migrate` (dev commands):
 *      NODE_ENV=production                        -> always refused
 *      DATABASE_URL=libsql://… (remote)           -> refused unless the
 *                                                    explicit override
 *                                                    FOCUSOS_ALLOW_REMOTE_DEV_DB=yes
 *  - `db:reset` (destructive by definition):
 *      everything above PLUS the explicit confirmation
 *      FOCUSOS_CONFIRM_RESET=yes — every run, no matter the environment.
 *  - A missing DATABASE_URL is always refused (nothing honest to target).
 *  - The target is echoed WITHOUT credentials: file paths verbatim, remote
 *    URLs host-only (the auth token lives in DATABASE_AUTH_TOKEN, never in
 *    the URL — echoed data can be safely pasted into logs).
 *
 * Production migrations do NOT go through this gate by design: the deploy
 * workflow applies prisma/migrations via scripts/turso-migrate.mjs, which is
 * now preceded by a verified full backup (scripts/db-backup.ts).
 */

export interface SafetyEnv {
  DATABASE_URL?: string | undefined;
  NODE_ENV?: string | undefined;
  [key: string]: string | undefined;
}

export type SafetyDecision =
  | { allowed: true; target: string }
  | { allowed: false; reason: string; hint?: string };

const REMOTE_PREFIX = "libsql://";
const OVERRIDE_REMOTE = "FOCUSOS_ALLOW_REMOTE_DEV_DB";
const CONFIRM_RESET = "FOCUSOS_CONFIRM_RESET";

export const DB_SAFETY_FLAGS = { OVERRIDE_REMOTE, CONFIRM_RESET } as const;

/** Host-only rendering of a remote URL; file paths pass through verbatim. */
export function describeTarget(url: string): string {
  if (!url.startsWith(REMOTE_PREFIX)) return url;
  try {
    return `${new URL(url).host} (remote Turso/LibSQL)`;
  } catch {
    return "(remote — unparseable URL)";
  }
}

function baseRefusal(
  env: SafetyEnv,
  /** the dev command being gated */
  command: "push" | "migrate" | "reset"
): SafetyDecision {
  const url = (env.DATABASE_URL ?? "").trim();
  if (!url) {
    return {
      allowed: false,
      reason: "DATABASE_URL is not set — refusing to target an unknown database.",
      hint: "Local dev: DATABASE_URL=file:./db/custom.db · Production migrations run in deploy.yml via turso-migrate.mjs.",
    };
  }
  const target = describeTarget(url);
  if (env.NODE_ENV === "production") {
    return {
      allowed: false,
      reason: `NODE_ENV=production: the dev-only "db:${command}" command never runs against production.`,
      hint: "Production schema changes go through prisma/migrations applied by the deploy workflow (with a pre-migration backup).",
    };
  }
  if (url.startsWith(REMOTE_PREFIX)) {
    if (command === "reset" && (env[CONFIRM_RESET] ?? "").toLowerCase() !== "yes") {
      return {
        allowed: false,
        reason: `RESET refused: the target is a REMOTE database (${target}) and this command destroys its data.`,
        hint: `If — and only if — you truly mean it: FOCUSOS_ALLOW_REMOTE_DEV_DB=yes FOCUSOS_CONFIRM_RESET=yes bun run db:reset`,
      };
    }
    if ((env[OVERRIDE_REMOTE] ?? "").toLowerCase() !== "yes") {
      return {
        allowed: false,
        reason: `db:${command} refused: DATABASE_URL points at a REMOTE database (${target}). Dev schema commands must target a local file.`,
        hint: `Deliberate exception: FOCUSOS_ALLOW_REMOTE_DEV_DB=yes bun run db:${command}`,
      };
    }
  }
  return { allowed: true, target };
}

/** Gate for `db:push` (prisma db push --accept-data-loss). */
export function decidePush(env: SafetyEnv): SafetyDecision {
  return baseRefusal(env, "push");
}

/** Gate for `db:migrate` (prisma migrate dev). */
export function decideMigrate(env: SafetyEnv): SafetyDecision {
  return baseRefusal(env, "migrate");
}

/** Gate for `db:reset` (prisma migrate reset) — always requires confirmation. */
export function decideReset(env: SafetyEnv): SafetyDecision {
  const base = baseRefusal(env, "reset");
  if (!base.allowed) return base;
  if ((env[CONFIRM_RESET] ?? "").toLowerCase() !== "yes") {
    return {
      allowed: false,
      reason: "db:reset destroys ALL data in the target database — explicit confirmation required.",
      hint: `Run with: ${CONFIRM_RESET}=yes bun run db:reset`,
    };
  }
  return base;
}
