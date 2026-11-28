/**
 * Typed fetch wrapper for the FocusOS API envelope:
 *   { ok: true, data } | { ok: false, error: { code, message, details? } }
 * Throws ApiClientError carrying the server error code so pages can react to
 * specific codes (409 IDEAS_IN_USE, 400 ACCEPTANCE_MISSING, ...).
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
