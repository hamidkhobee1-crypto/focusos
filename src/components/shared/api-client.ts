/**
 * Typed fetch wrapper for the FocusOS API envelope:
 *   { ok: true, data } | { ok: false, error: { code, message, details? } }
 * Throws ApiClientError carrying the server error code so pages can react to
 * specific codes (409 IDEA_IN_USE, 400 ACCEPTANCE_MISSING, ...).
 */
export class ApiClientError extends Error {
  readonly code: string;
  readonly details: unknown;

  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.details = details;
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  // 5xx responses are the infrastructure-death class (the runtime class of the
  // raw Cloudflare "Error 1102 — Worker exceeded resource limits" page). The
  // body is NOT our envelope there, so parsing it would only yield a generic
  // "UNKNOWN" — instead the client surfaces the honest branded
  // temporary-service state, exactly mirroring what the service worker's
  // navigation guard shows for document requests (wave 0.43.0).
  if (!res.ok && res.status >= 500) {
    throw new ApiClientError(
      "SERVICE_TEMPORARY",
      "سرویس موقتاً در دسترس نیست — چند لحظهٔ دیگر دوباره تلاش کنید."
    );
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.ok) {
    throw new ApiClientError(
      body?.error?.code ?? "UNKNOWN",
      body?.error?.message ?? "خطای شبکه — دوباره تلاش کنید",
      body?.error?.details
    );
  }
  return body.data as T;
}
