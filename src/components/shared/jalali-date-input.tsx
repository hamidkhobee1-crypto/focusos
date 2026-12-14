"use client";

/**
 * JalaliDateInput — decision #64: EVERY date in FocusOS is Shamsi (Jalali),
 * including the dates the user ENTERS. The native Gregorian pickers render
 * Gregorian calendars, so they are replaced everywhere by this component:
 * three accessible Jalali selects (year / month / day with real month
 * lengths and leap-year honesty) plus a calendar-neutral native time field
 * for local-mode usage.
 *
 * Wire contracts are intentionally UNCHANGED so every submit path keeps
 * working without touching validation:
 *  - mode="day"   ↔ «YYYY-MM-DD» Gregorian day string (what the old date
 *                   input produced) — decisions + finance.
 *  - mode="local" ↔ «YYYY-MM-DDTHH:mm» browser-local datetime string (what
 *                   the old datetime picker produced) — tasks, projects,
 *                   milestones, review deadlines.
 * The Jalali conversion happens only at the input edge (src/lib/jalali.ts).
 */

import * as React from "react";
import { X } from "lucide-react";
import {
  faDigitsStr,
  gregorianToJalali,
  jalaliMonthLength,
  jalaliToGregorian,
  JALALI_MONTHS_FA,
  toFaDigits,
  todayJalali,
} from "@/lib/jalali";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface JalaliDateInputProps {
  id?: string;
  /** «YYYY-MM-DD» (day) or «YYYY-MM-DDTHH:mm» (local) or "" when empty. */
  value: string;
  onChange: (value: string) => void;
  mode?: "day" | "local";
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

interface Parts {
  jy: number;
  jm: number; // 1..12
  jd: number; // 1..31
}

function pad2(n: number): string {
  return (n < 10 ? "0" : "") + String(n);
}

function parseValue(value: string, mode: "day" | "local"): {
  parts: Parts | null;
  time: string;
} {
  let datePart = "";
  let time = "";
  if (mode === "day") {
    datePart = value.trim();
  } else {
    const [d = "", t = ""] = value.trim().split("T");
    datePart = d;
    time = /^\d{2}:\d{2}$/.test(t) ? t : "";
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (!m) return { parts: null, time: time || "00:00" };
  const g = gregorianToJalali(Number(m[1]), Number(m[2]), Number(m[3]));
  return { parts: { jy: g.jy, jm: g.jm, jd: g.jd }, time: time || "00:00" };
}

function toWire(parts: Parts, mode: "day" | "local", time: string): string {
  const g = jalaliToGregorian(parts.jy, parts.jm, parts.jd);
  const day = `${g.gy}-${pad2(g.gm)}-${pad2(g.gd)}`;
  return mode === "day" ? day : `${day}T${time || "00:00"}`;
}

export function JalaliDateInput({
  id,
  value,
  onChange,
  mode = "day",
  disabled = false,
  ariaLabel = "تاریخ",
  className,
}: JalaliDateInputProps) {
  const { parts, time } = React.useMemo(() => parseValue(value, mode), [value, mode]);

  const currentJy = React.useMemo(() => todayJalali().jy, []);
  const years = React.useMemo(() => {
    const list: number[] = [];
    for (let y = currentJy - 10; y <= currentJy + 12; y += 1) list.push(y);
    return list;
  }, [currentJy]);

  const selectedYear = parts?.jy ?? 0;
  const selectedMonth = parts?.jm ?? 0;
  const monthLen =
    selectedMonth > 0 ? jalaliMonthLength(selectedYear || currentJy, selectedMonth) : 31;
  const selectedDay = parts?.jd ?? 0;

  const emit = (next: Parts | null, nextTime?: string) => {
    if (!next) {
      onChange("");
      return;
    }
    onChange(toWire(next, mode, nextTime ?? time));
  };

  // Guard: when the month shrinks, an impossible day clamps honestly
  // (never emits an invalid combination — same UX as a real calendar).
  const changeMonth = (jm: number) => {
    const jy = selectedYear || currentJy;
    const len = jalaliMonthLength(jy, jm);
    const jd = selectedDay > 0 ? Math.min(selectedDay, len) : 1;
    emit({ jy, jm, jd });
  };
  const changeYear = (jy: number) => {
    const jm = selectedMonth || 1;
    const len = jalaliMonthLength(jy, jm);
    const jd = selectedDay > 0 ? Math.min(selectedDay, len) : 1;
    emit({ jy, jm, jd });
  };

  const triggerClass = "h-10 flex-1 min-w-0";

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className ?? ""}`} dir="rtl">
      <Select
        value={selectedYear > 0 ? String(selectedYear) : undefined}
        onValueChange={(v) => changeYear(Number(v))}
        disabled={disabled}
      >
        <SelectTrigger id={id} aria-label={`${ariaLabel} — سال جلالی`} className={`${triggerClass} w-[7.5rem]`}>
          <SelectValue placeholder="سال" />
        </SelectTrigger>
        <SelectContent>
          {years.map((y) => (
            <SelectItem key={y} value={String(y)}>
              {toFaDigits(y)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={selectedMonth > 0 ? String(selectedMonth) : undefined}
        onValueChange={(v) => changeMonth(Number(v))}
        disabled={disabled}
      >
        <SelectTrigger aria-label={`${ariaLabel} — ماه جلالی`} className={`${triggerClass} w-[8.5rem]`}>
          <SelectValue placeholder="ماه" />
        </SelectTrigger>
        <SelectContent>
          {JALALI_MONTHS_FA.map((name, i) => (
            <SelectItem key={name} value={String(i + 1)}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={selectedDay > 0 ? String(selectedDay) : undefined}
        onValueChange={(v) => {
          if (!selectedYear || !selectedMonth) return;
          emit({ jy: selectedYear, jm: selectedMonth, jd: Number(v) });
        }}
        disabled={disabled || !selectedYear || !selectedMonth}
      >
        <SelectTrigger aria-label={`${ariaLabel} — روز`} className={`${triggerClass} w-[6.5rem]`}>
          <SelectValue placeholder="روز" />
        </SelectTrigger>
        <SelectContent>
          {Array.from({ length: monthLen }, (_, i) => i + 1).map((d) => (
            <SelectItem key={d} value={String(d)}>
              {faDigitsStr(pad2(d))}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {mode === "local" ? (
        <Input
          type="time"
          aria-label={`${ariaLabel} — ساعت`}
          className="h-10 w-[7rem] flex-none"
          value={time}
          disabled={disabled || !parts}
          onChange={(e) => {
            const t = /^\d{2}:\d{2}$/.test(e.target.value) ? e.target.value : "00:00";
            if (parts) emit(parts, t);
          }}
        />
      ) : null}

      {value ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-10 flex-none gap-1 px-2 text-muted-foreground"
          disabled={disabled}
          onClick={() => onChange("")}
          aria-label="پاک‌کردن تاریخ"
        >
          <X className="size-4" aria-hidden="true" />
          پاک‌کردن
        </Button>
      ) : null}
    </div>
  );
}
