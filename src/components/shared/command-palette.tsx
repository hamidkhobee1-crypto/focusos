"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  FileText,
  FolderKanban,
  Lightbulb,
  ListChecks,
  Moon,
  PauseCircle,
  Route,
  Scale,
  Search,
  ShieldAlert,
  Sun,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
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
import {
  groupSearchHits,
  SEARCH_MIN_QUERY,
  type SearchHit,
  type SearchResponse,
  type SearchType,
} from "@/lib/search-contract";
import {
  COMMAND_PALETTE_EVENT,
  NAV_GROUPS,
} from "@/components/shared/nav-groups";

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

/** One real icon per search family — same map everywhere, testable via source pin. */
const SEARCH_TYPE_ICONS: Record<SearchType, LucideIcon> = {
  idea: Lightbulb,
  project: FolderKanban,
  task: ListChecks,
  risk: ShieldAlert,
  decision: Scale,
  evidence: FileText,
  attempt: Route,
  pause: PauseCircle,
  opportunity: TrendingUp,
  transaction: Wallet,
};

/**
 * Global quick-jump palette (decision #41): ⌘K / Ctrl+K anywhere.
 * - همهٔ صفحه‌ها در گروه‌های هم‌گام با نوار کناری
 * - جست‌وجوی سراسری واقعی (موج #۸۷): یک /api/search در ۱۰ خانوادهٔ دادهٔ
 *   واقعی کاربر — ایده، پروژه، وظیفه، ریسک، تصمیم، مدرک، تلاش راهبردی،
 *   توقف، فرصت و تراکنش — با لینک عمیق واقعیِ ساخته‌شده در سرور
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
  const [searchHits, setSearchHits] = React.useState<SearchHit[] | null>(null);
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
    setSearchHits(null);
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

  // Live REAL global search (wave #87): one /api/search call covers all ten
  // families — server builds the real deep links, the client only renders.
  React.useEffect(() => {
    const q = debouncedQuery.trim();
    if (!open || q.length < SEARCH_MIN_QUERY) return;
    let cancelled = false;
    const seq = ++searchSeq.current;
    api<SearchResponse>(`/api/search?q=${encodeURIComponent(q)}`)
      .then((data) => {
        if (!cancelled && seq === searchSeq.current) {
          setSearchHits(Array.isArray(data?.results) ? data.results : []);
        }
      })
      .catch(() => {
        if (!cancelled && seq === searchSeq.current) setSearchHits([]);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, open]);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  const q = query.trim();
  const searching = searchHits !== null;
  const searchGroups = React.useMemo(
    () => (searchHits ? groupSearchHits(searchHits) : []),
    [searchHits],
  );

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setQuery("");
          setSearchHits(null);
        }
      }}
      title="جستجوی سریع"
      description="جستجو و پرش سریع در FocusOS"
      className="sm:max-w-xl"
      // The REAL filtering already happened: server-side for the wave-#87
      // global search, locally (label.includes) for the page items. cmdk's
      // own value filter must never hide an authoritative result.
      shouldFilter={false}
    >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="جستجوی صفحه، ایده، وظیفه، ریسک و… (Ctrl+K)"
      />
      <CommandList className="max-h-[min(60vh,420px)] overflow-x-hidden">
        <CommandEmpty>
          {searching && searchHits.length === 0
            ? "در داده‌های واقعی شما نتیجه‌ای پیدا نشد — عبارت دیگری را امتحان کنید."
            : "نتیجه‌ای پیدا نشد — عبارت دیگری را امتحان کنید."}
        </CommandEmpty>

        {/* Real global search results (wave #87) — grouped by family, real deep links. */}
        {searchGroups.map((group) => {
          const Icon = SEARCH_TYPE_ICONS[group.type];
          return (
            <CommandGroup key={group.type} heading={group.label}>
              {group.hits.map((hit) => (
                <CommandItem
                  key={`${hit.type}-${hit.id}`}
                  value={`${group.label}-${hit.title}`}
                  onSelect={() => go(hit.href)}
                >
                  <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{hit.title}</span>
                  {hit.subtitle ? (
                    <span className="shrink-0 text-xs text-muted-foreground">{hit.subtitle}</span>
                  ) : null}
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
            {projects.slice(0, 6).map((p) => (
              <CommandItem
                key={p.id}
                value={`project-${p.title}`}
                onSelect={() => go(`/projects/${p.id}`)}
              >
                <FolderKanban className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{p.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {!searching && (recentIdeas.length > 0 || projects.length > 0) ? (
          <CommandSeparator />
        ) : null}

        {NAV_GROUPS.map((group) => {
          const items = group.items.filter((i) => !q || i.label.includes(q));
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
