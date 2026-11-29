"use client";

import * as React from "react";
import { useTheme } from "@/components/shared/theme-provider";
import { VoiceGuide } from "@/components/shared/voice-guide";
import {
  DatabaseBackup,
  DownloadCloud,
  KeyRound,
  Loader2,
  Palette,
  Save,
  Check,
  Settings2,
  Timer,
  UserRound,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/components/shared/api-client";
import { useSettings } from "@/components/shared/settings-context";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { currencyLabel, formatDateFa, formatFa } from "@/components/shared/format";
import { cn } from "@/lib/utils";
import { THEME_PRESETS, isThemeValue, type ThemeValue } from "@/lib/theme";
import type { BackupRecord } from "@/components/shared/api-types";

const TIMEZONES = [
  "Asia/Tehran",
  "UTC",
  "Europe/Berlin",
  "Europe/London",
  "Asia/Dubai",
  "Asia/Istanbul",
  "America/New_York",
  "America/Los_Angeles",
] as const;

const CURRENCIES = ["IRR", "USD", "EUR"] as const;

async function downloadBlob(res: Response, fallbackName: string) {
  const blob = await res.blob();
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^";]+)"?/.exec(disposition);
  const name = match?.[1] ?? fallbackName;
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

function restoreSummary(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const entries = Object.entries(data as Record<string, unknown>)
    .filter(([, v]) => typeof v === "number")
    .slice(0, 5)
    .map(([k, v]) => `${k}: ${formatFa(v as number)}`);
  return entries.join(" — ");
}

export default function SettingsPage() {
  const { user, settings, loading, refresh } = useSettings();
  const { resolvedTheme, setTheme, theme: appliedTheme } = useTheme();

  const [name, setName] = React.useState("");
  const [nameBusy, setNameBusy] = React.useState(false);
  const [themeValue, setThemeValue] = React.useState<ThemeValue>("SYSTEM");
  const [timezone, setTimezone] = React.useState("Asia/Tehran");
  const [tzBusy, setTzBusy] = React.useState(false);
  const [capacity, setCapacity] = React.useState("180");
  const [capacityBusy, setCapacityBusy] = React.useState(false);
  const [currency, setCurrency] = React.useState("IRR");
  const [currencyBusy, setCurrencyBusy] = React.useState(false);

  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [pwBusy, setPwBusy] = React.useState(false);

  const [csvEntity, setCsvEntity] = React.useState("tasks");
  const [downloadBusy, setDownloadBusy] = React.useState(false);
  const [restoreParsed, setRestoreParsed] = React.useState<unknown>(null);
  const [restoreOpen, setRestoreOpen] = React.useState(false);
  const [restoreBusy, setRestoreBusy] = React.useState(false);
  const [backups, setBackups] = React.useState<BackupRecord[]>([]);
  const [backupsLoading, setBackupsLoading] = React.useState(true);

  React.useEffect(() => {
    if (user) setName(user.name);
  }, [user]);

  React.useEffect(() => {
    if (settings) {
      const normalized = settings.theme.toUpperCase();
      const valid = isThemeValue(normalized) ? normalized : "SYSTEM";
      setThemeValue(valid);
      // Adopt the server value only when it differs from what is already
      // applied — avoids a redundant PATCH (and audit row) on every visit.
      if (valid !== appliedTheme) setTheme(valid);
      setTimezone(settings.timezone);
      setCapacity(String(settings.dailyCapacityMinutes));
      setCurrency(settings.currency);
    }
  }, [settings]);

  const loadBackups = React.useCallback(async () => {
    setBackupsLoading(true);
    try {
      const data = await api<{ backups: BackupRecord[] }>("/api/backups");
      setBackups(Array.isArray(data?.backups) ? data.backups : []);
    } catch {
      setBackups([]);
    } finally {
      setBackupsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  const saveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("نام نمی‌تواند خالی باشد.");
      return;
    }
    setNameBusy(true);
    try {
      await api<unknown>("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({ name: name.trim() }),
      });
      toast.success("پروفایل ذخیره شد");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setNameBusy(false);
    }
  };

  const changeTheme = (value: ThemeValue) => {
    setThemeValue(value);
    setTheme(value); // provider applies instantly, persists locally + server
  };

  const saveTimezone = async () => {
    setTzBusy(true);
    try {
      await api<unknown>("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({ timezone }),
      });
      toast.success("منطقه زمانی ذخیره شد");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setTzBusy(false);
    }
  };

  const saveCapacity = async () => {
    const value = Number(capacity);
    if (!Number.isFinite(value) || value < 15 || value > 720) {
      toast.error("ظرفیت روزانه باید بین ۱۵ تا ۷۲۰ دقیقه باشد.");
      return;
    }
    setCapacityBusy(true);
    try {
      await api<unknown>("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({ dailyCapacityMinutes: Math.round(value) }),
      });
      toast.success("ظرفیت روزانه ذخیره شد");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setCapacityBusy(false);
    }
  };

  const saveCurrency = async () => {
    setCurrencyBusy(true);
    try {
      await api<unknown>("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({ currency }),
      });
      toast.success("ارز ذخیره شد");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setCurrencyBusy(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      toast.error("گذرواژه فعلی را وارد کنید.");
      return;
    }
    if (newPassword.length < 10 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      toast.error("گذرواژه جدید باید حداقل ۱۰ نویسه و شامل حرف و رقم باشد.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("تکرار گذرواژه مطابقت ندارد.");
      return;
    }
    setPwBusy(true);
    try {
      await api("/api/auth/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      toast.success("گذرواژه تغییر کرد");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setPwBusy(false);
    }
  };

  const exportBackup = async (format: "json" | "csv") => {
    setDownloadBusy(true);
    try {
      const url =
        format === "json"
          ? "/api/backups/export?format=json"
          : `/api/backups/export?format=csv&entity=${csvEntity}`;
      const res = await fetch(url);
      if (!res.ok) {
        toast.error("دریافت پشتیبان ناموفق بود");
        return;
      }
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadBlob(res, format === "json" ? `focusos-backup-${stamp}.json` : `focusos-${csvEntity}-${stamp}.csv`);
      toast.success("فایل پشتیبان دانلود شد");
      await loadBackups();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setDownloadBusy(false);
    }
  };

  const onRestoreFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      setRestoreParsed(parsed);
      setRestoreOpen(true);
    } catch {
      toast.error("فایل انتخاب‌شده JSON معتبر نیست.");
    }
  };

  const restore = async () => {
    if (restoreParsed === null) return;
    setRestoreBusy(true);
    try {
      const res = await api<Record<string, unknown>>("/api/backups/restore", {
        method: "POST",
        body: JSON.stringify({ data: restoreParsed }),
      });
      const summary = restoreSummary(res);
      toast.success(summary ? `بازیابی انجام شد (${summary})` : "بازیابی انجام شد");
      setRestoreParsed(null);
      await loadBackups();
    } finally {
      setRestoreBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-40" />
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-40 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">تنظیمات</h1>
          <p className="text-sm text-muted-foreground">پروفایل، ظاهر، منطقه زمانی، امنیت و پشتیبان‌گیری.</p>
        </div>
        <VoiceGuide clip="settings" />
      </div>

      {/* Profile */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <UserRound className="size-4" aria-hidden="true" />
            پروفایل
          </CardTitle>
          <CardDescription>{user?.email ?? ""}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveName} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="settings-name">نام</Label>
              <Input
                id="settings-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={nameBusy} className="h-11">
              {nameBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
              ذخیره
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Appearance */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Palette className="size-4" aria-hidden="true" />
            ظاهر
          </CardTitle>
          <CardDescription>حالت نمایش رابط کاربری.</CardDescription>
        </CardHeader>
        <CardContent>
          <div
            role="radiogroup"
            aria-label="انتخاب تم رنگی"
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"
          >
            {THEME_PRESETS.map((preset) => {
              const active = themeValue === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => changeTheme(preset.value)}
                  className={cn(
                    "flex flex-col gap-2 rounded-xl border p-3 text-right transition-all hover:shadow-sm focus-visible:outline-2 focus-visible:outline-ring",
                    active ? "border-primary ring-2 ring-primary/30" : "hover:border-primary/40"
                  )}
                >
                  <span
                    className="flex h-16 overflow-hidden rounded-lg border border-black/10"
                    style={{ backgroundColor: preset.swatch[0] }}
                    aria-hidden="true"
                  >
                    <span className="w-5 shrink-0" style={{ backgroundColor: preset.swatch[1] }} />
                    <span className="flex flex-1 flex-col justify-center gap-1.5 px-2">
                      <span className="h-2 w-3/4 rounded-full" style={{ backgroundColor: preset.swatch[1] }} />
                      <span className="h-2 w-1/2 rounded-full" style={{ backgroundColor: preset.swatch[2] }} />
                      <span className="h-2 w-2/3 rounded-full bg-black/10" />
                    </span>
                  </span>
                  <span className="flex items-start justify-between gap-1">
                    <span>
                      <span className="block text-sm font-medium leading-tight">
                        {preset.label}
                        {preset.value === "SYSTEM" && active && resolvedTheme
                          ? ` (فعلی: ${resolvedTheme === "dark" ? "تاریک" : "روشن"})`
                          : ""}
                      </span>
                      <span className="block text-xs text-muted-foreground">{preset.description}</span>
                    </span>
                    {active ? (
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            تم انتخابی بلافاصله اعمال می‌شود و در حساب شما ذخیره می‌گردد؛ «سیستم» با حالت روشن/تاریک دستگاه هماهنگ می‌ماند.
          </p>
        </CardContent>
      </Card>

      {/* Timezone */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Settings2 className="size-4" aria-hidden="true" />
            منطقه زمانی
          </CardTitle>
          <CardDescription>مبنای محاسبه‌ی روز، ظرفیت و گزارش‌ها.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-2">
            <Label htmlFor="settings-timezone">منطقه زمانی</Label>
            <Select value={timezone} onValueChange={setTimezone}>
              <SelectTrigger id="settings-timezone" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TIMEZONES.map((tz) => (
                  <SelectItem key={tz} value={tz}>
                    {tz}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => void saveTimezone()} disabled={tzBusy} className="h-11">
            {tzBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
            ذخیره
          </Button>
        </CardContent>
      </Card>

      {/* Daily capacity */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Timer className="size-4" aria-hidden="true" />
            ظرفیت روزانه
          </CardTitle>
          <CardDescription>سقف واقع‌بینانه‌ی دقیقه‌های اجرای روزانه (۱۵ تا ۷۲۰).</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-2">
            <Label htmlFor="settings-capacity">دقیقه در روز</Label>
            <Input
              id="settings-capacity"
              type="number"
              min={15}
              max={720}
              step={5}
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </div>
          <Button onClick={() => void saveCapacity()} disabled={capacityBusy} className="h-11">
            {capacityBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
            ذخیره
          </Button>
        </CardContent>
      </Card>

      {/* Currency */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Wallet className="size-4" aria-hidden="true" />
            ارز
          </CardTitle>
          <CardDescription>واحد نمایش مبالغ در گزارش‌های مالی.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-2">
            <Label htmlFor="settings-currency">ارز</Label>
            <Select value={currency} onValueChange={setCurrency}>
              <SelectTrigger id="settings-currency" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CURRENCIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c} — {currencyLabel(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => void saveCurrency()} disabled={currencyBusy} className="h-11">
            {currencyBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
            ذخیره
          </Button>
        </CardContent>
      </Card>

      {/* Password */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="size-4" aria-hidden="true" />
            گذرواژه
          </CardTitle>
          <CardDescription>گذرواژه باید حداقل ۱۰ نویسه و شامل حرف و رقم باشد.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={changePassword} className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="pw-current">گذرواژه فعلی</Label>
              <Input
                id="pw-current"
                type="password"
                dir="ltr"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pw-new">گذرواژه جدید</Label>
              <Input
                id="pw-new"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pw-confirm">تکرار گذرواژه جدید</Label>
              <Input
                id="pw-confirm"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>
            <div className="sm:col-span-3">
              <Button type="submit" disabled={pwBusy} className="h-11">
                {pwBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <KeyRound className="size-4" aria-hidden="true" />}
                تغییر گذرواژه
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Backups */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <DatabaseBackup className="size-4" aria-hidden="true" />
            پشتیبان‌گیری
          </CardTitle>
          <CardDescription>داده‌ی شما مال شماست؛ خروجی بگیرید یا پشتیبان قبلی را بازیابی کنید.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-wrap items-end gap-3">
            <Button onClick={() => void exportBackup("json")} disabled={downloadBusy} className="h-11">
              {downloadBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <DownloadCloud className="size-4" aria-hidden="true" />}
              دریافت پشتیبان JSON
            </Button>
            <div className="space-y-2">
              <Label htmlFor="backup-csv-entity">موجودیت CSV</Label>
              <Select value={csvEntity} onValueChange={setCsvEntity}>
                <SelectTrigger id="backup-csv-entity" className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="tasks">وظایف</SelectItem>
                  <SelectItem value="time-entries">ثبت‌های زمان</SelectItem>
                  <SelectItem value="ideas">ایده‌ها</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button variant="outline" onClick={() => void exportBackup("csv")} disabled={downloadBusy} className="h-11">
              <DownloadCloud className="size-4" aria-hidden="true" />
              دریافت CSV
            </Button>
            <div className="space-y-2">
              <Label htmlFor="backup-restore-file">بازیابی از فایل</Label>
              <Input
                id="backup-restore-file"
                type="file"
                accept=".json"
                onChange={(e) => void onRestoreFile(e.target.files?.[0] ?? null)}
                className="w-64"
              />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">تاریخچه پشتیبان‌ها</p>
            {backupsLoading ? (
              <Skeleton className="h-24 w-full" />
            ) : backups.length === 0 ? (
              <p className="text-sm text-muted-foreground">هنوز پشتیبانی ثبت نشده است؛ با اولین دانلود، تاریخچه ساخته می‌شود.</p>
            ) : (
              <div className="max-h-72 overflow-y-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>نوع</TableHead>
                      <TableHead>حجم (بایت)</TableHead>
                      <TableHead>checksum</TableHead>
                      <TableHead>تاریخ</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {backups.map((b) => (
                      <TableRow key={b.id}>
                        <TableCell>{b.kind}</TableCell>
                        <TableCell className="tabular-nums">{formatFa(b.sizeBytes)}</TableCell>
                        <TableCell dir="ltr" className="text-left text-xs">
                          {b.checksum.slice(0, 12)}
                        </TableCell>
                        <TableCell>{formatDateFa(b.createdAt, settings?.timezone ?? "Asia/Tehran")}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={restoreOpen}
        onOpenChange={(open) => {
          setRestoreOpen(open);
          if (!open) setRestoreParsed(null);
        }}
        title="بازیابی پشتیبان"
        description="بارگذاری پشتیبان فقط رکوردهای گم‌شده را اضافه می‌کند؛ بازنویسی نمی‌کند."
        confirmLabel="بارگذاری پشتیبان"
        onConfirm={restore}
      />
    </div>
  );
}
