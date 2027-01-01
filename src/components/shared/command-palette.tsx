"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FolderKanban, Lightbulb, Moon, Search, Sun } from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/components/shared/theme-provider";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { api } from "@/components/shared/api-client";
import type { Idea, Project, ProjectsListResponse } from "@/components/shared/api-types";
import { formatFa } from "@/components/shared/format";
import { Highlighted } from "@/components/shared/search-highlight";
import { FilterChip } from "@/components/shared/search-chips";
import { SEARCH_TYPE_ICONS } from "@/components/shared/search-type-icons";
import {
  groupSearchHits,
  searchPageHref,
  SEARCH_MIN_QUERY,
  type SearchFilterSuggestion,
  type SearchHit,
  type SearchResponse,
  type SearchType,
} from "@/lib/search-contract";
import {
  COMMAND_PALETTE_EVENT,
  NAV_GROUPS,
} from "@/components/shared/nav-groups";

/**
 * Wave 0.41.0 — the «پروژه‌های من» seed list shows at most PROJECT_SEED_COUNT
 * projects. The FULL /api/projects list stays in state and the slice happens
 * only at render time, so a cut is never silent: when more projects exist, an
 * explicit disclosure item names the real remaining count and jumps to
 * /projects (the disclosed-slice contract: failure card 0.39.0, assistant
 * chips 0.40.0, command palette 0.41.0). With ≤ seed count no disclosure
 * renders — no empty promises; the count is derived from the same state the
 * fetch fills, so a failed fetch can never fake one.
 */
const PROJECT_SEED_COUNT = 6;

/** Header trigger — dispatches the global open event (kept decoupled on purpose). */
export function CommandPaletteTrigger() {
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => window.dispatchEvent(new CustomEvent(COMMAND_PALETTE_EVENT))}
      aria-label="جستجوی سریع (Ctrl+K)"
      title="جستجوی سریع (Ctrl+K)"
    >
      <Search className="size-5" aria-hidden="true" />
    </Button>
  );
}

/**
 * The one-real-icon-per-family map now lives in its own shared module
 * (wave #89) — the dedicated results page renders the exact same icons.
 * The <mark> highlighter (search-highlight) and the FilterChip
 * (search-chips) also moved to shared modules (wave #89) — one
 * implementation for the palette AND the dedicated results page.
 */

/**
 * The active view filter over the ALREADY-authoritative server results.
 * Wave #89 — family-only: the «در متن» scope moved to the dedicated results
 * page (the chip redirects there), so the palette never narrows by body.
 */
type ActiveFilter = { kind: "family"; type: SearchType } | null;

/** The one search result set the palette currently renders (with its own q). */
interface PaletteSearch {
  q: string;
  hits: SearchHit[];
  suggestions: SearchFilterSuggestion[];
  bodyMatchCount: number;
}

/**
 * Global quick-jump palette (decision #41): ⌘K / Ctrl+K anywhere.
 * - همهٔ صفحه‌ها در گروه‌های هم‌گام با نوار کناری
 * - جست‌وجوی سراسری واقعی (موج #۸۷): یک /api/search در ۱۰ خانوادهٔ دادهٔ
 *   واقعی کاربر — ایده، پروژه، وظیفه، ریسک، تصمیم، مدرک، تلاش راهبردی،
 *   توقف، فرصت و تراکنش — با لینک عمیق واقعیِ ساخته‌شده در سرور
 * - موج #۸۸: فیلترهای پیشنهادی هوشمند روی نتایج (چیپ‌های واقعیِ ساخته‌شده
 *   در سرور + «همه» و «در متن») و هایلایتِ عبارت جست‌وجو در عنوان، زیرعنوان
 *   و گزیدهٔ متنِ واقعیِ خانواده‌ها (وظایف، ایده‌ها و بقیه)
 * - موج #۸۹: چیپ «در متن» به صفحهٔ اختصاصی نتایج (/search?…&in=body)
 *   ریدایرکت می‌شود — فضای کامل برای گزیده‌ها و هایلایت؛ چیپ‌های خانواده
 *   همچنان دیدِ همین پالت را تنگ می‌کنند
 * - اقدام سریع: تغییر تم
 */
export function CommandPalette() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const debouncedQuery = useDebouncedValue(query, 250);
  const [recentIdeas, setRecentIdeas] = React.useState<Idea[]>([]);
  const [projects, setProjects] = React.useState<Project[]>([]);
  const [search, setSearch] = React.useState<PaletteSearch | null>(null);
  const [activeFilter, setActiveFilter] = React.useState<ActiveFilter>(null);
  const searchSeq = React.useRef(0);

  const toggleTheme = () => {
    setTheme(resolvedTheme === "dark" ? "LIGHT" : "DARK");
    setOpen(false);
  };

  // Global shortcuts: ⌘K / Ctrl+K toggle + custom open event.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    const onOpenEvent = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(COMMAND_PALETTE_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(COMMAND_PALETTE_EVENT, onOpenEvent);
    };
  }, []);

  // On every open: seed with the 5 newest ideas + the project list.
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const seq = ++searchSeq.current;
    setSearch(null);
    api<{ ideas: Idea[] }>("/api/ideas?page=1&pageSize=5")
      .then((data) => {
        if (!cancelled && seq === searchSeq.current) {
          setRecentIdeas(Array.isArray(data?.ideas) ? data.ideas : []);
        }
      })
      .catch(() => {
        // Palette stays usable without the ideas group.
      });
    api<ProjectsListResponse>("/api/projects")
      .then((data) => {
        if (!cancelled && seq === searchSeq.current) {
          setProjects(Array.isArray(data?.projects) ? data.projects : []);
        }
      })
      .catch(() => {
        // Palette stays usable without the projects group.
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Live REAL global search (wave #87/#88): one /api/search call covers all
  // ten families — the server builds the real deep links, the match fields,
  // the in-text snippets AND the smart suggested filters; the client only
  // renders. A query below the honest floor returns to the seed lists —
  // stale authoritative results must never linger.
  React.useEffect(() => {
    const q = debouncedQuery.trim();
    if (!open) return;
    if (q.length < SEARCH_MIN_QUERY) {
      setSearch(null);
      setActiveFilter(null);
      return;
    }
    let cancelled = false;
    const seq = ++searchSeq.current;
    // Filters are a per-result-set view choice — a new query resets them.
    setActiveFilter(null);
    api<SearchResponse>(`/api/search?q=${encodeURIComponent(q)}`)
      .then((data) => {
        if (!cancelled && seq === searchSeq.current) {
          setSearch({
            q,
            hits: Array.isArray(data?.results) ? data.results : [],
            suggestions: Array.isArray(data?.suggestions) ? data.suggestions : [],
            bodyMatchCount:
              typeof data?.bodyMatchCount === "number" ? data.bodyMatchCount : 0,
          });
        }
      })
      .catch(() => {
        if (!cancelled && seq === searchSeq.current) {
          setSearch({ q, hits: [], suggestions: [], bodyMatchCount: 0 });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, open]);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  const searching = search !== null;
  const searchHits = search?.hits ?? null;
  const searchedQ = search?.q ?? "";

  // The family chips narrow the VIEW over the already-authoritative server
  // results — nothing is re-filtered or hidden behind cmdk; every hit stays
  // real. The body scope lives on the dedicated results page (wave #89).
  const visibleHits = React.useMemo(() => {
    if (!search) return null;
    if (!activeFilter) return search.hits;
    return search.hits.filter((h) => h.type === activeFilter.type);
  }, [search, activeFilter]);

  const searchGroups = React.useMemo(
    () => (visibleHits ? groupSearchHits(visibleHits) : []),
    [visibleHits],
  );

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setQuery("");
          setSearch(null);
          setActiveFilter(null);
        }
      }}
      title="جستجوی سریع"
      description="جستجو و پرش سریع در FocusOS"
      className="sm:max-w-xl"
      // The REAL filtering already happened: server-side for the wave-#87/#88
      // global search, locally (label.includes) for the page items. cmdk's
      // own value filter must never hide an authoritative result — the wave-#88
      // chips are an explicit USER choice over the visible view, not a filter.
      shouldFilter={false}
    >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="جستجوی صفحه، ایده، وظیفه، ریسک و… (Ctrl+K)"
      />

      {/* Wave #88/#89 — the smart suggested filters, server-derived from the
          REAL result counts: «همه» + one chip per family with real hits +
          the «در متن» chip when body-only matches exist. Family chips narrow
          this view; the «در متن» chip REDIRECTS to the dedicated results
          page /search?q=…&in=body where the snippets get full room (and the
          page's own chips take the view over from there). */}
      {search && search.hits.length > 0 ? (
        <div
          className="flex flex-wrap gap-1.5 border-b px-3 py-2"
          role="group"
          aria-label="فیلترهای پیشنهادی نتایج"
        >
          <FilterChip
            label="همه"
            count={search.hits.length}
            active={activeFilter === null}
            onClick={() => setActiveFilter(null)}
          />
          {search.suggestions.map((s) =>
            s.kind === "body" ? (
              <FilterChip
                key="body"
                label={s.label}
                count={s.count}
                active={false}
                navigates
                onClick={() => go(searchPageHref(search.q, true))}
              />
            ) : (
              <FilterChip
                key={`family-${s.type}`}
                label={s.label}
                count={s.count}
                active={activeFilter?.kind === "family" && activeFilter.type === s.type}
                onClick={() => setActiveFilter({ kind: "family", type: s.type as SearchType })}
              />
            ),
          )}
        </div>
      ) : null}

      <CommandList className="max-h-[min(60vh,420px)] overflow-x-hidden">
        <CommandEmpty>
          {searching && searchHits && searchHits.length === 0
            ? "در داده‌های واقعی شما نتیجه‌ای پیدا نشد — عبارت دیگری را امتحان کنید."
            : "نتیجه‌ای پیدا نشد — عبارت دیگری را امتحان کنید."}
        </CommandEmpty>

        {/* Real global search results (waves #87/#88) — grouped by family,
            real deep links, real in-text snippets with the query highlighted. */}
        {searchGroups.map((group) => {
          const Icon = SEARCH_TYPE_ICONS[group.type];
          return (
            <CommandGroup key={group.type} heading={group.label}>
              {group.hits.map((hit) => (
                <CommandItem
                  key={`${hit.type}-${hit.id}`}
                  value={`${group.label}-${hit.title}`}
                  onSelect={() => go(hit.href)}
                  className="items-start gap-2 py-2"
                >
                  <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate">
                        <Highlighted text={hit.title} q={searchedQ} />
                      </span>
                      {hit.subtitle ? (
                        <span className="shrink-0 text-xs text-muted-foreground">
                          <Highlighted text={hit.subtitle} q={searchedQ} />
                        </span>
                      ) : null}
                    </div>
                    {hit.snippet ? (
                      <div className="mt-0.5 truncate text-xs text-muted-foreground">
                        <Highlighted text={hit.snippet} q={searchedQ} />
                      </div>
                    ) : null}
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          );
        })}
        {searchGroups.length > 0 ? <CommandSeparator /> : null}

        {/* Recent seed lists — only while NOT searching (the search groups take over). */}
        {!searching && recentIdeas.length > 0 ? (
          <CommandGroup heading="ایده‌های من">
            {recentIdeas.map((idea) => (
              <CommandItem
                key={idea.id}
                value={`idea-${idea.title}`}
                onSelect={() => go(`/ideas?q=${encodeURIComponent(idea.title)}`)}
              >
                <Lightbulb className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{idea.title}</span>
                {idea.category ? (
                  <span className="shrink-0 text-xs text-muted-foreground">{idea.category}</span>
                ) : null}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {!searching && projects.length > 0 ? (
          <CommandGroup heading="پروژه‌های من">
            {projects.slice(0, PROJECT_SEED_COUNT).map((p) => (
              <CommandItem
                key={p.id}
                value={`project-${p.title}`}
                onSelect={() => go(`/projects/${p.id}`)}
              >
                <FolderKanban className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{p.title}</span>
              </CommandItem>
            ))}
            {projects.length > PROJECT_SEED_COUNT ? (
              <CommandItem
                value="project-full-list-disclosure"
                onSelect={() => go("/projects")}
                className="text-muted-foreground"
              >
                <FolderKanban className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">
                  و {formatFa(projects.length - PROJECT_SEED_COUNT)} پروژهٔ دیگر — این‌جا فقط {formatFa(PROJECT_SEED_COUNT)} پروژهٔ اخیر است؛ فهرست کامل در «پروژه‌ها»
                </span>
              </CommandItem>
            ) : null}
          </CommandGroup>
        ) : null}

        {!searching && (recentIdeas.length > 0 || projects.length > 0) ? (
          <CommandSeparator />
        ) : null}

        {NAV_GROUPS.map((group) => {
          const items = group.items.filter((i) => !query.trim() || i.label.includes(query.trim()));
          if (items.length === 0) return null;
          return (
            <CommandGroup key={group.key} heading={group.label}>
              {items.map((item) => {
                const Icon = item.icon;
                return (
                  <CommandItem key={item.href} value={item.label} onSelect={() => go(item.href)}>
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          );
        })}

        <CommandSeparator />
        <CommandGroup heading="اقدام سریع">
          <CommandItem value="تغییر تم روشن و تاریک" onSelect={toggleTheme}>
            {resolvedTheme === "dark" ? (
              <Sun className="size-4 shrink-0" aria-hidden="true" />
            ) : (
              <Moon className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span className="min-w-0 flex-1 truncate">
              {resolvedTheme === "dark" ? "تغییر به حالت روشن" : "تغییر به حالت تاریک"}
            </span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
