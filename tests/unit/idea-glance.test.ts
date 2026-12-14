import { describe, expect, it } from "vitest";
import {
  glanceDeepRows,
  glanceLinks,
  glanceTags,
} from "@/components/ideas/idea-glance-dialog";

/**
 * Wave #66 — «نمایش در یک نگاه»: the read-only idea view parses the SAME
 * stored JSON shapes the API returns (string column OR parsed array). The
 * parsers must be forgiving-but-honest: rows without the required key are
 * dropped (never fabricated), corrupted JSON yields an empty list (the UI
 * then honestly says «ثبت نشده»), and no field is invented.
 */

const revenuePathsJson = JSON.stringify([
  { model: "اشتراک ماهانه", pricing: "۲۹۰ هزار تومان", notes: "پس از ۳۰ کاربر فعال" },
  { model: "نسخه سازمانی", pricing: "", notes: "" },
]);

describe("glanceDeepRows", () => {
  it("parses a JSON string column and keeps every stored field", () => {
    const rows = glanceDeepRows(revenuePathsJson, "model");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      model: "اشتراک ماهانه",
      pricing: "۲۹۰ هزار تومان",
      notes: "پس از ۳۰ کاربر فعال",
    });
    expect(rows[1]).toEqual({ model: "نسخه سازمانی", pricing: "", notes: "" });
  });

  it("accepts an already-parsed array (the API may return either shape)", () => {
    const rows = glanceDeepRows(
      [{ title: "پنل مدیریت", detail: "" }],
      "title",
    );
    expect(rows).toEqual([{ title: "پنل مدیریت", detail: "" }]);
  });

  it("drops entries without the required key (never fabricates a row)", () => {
    const rows = glanceDeepRows(
      [{ detail: "بدون نام" }, { name: "رقبای واقعی", capabilities: "" }],
      "name",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.name).toBe("رقبای واقعی");
  });

  it("returns an empty list for corrupted JSON or wrong shapes", () => {
    expect(glanceDeepRows("{not json", "model")).toEqual([]);
    expect(glanceDeepRows(42, "model")).toEqual([]);
    expect(glanceDeepRows(null, "model")).toEqual([]);
  });
});

describe("glanceTags", () => {
  it("parses tags from a JSON string, dropping blanks", () => {
    expect(glanceTags(JSON.stringify(["فروش", " ", "b2c"]))).toEqual(["فروش", "b2c"]);
  });

  it("returns [] for corrupted values", () => {
    expect(glanceTags("nope")).toEqual([]);
    expect(glanceTags(undefined)).toEqual([]);
  });
});

describe("glanceLinks", () => {
  it("keeps only links with a real URL", () => {
    const links = glanceLinks(
      JSON.stringify([
        { title: "قیمت رقیب", url: "https://example.com/pricing" },
        { title: "بی‌آدرس", url: "  " },
      ]),
    );
    expect(links).toHaveLength(1);
    expect(links[0]?.url).toBe("https://example.com/pricing");
  });

  it("returns [] for corrupted values", () => {
    expect(glanceLinks("[broken")).toEqual([]);
    expect(glanceLinks("text")).toEqual([]);
  });
});
