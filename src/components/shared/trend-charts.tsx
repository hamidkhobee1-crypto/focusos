"use client";

/**
 * Professional trend charts (decision #40) — the shared recharts layer for
 * گزارش‌ها، داشبورد و دستیار. Every series comes from /api/reports/trends and
 * is the user's OWN recorded data: zero days/weeks render as honest zero
 * bars, never a fabricated curve. RTL-aware via the shared Vazirmatn font
 * and the shadcn chart theming (muted grid, semantic primary/accent colors).
 */

import * as React from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";

export interface TrendsDto {
  focusDaily: { key: string; label: string; minutes: number }[];
  financeWeekly: { key: string; label: string; income: number; expense: number }[];
  taskWeekly: { key: string; label: string; count: number }[];
  scoreBuckets: { bucket: string; count: number }[];
}

const focusConfig = {
  minutes: { label: "دقیقهٔ تمرکز", color: "var(--chart-1)" },
} satisfies ChartConfig;

const financeConfig = {
  income: { label: "درآمد ثبت‌شده", color: "var(--chart-2)" },
  expense: { label: "هزینهٔ واقعی", color: "var(--chart-5)" },
} satisfies ChartConfig;

const taskConfig = {
  count: { label: "وظیفهٔ تکمیل‌شده", color: "var(--chart-3)" },
} satisfies ChartConfig;

/** Shorten axis labels — keep the last token (weekday or week number). */
function axisTick(label: string): string {
  const parts = label.split(" ").filter(Boolean);
  return parts.slice(-1).join(" ");
}

/** 14-day focus minutes — smooth area, honest zero for empty days. */
export function FocusTrendChart({ data }: { data: TrendsDto["focusDaily"] }) {
  const chartData = data.map((d) => ({ ...d, minutes: d.minutes }));
  return (
    <ChartContainer config={focusConfig} className="h-56 w-full">
      <AreaChart data={chartData} margin={{ top: 8, left: 4, right: 4, bottom: 0 }}>
        <defs>
          <linearGradient id="focusFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.35} />
            <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis
          dataKey="label"
          tickFormatter={axisTick}
          tickLine={false}
          axisLine={false}
          minTickGap={18}
        />
        <YAxis width={34} tickLine={false} axisLine={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Area
          type="monotone"
          dataKey="minutes"
          stroke="var(--chart-1)"
          strokeWidth={2}
          fill="url(#focusFill)"
        />
      </AreaChart>
    </ChartContainer>
  );
}

/** 8-week completed income vs real expense — paired bars. */
export function FinanceTrendChart({ data }: { data: TrendsDto["financeWeekly"] }) {
  return (
    <ChartContainer config={financeConfig} className="h-56 w-full">
      <BarChart data={data} margin={{ top: 8, left: 4, right: 4, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis
          dataKey="label"
          tickFormatter={axisTick}
          tickLine={false}
          axisLine={false}
          minTickGap={16}
        />
        <YAxis width={38} tickLine={false} axisLine={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="income" fill="var(--color-income)" radius={4} />
        <Bar dataKey="expense" fill="var(--color-expense)" radius={4} />
      </BarChart>
    </ChartContainer>
  );
}

/** 6-week completed tasks — single series bars. */
export function TaskWeeklyChart({ data }: { data: TrendsDto["taskWeekly"] }) {
  return (
    <ChartContainer config={taskConfig} className="h-48 w-full">
      <BarChart data={data} margin={{ top: 8, left: 4, right: 4, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis
          dataKey="label"
          tickFormatter={axisTick}
          tickLine={false}
          axisLine={false}
          minTickGap={16}
        />
        <YAxis width={30} tickLine={false} axisLine={false} allowDecimals={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="count" fill="var(--color-count)" radius={4} />
      </BarChart>
    </ChartContainer>
  );
}
