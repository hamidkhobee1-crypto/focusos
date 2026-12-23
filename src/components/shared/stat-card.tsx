import type { LucideIcon } from "lucide-react";
import { Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type StatTone = "primary" | "accent" | "muted" | "destructive";

const toneClasses: Record<StatTone, string> = {
  primary: "bg-primary/10 text-primary",
  accent: "bg-accent/15 text-accent-foreground dark:text-accent",
  muted: "bg-muted text-muted-foreground",
  destructive: "bg-destructive/10 text-destructive",
};

/**
 * Wave 0.27.0-D — every KPI can carry its DEFINITION: the formula and the
 * data source it is computed from, shown in a keyboard-focusable tooltip.
 * The master requirement «هر شاخص داشبورد باید تعریف/فرمول/منبع داده داشته
 * باشد» is enforced structurally: a card without a definition still renders,
 * but the audit-facing pages (dashboard/reports) pin their key metrics to
 * pass one. The tooltip is Radix — hover AND keyboard focus — so the
 * definition is reachable without a mouse (a11y, not decoration).
 */
interface StatCardDefinition {
  /** How the number is computed, in plain Persian. */
  formula: string;
  /** Which tables/inputs the number comes from. */
  source?: string;
}

interface StatCardProps {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: LucideIcon;
  tone?: StatTone;
  definition?: StatCardDefinition;
}

export function StatCard({ label, value, hint, icon: Icon, tone = "primary", definition }: StatCardProps) {
  return (
    <Card className="transition-shadow duration-300 hover:shadow-md">
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0 space-y-1">
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            {label}
            {definition ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={`تعریف و منبع داده: ${label}`}
                    className="inline-flex shrink-0"
                  >
                    <Info className="size-3.5 opacity-70 transition-opacity hover:opacity-100 focus-visible:opacity-100" aria-hidden="true" />
                  </button>
                </TooltipTrigger>
                <TooltipContent className="max-w-64 bg-popover text-popover-foreground shadow-md">
                  <p className="text-xs leading-5">{definition.formula}</p>
                  {definition.source ? (
                    <p className="mt-1 text-xs leading-5 opacity-80">
                      منبع داده: {definition.source}
                    </p>
                  ) : null}
                </TooltipContent>
              </Tooltip>
            ) : null}
          </p>
          <p className="truncate text-xl font-bold sm:text-2xl">{value}</p>
          {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
        </div>
        {Icon ? (
          <div
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-lg transition-transform duration-300 group-hover:scale-105",
              toneClasses[tone]
            )}
          >
            <Icon className="size-5" aria-hidden="true" />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
