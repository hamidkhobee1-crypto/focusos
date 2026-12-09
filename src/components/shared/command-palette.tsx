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
import {
  COMMAND_PALETTE_EVENT,
  GROUP_TONES,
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

/**
 * Global quick-jump palette (decision #41): ⌘K / Ctrl+K anywhere.
 * - همهٔ صفحه‌ها در شش گروه رنگی (هم‌گام با نوار کناری)
 * - جستجوی زندهٔ ایده‌ها (سرچ سرور با ?q=) و پروژه‌ها
 * - اقدام سریع: تغییر تم
 */
export function CommandPalette() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const debouncedQuery = useDebouncedValue(query, 250);
  const [recentIdeas, setRecentIdeas] = React.useState<Idea[]>([]);
  const [ideaHits, setIdeaHits] = React.useState<Idea[] | null>(null);
  const [projects, setProjects] = React.useState<Project[]>([]);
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
    setIdeaHits(null);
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

  // Live server-side idea search as the query grows.
  React.useEffect(() => {
    const q = debouncedQuery.trim();
    if (!open || q.length < 2) return;
    let cancelled = false;
    const seq = ++searchSeq.current;
    api<{ ideas: Idea[] }>(
      `/api/ideas?q=${encodeURIComponent(q)}&page=1&pageSize=8`
    )
      .then((data) => {
        if (!cancelled && seq === searchSeq.current) {
          setIdeaHits(Array.isArray(data?.ideas) ? data.ideas : []);
        }
      })
      .catch(() => {
        if (!cancelled && seq === searchSeq.current) setIdeaHits([]);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, open]);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  const ideasShown = ideaHits ?? recentIdeas;
  const q = query.trim();

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setQuery("");
          setIdeaHits(null);
        }
      }}
      title="جستجوی سریع"
      description="جستجو و پرش سریع در FocusOS"
      className="sm:max-w-xl"
    >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="جستجوی صفحه، ایده یا پروژه… (Ctrl+K)"
      />
      <CommandList className="max-h-[min(60vh,420px)] overflow-x-hidden">
        <CommandEmpty>نتیجه‌ای پیدا نشد — عبارت دیگری را امتحان کنید.</CommandEmpty>

        {ideasShown.length > 0 ? (
          <CommandGroup heading="ایده‌های من">
            {ideasShown.map((idea) => (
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

        {projects.length > 0 ? (
          <CommandGroup heading="پروژه‌های من">
            {projects.slice(0, 6).map((p) => (
              <CommandItem
                key={p.id}
                value={`project-${p.title}`}
                onSelect={() => go("/projects")}
              >
                <FolderKanban className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{p.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {ideasShown.length > 0 || projects.length > 0 ? <CommandSeparator /> : null}

        {NAV_GROUPS.map((group) => {
          const tone = GROUP_TONES[group.tone] ?? GROUP_TONES.primary;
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
                    <span className={`size-1.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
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
