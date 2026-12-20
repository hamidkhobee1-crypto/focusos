"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, RefreshCcw, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/components/shared/api-client";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Highlighted } from "@/components/shared/search-highlight";
import { FilterChip } from "@/components/shared/search-chips";
import { SEARCH_TYPE_ICONS } from "@/components/shared/search-type-icons";
import {
  groupSearchHits,
  SEARCH_BODY_CHIP_LABEL,
  SEARCH_BODY_HIT_BADGE,
  SEARCH_MIN_QUERY,
  searchPageHref,
  type SearchResponse,
  type SearchType,
} from "@/lib/search-contract";

/**
 * Wave #89 — «صفحهٔ اختصاصی نتایج جست‌وجو» — the client surface the ⌘K
 * palette's «در متن» chip redirects to (/search?q=…&in=body). The REAL read
 * is the SAME one /api/search call the palette uses (ten families, real
 * deep links, real snippets, real suggestions) — the page only renders it
 * with full room: complete (non-truncated) snippets, the <mark> highlight
 * from the shared Highlighted, the «یافته در متن» badge on body-only hits
 * and the SAME smart chips as view filters over the authoritative results.
 *
 * Wave #89 push — the view state is URL-NATIVE: the server shell parses q,
 * in and family and hands them down; there is NO local filter state left.
 * Every chip click is a router.replace through the ONE shared builder
 * (searchPageHref) with scroll:false, so a filtered view is refresh-safe,
 * shareable, back/forward-correct and can never drift from what the URL
 * promises. The «در متن» scope crosses families by design — in the body
 * view the family chips step aside and any family value in the URL is
 * honestly ignored.
 *
 * Honesty rules carried over unchanged: a query below the 2-char floor
 * never fires a request; an unknown term is an honest empty set; every
 * count on every chip is a real returned count — nothing estimated, no AI
 * anywhere in this path. Scope/family chips are a view choice over the
 * already-authoritative server results (the page never re-filters server
 * data — it only hides what the user explicitly asked to hide).
 */
interface SearchResultsSectionProps {
  /** The real searched term from the URL (?q=) — already trimmed. */
  q: string;
  /** True when the URL carried ?in=body — the «در متن» scope is active. */
  inBody: boolean;
  /** The URL-parsed family filter (?family=<type>) — null when absent or unknown. */
  family: SearchType | null;
}

type SearchState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "done"; data: SearchResponse };

export default function SearchResultsSection({ q, inBody, family }: SearchResultsSectionProps) {
  const router = useRouter();
  const [state, setState] = React.useState<SearchState>({ status: "loading" });
  const [reloadSeq, setReloadSeq] = React.useState(0);
  // URL-native view state: scope and family are derived from the URL
  // (parsed by the server shell), never kept locally — chip clicks write
  // the URL through the ONE shared builder, so the view and the address
  // bar always agree.
  const scope: "all" | "body" = inBody ? "body" : "all";
  // The «در متن» scope crosses families by design — a family value in the
  // URL is honestly ignored while the body view is active.
  const activeFamily: SearchType | null = scope === "all" ? family : null;

  /** One writer for the whole view state — always through the ONE builder. */
  const setView = React.useCallback(
    (nextInBody: boolean, nextFamily: SearchType | null) => {
      router.replace(searchPageHref(q, nextInBody, nextFamily), { scroll: false });
    },
    [router, q],
  );

  const belowFloor = q.length < SEARCH_MIN_QUERY;

  // ONE real fetch per query — the same /api/search the palette uses.
  // Filter changes do NOT refetch: the server results stay authoritative,
  // only the view over them moves.
  React.useEffect(() => {
    if (belowFloor) {
      setState({
        status: "done",
        data: {
          q,
          results: [],
          counts: {} as SearchResponse["counts"],
          bodyMatchCount: 0,
          suggestions: [],
        },
      });
      return;
    }
    let cancelled = false;
    setState({ status: "loading" });
    api<SearchResponse>(`/api/search?q=${encodeURIComponent(q)}`)
      .then((data) => {
        if (!cancelled) {
          setState({
            status: "done",
            data: {
              q,
              results: Array.isArray(data?.results) ? data.results : [],
              bodyMatchCount:
                typeof data?.bodyMatchCount === "number" ? data.bodyMatchCount : 0,
              suggestions: Array.isArray(data?.suggestions) ? data.suggestions : [],
              counts: data?.counts ?? ({} as SearchResponse["counts"]),
            },
          });
        }
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [q, belowFloor, reloadSeq]);

  // The view filter over the ALREADY-authoritative server results — the
  // «در متن» scope keeps only hits a title scan would miss; a family chip
  // narrows to that family. Both are explicit user choices written to the URL.
  const visibleHits = React.useMemo(() => {
    if (state.status !== "done") return [];
    if (scope === "body") return state.data.results.filter((h) => h.matchField === "body");
    if (activeFamily) return state.data.results.filter((h) => h.type === activeFamily);
    return state.data.results;
  }, [state, scope, activeFamily]);

  const searchGroups = React.useMemo(() => groupSearchHits(visibleHits), [visibleHits]);

  const description =
    q.length > 0
      ? scope === "body"
        ? `یافته‌های درونِ متن برای «${q}»`
        : `نتایج برای «${q}»`
      : "عبارت جست‌وجو را از پالت ⌘K یا نوار نشانی وارد کنید";

  return (
    <div className="space-y-6">
      <PageHeader title="نتایج جست‌وجو" description={description} voiceClip="search" />

      {belowFloor ? (
        <EmptyState
          icon={SearchX}
          title="عبارت جست‌وجو کوتاه است"
          hint="عبارت باید دست‌کم ۲ نویسه باشد؛ این همان قرارداد صادقانهٔ جست‌وجوی سراسری است."
        />
      ) : state.status === "loading" ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-start gap-3 rounded-xl border p-3">
              <Skeleton className="size-9 rounded-lg" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-3/4" />
              </div>
            </div>
          ))}
        </div>
      ) : state.status === "error" ? (
        <EmptyState
          icon={SearchX}
          title="جست‌وجو در دسترس نبود"
          hint="خواندن نتایج واقعی ناموفق ماند — دوباره تلاش کنید."
          action={
            <Button variant="outline" size="sm" onClick={() => setReloadSeq((s) => s + 1)}>
              <RefreshCcw className="size-4" aria-hidden="true" />
              تلاش دوباره
            </Button>
          }
        />
      ) : state.data.results.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="نتیجه‌ای پیدا نشد"
          hint="در داده‌های واقعی شما نتیجه‌ای برای این عبارت پیدا نشد — عبارت دیگری را امتحان کنید."
        />
      ) : (
        <>
          {/* Wave #88/#89 — the SAME smart chips as the palette, as URL-native
              view filters: «همه» + one chip per family with real hits + «در متن»
              when body-only matches exist. Every count is a real returned
              count; in the body scope the family chips step aside (the body
              view crosses families by design). Each click writes the URL
              through the ONE shared builder — refresh-safe and shareable. */}
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="فیلترهای پیشنهادی نتایج"
          >
            <FilterChip
              label="همه"
              count={state.data.results.length}
              active={scope === "all" && activeFamily === null}
              onClick={() => setView(false, null)}
            />
            {scope === "all"
              ? state.data.suggestions
                  .filter((s) => s.kind === "family")
                  .map((s) => (
                    <FilterChip
                      key={`family-${s.type}`}
                      label={s.label}
                      count={s.count}
                      active={activeFamily === s.type}
                      onClick={() => setView(false, s.type as SearchType)}
                    />
                  ))
              : null}
            {state.data.bodyMatchCount > 0 ? (
              <FilterChip
                label={SEARCH_BODY_CHIP_LABEL}
                count={state.data.bodyMatchCount}
                active={scope === "body"}
                onClick={() => setView(true, null)}
              />
            ) : null}
          </div>

          {searchGroups.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="در این دید یافته‌ای نیست"
              hint={
                scope === "body"
                  ? "در متنِ داده‌های واقعی شما یافته‌ای برای این عبارت نبود — با «همه» نتایج کامل را ببینید."
                  : "برای این خانواده یافته‌ای نیست — با «همه» نتایج کامل را ببینید."
              }
            />
          ) : (
            searchGroups.map((group) => {
              const Icon = SEARCH_TYPE_ICONS[group.type];
              return (
                <section key={group.type} className="space-y-2" aria-label={group.label}>
                  <h2 className="text-sm font-semibold text-muted-foreground">{group.label}</h2>
                  <div className="space-y-2">
                    {group.hits.map((hit) => (
                      <Link
                        key={`${hit.type}-${hit.id}`}
                        href={hit.href}
                        className="group flex items-start gap-3 rounded-xl border p-3 transition-colors hover:bg-accent"
                      >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                          <Icon className="size-4 text-primary" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1 space-y-1">
                          <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                            <span className="min-w-0 flex-1 font-medium leading-6">
                              <Highlighted text={hit.title} q={q} />
                            </span>
                            {hit.subtitle ? (
                              <span className="text-xs text-muted-foreground">
                                <Highlighted text={hit.subtitle} q={q} />
                              </span>
                            ) : null}
                            {hit.matchField === "body" ? (
                              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">
                                {SEARCH_BODY_HIT_BADGE}
                              </span>
                            ) : null}
                          </span>
                          {/* The FULL real snippet — the reason this page exists
                              (the palette had to truncate it). Never fabricated. */}
                          {hit.snippet ? (
                            <span className="block text-sm leading-6 text-muted-foreground">
                              <Highlighted text={hit.snippet} q={q} />
                            </span>
                          ) : null}
                        </span>
                        <ArrowLeft
                          className="mt-1 size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                          aria-hidden="true"
                        />
                      </Link>
                    ))}
                  </div>
                </section>
              );
            })
          )}
        </>
      )}
    </div>
  );
}
