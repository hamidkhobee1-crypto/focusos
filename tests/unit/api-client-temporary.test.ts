/**
 * Unit — the client fetch wrapper's temporary-service behavior (wave 0.43.0).
 *
 * The raw Cloudflare "Error 1102" class arrives at the client as an HTTP 5xx
 * whose body is NOT the app's JSON envelope. The wrapper must map that whole
 * class to ONE honest branded error (SERVICE_TEMPORARY) while leaving every
 * other contract byte-identical: 4xx envelope errors keep their real codes,
 * 2xx envelopes keep resolving to data, and nothing else about the wrapper
 * changes.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiClientError } from "@/components/shared/api-client";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function htmlResponse(status: number): Response {
  return new Response("<html><body>error page</body></html>", {
    status,
    headers: { "Content-Type": "text/html" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("api() maps the infrastructure-death class to SERVICE_TEMPORARY", () => {
  it("a 503 with an HTML error page (the 1102 shape) throws the branded code", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => htmlResponse(503)));
    const error = await api("/api/whatever").catch((e: ApiClientError) => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect((error as ApiClientError).code).toBe("SERVICE_TEMPORARY");
    expect((error as ApiClientError).message).toContain("سرویس موقتاً در دسترس نیست");
  });

  it("a 500 with a well-formed error envelope is STILL the temporary class (5xx wins)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(500, { ok: false, error: { code: "SOMETHING_ELSE", message: "no" } })
      )
    );
    const error = await api("/api/whatever").catch((e: ApiClientError) => e);
    expect((error as ApiClientError).code).toBe("SERVICE_TEMPORARY");
  });

  it("a 502 with an unparseable body is the temporary class too", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => htmlResponse(502)));
    const error = await api("/api/whatever").catch((e: ApiClientError) => e);
    expect((error as ApiClientError).code).toBe("SERVICE_TEMPORARY");
  });
});

describe("api() keeps every other contract byte-identical", () => {
  it("a 4xx envelope error keeps its REAL server code — never rewritten", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(409, { ok: false, error: { code: "IDEA_IN_USE", message: "درگیر است" } })
      )
    );
    const error = await api("/api/whatever").catch((e: ApiClientError) => e);
    expect((error as ApiClientError).code).toBe("IDEA_IN_USE");
    expect((error as ApiClientError).message).toBe("درگیر است");
  });

  it("a 2xx envelope still resolves to its data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(200, { ok: true, data: { value: 41 } }))
    );
    const data = await api<{ value: number }>("/api/whatever");
    expect(data).toEqual({ value: 41 });
  });

  it("a 4xx with an unparseable body stays the honest generic UNKNOWN", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => htmlResponse(404)));
    const error = await api("/api/whatever").catch((e: ApiClientError) => e);
    expect((error as ApiClientError).code).toBe("UNKNOWN");
    expect((error as ApiClientError).code).not.toBe("SERVICE_TEMPORARY");
  });
});
