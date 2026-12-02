"use client";

/**
 * Phase F — honest RTL pager for the main lists.
 *
 * Server sends the current page, page size and an honest hasMore probe
 * (take+1). Tasks additionally carry `total`, letting the pager show real
 * bounds ("page X of Y"); lists without total only ever claim next/previous
 * availability — nothing is invented.
 */

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatFa } from "@/components/shared/format";

export interface PagerInfo {
  page: number;
  pageSize: number;
  hasMore: boolean;
  total?: number;
}

export function Pager({
  info,
  onPage,
  disabled,
}: {
  info: PagerInfo;
  onPage: (page: number) => void;
  disabled?: boolean;
}) {
  const totalPages =
    typeof info.total === "number" && info.pageSize > 0
      ? Math.max(1, Math.ceil(info.total / info.pageSize))
      : null;
  return (
    <nav
      aria-label="صفحه‌بندی فهرست"
      className="flex flex-wrap items-center justify-center gap-3 rounded-lg border bg-card px-4 py-2 text-sm"
    >
      <Button
        variant="outline"
        size="sm"
        disabled={disabled || info.page <= 1}
        onClick={() => onPage(info.page - 1)}
      >
        <ChevronRight className="size-4" aria-hidden="true" />
        صفحهٔ قبلی
      </Button>
      <span className="text-muted-foreground" aria-live="polite">
        صفحهٔ {formatFa(info.page)}
        {totalPages !== null ? ` از ${formatFa(totalPages)}` : ""}
        {typeof info.total === "number"
          ? ` — ${formatFa(info.total)} مورد`
          : ""}
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={disabled || !info.hasMore}
        onClick={() => onPage(info.page + 1)}
      >
        صفحهٔ بعدی
        <ChevronLeft className="size-4" aria-hidden="true" />
      </Button>
    </nav>
  );
}
