import { describe, expect, it } from "vitest";
import {
  DB_SAFETY_FLAGS,
  decideMigrate,
  decidePush,
  decideReset,
  describeTarget,
} from "@/lib/db-safety";

/**
 * Audit §3 regression lock: dev/destructive database commands must NEVER
 * reach production or a remote target without explicit intent, and `db:reset`
 * must always require FOCUSOS_CONFIRM_RESET=yes.
 */

const LOCAL = { DATABASE_URL: "file:./db/custom.db" };
const REMOTE = { DATABASE_URL: "libsql://focusos-org.aws-eu-west-1.turso.io" };
const PROD_REMOTE = { ...REMOTE, NODE_ENV: "production" };
const PROD_LOCAL = { ...LOCAL, NODE_ENV: "production" };

/** Narrow to the refusal branch so reason/hint are type-safe to assert. */
function refused(d: ReturnType<typeof decidePush>): { reason: string; hint?: string } {
  if (d.allowed) throw new Error("expected a refusal, got allowed");
  return d;
}

describe("describeTarget — never leaks credentials", () => {
  it("shows only the host for a remote libsql URL", () => {
    const out = describeTarget("libsql://focusos-org.aws-eu-west-1.turso.io?authToken=SECRET");
    expect(out).toContain("focusos-org.aws-eu-west-1.turso.io");
    expect(out).toContain("remote");
    expect(out).not.toContain("SECRET");
  });

  it("passes a local file path through verbatim", () => {
    expect(describeTarget("file:./db/custom.db")).toBe("file:./db/custom.db");
  });
});

describe("decidePush (db:push --accept-data-loss)", () => {
  it("allows a local file database", () => {
    expect(decidePush(LOCAL)).toEqual({ allowed: true, target: "file:./db/custom.db" });
  });

  it("refuses a missing DATABASE_URL", () => {
    const d = refused(decidePush({}));
    expect(d.reason).toContain("DATABASE_URL is not set");
  });

  it("refuses NODE_ENV=production even against a local file", () => {
    expect(decidePush(PROD_LOCAL).allowed).toBe(false);
  });

  it("refuses NODE_ENV=production against Turso — the audit's critical case", () => {
    expect(decidePush(PROD_REMOTE).allowed).toBe(false);
  });

  it("refuses a remote target without the explicit override", () => {
    const d = refused(decidePush(REMOTE));
    expect(d.reason).toContain("REMOTE database");
    expect(d.hint).toContain(DB_SAFETY_FLAGS.OVERRIDE_REMOTE);
  });

  it("allows a remote target only with the explicit override", () => {
    expect(
      decidePush({ ...REMOTE, [DB_SAFETY_FLAGS.OVERRIDE_REMOTE]: "yes" }).allowed
    ).toBe(true);
  });
});

describe("decideMigrate (db:migrate)", () => {
  it("behaves like push for local/remote/production", () => {
    expect(decideMigrate(LOCAL).allowed).toBe(true);
    expect(decideMigrate(REMOTE).allowed).toBe(false);
    expect(decideMigrate(PROD_REMOTE).allowed).toBe(false);
  });
});

describe("decideReset (db:reset) — destructive by definition", () => {
  it("refuses EVERY run without FOCUSOS_CONFIRM_RESET=yes, even locally", () => {
    const d = refused(decideReset(LOCAL));
    expect(d.reason).toContain("explicit confirmation");
  });

  it("requires the confirmation even with the remote override present", () => {
    const env = { ...REMOTE, [DB_SAFETY_FLAGS.OVERRIDE_REMOTE]: "yes" };
    expect(decideReset(env).allowed).toBe(false);
  });

  it("allows a confirmed local reset", () => {
    expect(
      decideReset({ ...LOCAL, [DB_SAFETY_FLAGS.CONFIRM_RESET]: "yes" }).allowed
    ).toBe(true);
  });

  it("allows a confirmed remote reset only with BOTH flags", () => {
    expect(
      decideReset({
        ...REMOTE,
        [DB_SAFETY_FLAGS.OVERRIDE_REMOTE]: "yes",
        [DB_SAFETY_FLAGS.CONFIRM_RESET]: "yes",
      }).allowed
    ).toBe(true);
  });

  it("never allows reset in production — confirmation does not bypass NODE_ENV", () => {
    expect(
      decideReset({ ...PROD_REMOTE, [DB_SAFETY_FLAGS.CONFIRM_RESET]: "yes" }).allowed
    ).toBe(false);
    expect(
      decideReset({ ...PROD_LOCAL, [DB_SAFETY_FLAGS.CONFIRM_RESET]: "yes" }).allowed
    ).toBe(false);
  });
});
