/**
 * Unit — startOfDayInTz returns TRUE local midnight (wave 0.43.0).
 *
 * The old implementation checked only the local DAY STRING: for positive
 * offsets (Asia/Tehran +03:30 — every Iranian user) the naive guess
 * `target T00:00Z` already fell on target's local day, so it was returned
 * unchanged at 03:30 local. Every day/week window was shifted by the offset:
 * weekly counters silently read zero whenever the Tehran date ran ahead of
 * the UTC date (after 20:30Z daily, and at every Iranian-week rollover —
 * the 0.43.0 gate's red run exposed it). The fix converges on the instant
 * whose LOCAL WALL CLOCK is exactly target 00:00.
 */
import { describe, expect, it } from "vitest";
import { dayStringInTz, startOfDayInTz, weekStartString } from "@/lib/time";

describe("startOfDayInTz — true local midnight, verified per offset", () => {
  it("Asia/Tehran (+03:30): 2027-01-02 00:00 Tehran == 2027-01-01T20:30Z", () => {
    const instant = startOfDayInTz("Asia/Tehran", "2027-01-02");
    expect(instant.toISOString()).toBe("2027-01-01T20:30:00.000Z");
    expect(dayStringInTz(instant, "Asia/Tehran")).toBe("2027-01-02");
    const local = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Tehran",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(instant);
    expect(local).toBe("00:00");
  });

  it("Asia/Kolkata (+05:30): 2027-01-02 00:00 IST == 2027-01-01T18:30Z", () => {
    expect(startOfDayInTz("Asia/Kolkata", "2027-01-02").toISOString()).toBe(
      "2027-01-01T18:30:00.000Z"
    );
  });

  it("America/New_York (winter, −05:00): 2027-01-02 00:00 EST == 2027-01-02T05:00Z", () => {
    const instant = startOfDayInTz("America/New_York", "2027-01-02");
    expect(instant.toISOString()).toBe("2027-01-02T05:00:00.000Z");
    expect(dayStringInTz(instant, "America/New_York")).toBe("2027-01-02");
  });

  it("UTC stays exact", () => {
    expect(startOfDayInTz("UTC", "2027-01-02").toISOString()).toBe("2027-01-02T00:00:00.000Z");
  });

  it("without an explicit day it resolves the user's TODAY to its own midnight", () => {
    const instant = startOfDayInTz("Asia/Tehran");
    expect(dayStringInTz(instant, "Asia/Tehran")).toBe(dayStringInTz(new Date(), "Asia/Tehran"));
    const local = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Tehran",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(instant);
    expect(local).toBe("00:00");
  });

  it("weekStartString keeps the Saturday convention (شنبه) — day strings unchanged", () => {
    expect(weekStartString("2027-01-02")).toBe("2027-01-02"); // Saturday starts itself
    expect(weekStartString("2027-01-01")).toBe("2026-12-26"); // Friday pulls back to the running week
    expect(weekStartString("2027-01-03")).toBe("2027-01-02"); // Sunday pulls back to Saturday
  });
});
