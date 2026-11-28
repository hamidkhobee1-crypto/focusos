/**
 * Standalone API error type (no Next.js imports) so domain services and tests
 * can use it in any runtime (Node, Bun, workerd, vitest).
 */

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }
}
