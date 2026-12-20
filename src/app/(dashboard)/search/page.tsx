import { parseSearchFamilyParam, SEARCH_IN_BODY_PARAM_VALUE } from "@/lib/search-contract";
import SearchResultsSection from "./sections/search-results-section";

/**
 * Wave #89 — «صفحهٔ اختصاصی نتایج جست‌وجو»: the ⌘K palette's «در متن» chip
 * redirects here (/search?q=…&in=body) so the body-text matches — the hits
 * a title scan would miss — get a full page of room for their REAL snippets
 * and the shared <mark> highlight. A thin server shell over the client
 * section: the real read is the SAME one /api/search call the palette uses.
 *
 * Wave #89 push — the URL is the single source of truth for the page's
 * whole view state: q, the «در متن» scope (in=body) AND the family filter
 * (family=<type>). The family value is parsed by the ONE shared parser —
 * a real family only when it exactly matches SEARCH_TYPE_ORDER, anything
 * else (absent, stale, hand-edited) is an honest null so the page renders
 * the unfiltered view, never a guessed family.
 *
 * The URL contract lives in search-contract (searchPageHref) — the ONE
 * builder both the palette and tests use. Edge protection: /search joined
 * the middleware PROTECTED_PREFIXES in this wave, and the (dashboard)
 * layout's session guard backs it server-side.
 *
 * The heading contract (wave #54) holds from the first paint: the section
 * below renders its PageHeader in EVERY state — loading skeleton, honest
 * empty, error and results alike.
 */
export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; in?: string; family?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const inBody = params.in === SEARCH_IN_BODY_PARAM_VALUE;
  const family = parseSearchFamilyParam(params.family);
  return <SearchResultsSection q={q} inBody={inBody} family={family} />;
}
