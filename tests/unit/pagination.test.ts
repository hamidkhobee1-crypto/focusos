import { describe, expect, it } from "vitest";
import { withHasMore } from "@/lib/api/pagination";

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
