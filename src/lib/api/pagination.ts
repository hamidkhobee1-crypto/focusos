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
