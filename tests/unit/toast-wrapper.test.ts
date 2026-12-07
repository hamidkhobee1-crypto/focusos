import { beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";

/**
 * Contract for the app-wide toast wrapper (decision #22): every action-
 * feedback toast must be ANNOUNCED (spoken in Persian) before it renders —
 * the "voice guide everywhere, no exceptions" contract extends to feedback,
 * not only to guides. sonner is mocked so the wrapper's wiring is pinned
 * without a DOM; the announcement rules themselves are pinned in
 * voice-announce.test.ts.
 */

const mocks = vi.hoisted(() => {
  const fn = () => vi.fn();
  return {
    base: Object.assign(fn(), {
      success: fn(),
      info: fn(),
      warning: fn(),
      error: fn(),
      message: fn(),
      loading: fn(),
      custom: fn(),
      promise: fn(),
      dismiss: fn(),
      getHistory: fn(),
      getToasts: fn(),
    }),
    announce: fn(),
    cancel: fn(),
  };
});

vi.mock("sonner", () => ({ toast: mocks.base }));
vi.mock("@/lib/voice-announce", () => ({
  voiceAnnouncer: { announce: mocks.announce, cancel: mocks.cancel },
}));

import { toast } from "@/lib/toast";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("toast wrapper — announcement wiring (decision #22)", () => {
  it("toast.error announces the Persian message and renders it", () => {
    toast.error("عنوان تصمیم الزامی است");
    expect(mocks.announce).toHaveBeenCalledWith("عنوان تصمیم الزامی است");
    expect(mocks.base.error).toHaveBeenCalledTimes(1);
    expect(mocks.base.error).toHaveBeenCalledWith(
      "عنوان تصمیم الزامی است",
      undefined,
    );
  });

  it("toast.success / info / warning / message announce too", () => {
    toast.success("ایده ثبت شد", { description: "خوش آمدید" });
    toast.info("اول معیار پذیرش را تکمیل کنید، سپس دوباره تلاش کنید.");
    toast.warning("هشدار آزمایش");
    toast.message("پیام");
    expect(mocks.announce).toHaveBeenCalledTimes(4);
    expect(mocks.base.success).toHaveBeenCalledWith("ایده ثبت شد", {
      description: "خوش آمدید",
    });
    expect(mocks.base.info).toHaveBeenCalledTimes(1);
    expect(mocks.base.warning).toHaveBeenCalledTimes(1);
    expect(mocks.base.message).toHaveBeenCalledTimes(1);
  });

  it("the base call announces as well", () => {
    toast("پیام پایه");
    expect(mocks.announce).toHaveBeenCalledWith("پیام پایه");
    expect(mocks.base).toHaveBeenCalledTimes(1);
  });

  it("pass-through channels (loading/promise/dismiss) do NOT announce", () => {
    toast.loading("در حال ذخیره");
    toast.dismiss();
    toast.promise(Promise.resolve(1), { loading: "..." });
    expect(mocks.announce).not.toHaveBeenCalled();
    expect(mocks.base.loading).toHaveBeenCalledTimes(1);
    expect(mocks.base.dismiss).toHaveBeenCalledTimes(1);
    expect(mocks.base.promise).toHaveBeenCalledTimes(1);
  });

  it("non-string titles (ReactNode) stay visual — no announce crash", () => {
    expect(() =>
      toast.success(React.createElement("div", null, "عنوان JSX")),
    ).not.toThrow();
    expect(mocks.announce).not.toHaveBeenCalled();
    expect(mocks.base.success).toHaveBeenCalledTimes(1);
  });
});
