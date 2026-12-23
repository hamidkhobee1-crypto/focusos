/**
 * Unit — purgeInBatches boundedness (hardening wave 0.27.0). The retention
 * loop used to terminate only incidentally (delete-count == select-count).
 * The explicit `removed <= 0 → break` guard makes termination provable: a
 * batch whose delete matches NOTHING (rows vanished concurrently, or a
 * degraded delete path) ends the purge instead of spinning. Pure functions —
 * no DB involved.
 */
import { describe, expect, it } from "vitest";
import { purgeInBatches } from "@/modules/retention/sweep";

describe("purgeInBatches termination guard", () => {
  it("a delete path that matches nothing ends the loop instead of spinning forever", async () => {
    let selects = 0;
    const result = await purgeInBatches(
      2,
      async () => {
        selects += 1;
        return ["a", "b"]; // the selector keeps finding rows...
      },
      async () => 0 // ...but the delete never removes any (concurrent vanish)
    );
    expect(result.deleted).toBe(0);
    expect(result.batches).toBe(0);
    expect(selects).toBe(1); // ONE pass, then the honest break
  });

  it("a normal multi-batch purge still sweeps everything with bounded batches", async () => {
    const rows = Array.from({ length: 5 }, (_, i) => `row-${i}`);
    const deletedIds: string[] = [];
    const result = await purgeInBatches(
      2,
      async (take) => rows.filter((r) => !deletedIds.includes(r)).slice(0, take),
      async (ids) => {
        deletedIds.push(...ids);
        return ids.length;
      }
    );
    expect(result.deleted).toBe(5);
    expect(result.batches).toBe(3); // 2 + 2 + 1
    expect(deletedIds.length).toBe(5);
  });

  it("an empty table is zero work", async () => {
    const result = await purgeInBatches(
      2,
      async () => [],
      async () => 0
    );
    expect(result).toEqual({ deleted: 0, batches: 0 });
  });
});
