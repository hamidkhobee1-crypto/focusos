import { describe, expect, it } from "vitest";
import { withHasMore, pagedParams, pagedResult, PAGE_SIZE_MAX, PAGE_SIZE_DEFAULT } from "@/lib/api/pagination";

describe("withHasMore — honest truncation flag", () => {
  it("empty list is not truncated", () => {
    const r = withHasMore([], 300);
    expect(r.items).toEqual([]);
    expect(r.hasMore).toBe(false);
  });

  it("list at or below the limit is complete", () => {
    const rows = [1, 2, 3];
    const r = withHasMore(rows, 300);
    expect(r.items).toEqual([1, 2, 3]);
    expect(r.hasMore).toBe(false);
  });

  it("exactly-at-limit is still complete", () => {
    const rows = Array.from({ length: 300 }, (_, i) => i);
    const r = withHasMore(rows, 300);
    expect(r.items).toHaveLength(300);
    expect(r.hasMore).toBe(false);
  });

  it("one extra row flips the flag and keeps exactly `take` items", () => {
    const rows = Array.from({ length: 301 }, (_, i) => i);
    const r = withHasMore(rows, 300);
    expect(r.items).toHaveLength(300);
    expect(r.items[0]).toBe(0);
    expect(r.items[299]).toBe(299);
    expect(r.hasMore).toBe(true);
  });

  it("does not mutate the input array", () => {
    const rows = [1, 2, 3, 4];
    withHasMore(rows, 2);
    expect(rows).toEqual([1, 2, 3, 4]);
  });
});

describe("pagedParams — Phase F offset pagination parser", () => {
  it("absent params => null (default mode, zero behavior change)", () => {
    expect(pagedParams({})).toBeNull();
    expect(pagedParams({ page: undefined, pageSize: undefined })).toBeNull();
  });

  it("explicit page with defaults clamps honestly", () => {
    const p = pagedParams({ page: 3 });
    expect(p).toMatchObject({ page: 3, pageSize: PAGE_SIZE_DEFAULT, skip: (3 - 1) * PAGE_SIZE_DEFAULT });
    expect(p?.take).toBe(PAGE_SIZE_DEFAULT + 1); // take+1 probe
  });

  it("pageSize above the max is clamped, below 1 floors to 1", () => {
    expect(pagedParams({ page: 1, pageSize: 10_000 })?.pageSize).toBe(PAGE_SIZE_MAX);
    expect(pagedParams({ page: 1, pageSize: 0 })?.pageSize).toBe(1);
    expect(pagedParams({ page: -5, pageSize: 5 })?.page).toBe(1);
  });

  it("pageSize alone still activates paged mode on page 1", () => {
    const p = pagedParams({ pageSize: 20 });
    expect(p).toMatchObject({ page: 1, pageSize: 20, skip: 0, take: 21 });
  });
});

describe("pagedResult — take+1 probe slicing", () => {
  const meta = pagedParams({ page: 2, pageSize: 3 })!;

  it("probe row exists => exactly pageSize items and hasMore true", () => {
    const rows = [10, 11, 12, 13]; // 4 rows = pageSize+1 probe
    const r = pagedResult(rows, meta);
    expect(r).toEqual({ items: [10, 11, 12], page: 2, pageSize: 3, hasMore: true });
  });

  it("no probe row => hasMore false and all rows returned", () => {
    const r = pagedResult([10, 11], meta);
    expect(r).toEqual({ items: [10, 11], page: 2, pageSize: 3, hasMore: false });
  });

  it("empty page is empty, never fabricated", () => {
    const r = pagedResult([], meta);
    expect(r.items).toEqual([]);
    expect(r.hasMore).toBe(false);
  });
});
