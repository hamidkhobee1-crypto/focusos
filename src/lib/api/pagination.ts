import { z } from "zod";

/**
 * Phase E — honest truncation flag for list endpoints.
 *
 * Every list query used a hard `take` without telling the user that older
 * records exist beyond it — silent truncation contradicts the product's
 * honesty rule. Lists now fetch `take + 1` rows: if the extra row exists the
 * envelope carries `hasMore: true` and the caller returns exactly `take`
 * items. No extra count query, no behavior change for existing consumers
 * (the new field is purely additive).
 */
export function withHasMore<T>(rows: T[], take: number): { items: T[]; hasMore: boolean } {
  const hasMore = rows.length > take;
  return { items: hasMore ? rows.slice(0, take) : rows, hasMore };
}

/**
 * Phase F — real offset pagination for the main lists.
 *
 * Absent `page`, every list keeps its exact Phase E behavior (hard cap plus
 * hasMore flag) — zero breaking change for existing consumers. When the
 * client sends `page`, the route skips `(page-1)*pageSize` rows and probes
 * with `take + 1`, the same pattern the audit reader established in Phase E:
 * no extra count query, honest `hasMore`, and the envelope gains additive
 * `page`/`pageSize` fields only in paged mode.
 */
export const PAGE_SIZE_MAX = 100;
export const PAGE_SIZE_DEFAULT = 50;

export interface PagedParams {
  page?: number;
  pageSize?: number;
}

export interface PagedEnvelope {
  page: number;
  pageSize: number;
  hasMore: boolean;
  skip: number;
  take: number;
}

/**
 * Parse paged params (already zod-coerced ints) into Prisma skip/take plus
 * the envelope fields. Absent page => null (caller keeps default mode).
 */
export function pagedParams(params: PagedParams): PagedEnvelope | null {
  if (params.page === undefined && params.pageSize === undefined) return null;
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(PAGE_SIZE_MAX, Math.max(1, params.pageSize ?? PAGE_SIZE_DEFAULT));
  const skip = (page - 1) * pageSize;
  return { page, pageSize, skip, take: pageSize + 1, hasMore: false };
}

/**
 * Slice the take+1 probe result into the honest envelope for paged mode.
 */
export function pagedResult<T>(
  rows: T[],
  meta: PagedEnvelope
): { items: T[]; page: number; pageSize: number; hasMore: boolean } {
  const hasMore = rows.length > meta.take - 1;
  const items = hasMore ? rows.slice(0, meta.take - 1) : rows;
  return { items, page: meta.page, pageSize: meta.pageSize, hasMore };
}

/**
 * Zod fragment every list route merges into its own query schema — optional,
 * coerced, clamped. Routes spread the parsed object into pagedParams().
 */
export const pageQuery = {
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).optional(),
};
