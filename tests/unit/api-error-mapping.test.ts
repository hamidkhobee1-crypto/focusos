// Decision #29 — withApi error mapping: a bounded DB wait that expired
// (DbTimeoutError, the Issue #1 hardening) is an infrastructure blip and must
// surface as an honest retryable 503, never a misleading 500. Everything else
// keeps its established mapping.

import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { ZodError } from "zod";
import { ApiError, withApi } from "@/lib/api/response";
import { DbTimeoutError } from "@/lib/db-timeout";

function getReq(): NextRequest {
  return new NextRequest("http://localhost:3000/api/test");
}

async function runWith(handlerError: unknown): Promise<{ status: number; body: unknown }> {
  const handler = withApi({ auth: false }, async () => {
    throw handlerError;
  });
  const res = await handler(getReq());
  return { status: res.status, body: await res.json() };
}

describe("withApi error mapping (decision #29)", () => {
  it("maps an expired bounded DB wait to an honest retryable 503 DB_TIMEOUT", async () => {
    const { status, body } = await runWith(new DbTimeoutError("db:findFirst", 5000));
    expect(status).toBe(503);
    expect(body).toMatchObject({
      ok: false,
      error: { code: "DB_TIMEOUT" },
    });
    const message = (body as { error: { message: string } }).error.message;
    expect(message).toContain("دوباره تلاش کنید");
  });

  it("keeps ApiError passthrough intact (404 shape)", async () => {
    const { status, body } = await runWith(
      new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.")
    );
    expect(status).toBe(404);
    expect(body).toMatchObject({
      ok: false,
      error: { code: "PROJECT_NOT_FOUND", message: "پروژه یافت نشد." },
    });
  });

  it("maps ZodError to 400 VALIDATION_ERROR with issues as details", async () => {
    const { status, body } = await runWith(new ZodError([]));
    expect(status).toBe(400);
    expect(body).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
  });

  it("still answers 500 INTERNAL_ERROR for genuine unknown failures", async () => {
    const { status, body } = await runWith(new Error("boom"));
    expect(status).toBe(500);
    expect(body).toMatchObject({ ok: false, error: { code: "INTERNAL_ERROR" } });
  });

  it("DbTimeoutError carries the operation name for the debug log", () => {
    const err = new DbTimeoutError("db:findMany", 5000);
    expect(err.timedOutOperation).toBe("db:findMany");
    expect(err.code).toBe("DB_TIMEOUT");
    expect(err.message).toContain("5000");
  });
});
