/**
 * Opportunities radar — real web research layer (Phase D).
 *
 * Honest-by-design preserved: search results are PROPOSALS for the user to
 * review and record manually. Nothing is persisted automatically,
 * credibility stays "UNKNOWN" until the user decides, and with no configured
 * service the status is honestly "unconfigured" — the product never
 * fabricates opportunities, sources, or credibility. Search queries are not
 * persisted and no audit row is written (read-only operation).
 */

import { resolveSearchProvider, webSearch } from "@/lib/search/provider";

export interface OpportunityProposal {
  title: string;
  url: string;
  snippet: string;
}

export type OpportunitySearchOutcome =
  | { status: "unconfigured"; message: string; results: OpportunityProposal[] }
  | { status: "error"; message: string; results: OpportunityProposal[] }
  | { status: "ok"; results: OpportunityProposal[] };

const UNCONFIGURED_MESSAGE =
  "سرویس جست‌وجوی وب پیکربندی نشده است؛ فرصت‌ها را دستی ثبت کنید یا از منبعی که خودتان دیده‌اید وارد کنید. فعال‌سازی فقط با Secret انجام می‌شود: SEARCH_API_BASE و SEARCH_API_KEY.";

const FAILURE_MESSAGES: Record<string, string> = {
  http: "سرویس جست‌وجو پاسخ معتبر نداد؛ بعداً دوباره تلاش کنید.",
  bad_output: "پاسخ سرویس جست‌وجو ساختار مورد انتظار را نداشت؛ هیچ نتیجه‌ای نمایش داده نمی‌شود.",
};

export async function opportunityWebSearch(
  query: string,
  fetchImpl: typeof fetch = fetch
): Promise<OpportunitySearchOutcome> {
  const config = resolveSearchProvider(process.env);
  if (!config) {
    return { status: "unconfigured", message: UNCONFIGURED_MESSAGE, results: [] };
  }
  const outcome = await webSearch(config, query, fetchImpl);
  if ("failure" in outcome) {
    return {
      status: "error",
      message: FAILURE_MESSAGES[outcome.failure.kind] ?? FAILURE_MESSAGES.http,
      results: [],
    };
  }
  return { status: "ok", results: outcome.results };
}
