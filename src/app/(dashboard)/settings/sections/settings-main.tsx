"use client";

import * as React from "react";
import { useTheme } from "@/components/shared/theme-provider";
import { VoiceGuide } from "@/components/shared/voice-guide";
import { PageHeader } from "@/components/shared/page-header";
import { AiInsightButton } from "@/components/shared/ai-insight-button";
import {
  ClipboardList,
  DatabaseBackup,
  DownloadCloud,
  FlaskConical,
  FileUp,
  GraduationCap,
  KeyRound,
  Loader2,
  Mic,
  Gauge,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Save,
  Check,
  ScrollText,
  Settings2,
  ShieldCheck,
  Square,
  Target,
  Timer,
  Trash2,
  TriangleAlert,
  Undo2,
  UserRound,
  Volume2,
  Wallet,
  ChevronDown,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Pager } from "@/components/shared/pager";
import { api } from "@/components/shared/api-client";
import { useSettings } from "@/components/shared/settings-context";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { AgentSettingsCard } from "@/components/shared/agent-settings-card";
import { PushSettingsCard } from "@/components/shared/push-settings-card";
import { AiStatusPanel } from "@/components/shared/ai-status-panel";
import { currencyLabel, formatDateTimeFa, formatDateFa, formatFa } from "@/components/shared/format";
import { UserAvatar } from "@/components/shared/user-avatar";
import { AvatarCard } from "@/components/shared/avatar-card";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import {
  applyVoiceFeedbackPref,
  writeVoiceFeedbackPref,
} from "@/lib/voice-feedback-pref";
import { setVoiceFeedbackEnabled } from "@/lib/voice-announce";
import { haltSharedGuide } from "@/lib/guide-audio";
import {
  VOICE_SPEAKERS,
  voiceSampleSrc,
} from "@/lib/voice-guide-clips";
import type { VoiceSpeakerId } from "@/lib/voice-speaker-pref";
import {
  applyVoiceSpeakerPref,
  getVoiceSpeaker,
  setVoiceSpeaker,
  subscribeVoiceSpeaker,
} from "@/lib/voice-speaker-pref";
import type { VoiceSpeedId } from "@/lib/voice-speed-pref";
import {
  applyVoiceSpeedPref,
  getVoiceSpeed,
  getVoiceSpeedNumber,
  setVoiceSpeed,
  subscribeVoiceSpeed,
} from "@/lib/voice-speed-pref";
import type { VoiceCaptionPref } from "@/lib/voice-caption-pref";
import {
  applyVoiceCaptionPref,
  getVoiceCaption,
  setVoiceCaption,
  subscribeVoiceCaption,
} from "@/lib/voice-caption-pref";
import {
  parseFocusDailyGoal,
  parseFocusDurations,
  resolveFocusDefaultMinutes,
} from "@/lib/focus-prefs";
import { DEFAULT_THEME, THEME_MERGED_PRESETS, isThemeValue, type ThemeValue } from "@/lib/theme";
import type { BackupRecord } from "@/components/shared/api-types";
import type { AuditEventDto } from "@/lib/audit";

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

// Wave #85 — «ارز را ریال نگذار تومان باشد»: TOMAN is the first choice and
// the factory default; IRR is gone from every picker — a legacy label exists
// only in format.ts as an honest display fallback.
const CURRENCIES = ["TOMAN", "USD", "EUR"] as const;

/**
 * Wave #66 — the sample-preview player lives at MODULE scope (not a React
 * ref): it is only touched inside click handlers, never during render, and
 * the react-hooks ref rule stays satisfied. One player per app — starting a
 * new sample replaces the previous one.
 */
let previewAudio: HTMLAudioElement | null = null;

// Persian labels for known audit actions; unknown actions are shown raw —
// never fabricated or hidden.
const AUDIT_ACTION_LABELS: Record<string, string> = {
  "auth.registered": "ثبت‌نام",
  "auth.login": "ورود",
  "auth.login_failed": "تلاش ناموفق برای ورود",
  "auth.logout": "خروج",
  "auth.password_changed": "تغییر گذرواژه",
  // Wave 0.28.0 — the seven password-recovery actions. Unknown actions keep
  // rendering raw (never fabricated, never hidden) — these entries only
  // translate the ones this wave actually writes.
  "auth.password_forgot_requested": "درخواست بازیابی گذرواژه",
  "auth.password_forgot_failed": "تلاش ناموفق برای بازیابی گذرواژه",
  "auth.password_reset_failed": "تلاش ناموفق برای بازنشانی گذرواژه",
  "auth.password_reset_completed": "بازنشانی گذرواژه",
  "auth.recovery_code_used": "استفاده از کد بازیابی",
  "auth.recovery_codes_generated": "ساخت کدهای بازیابی",
  "auth.recovery_codes_revoked": "ابطال کدهای بازیابی",
  "idea.created": "ثبت ایده",
  "idea.updated": "ویرایش ایده",
  "idea.deleted": "حذف ایده",
  "idea.score_updated": "به‌روزرسانی امتیاز ایده",
  "idea.merged": "ادغام ایده‌ها",
  "project.created": "ثبت پروژه",
  "project.updated": "ویرایش پروژه",
  "project.archived": "بایگانی پروژه",
  "project.deleted": "حذف کامل پروژه",
  "project.activated": "فعال‌سازی پروژه",
  "project.paused": "توقف پروژه",
  "project.research_started": "شروع تحقیق",
  "task.completed": "تکمیل وظیفه",
  "task.deleted": "حذف وظیفه",
  "time_entry.created": "ثبت زمان",
  "focus.started": "شروع جلسهٔ تمرکز",
  "focus.stopped": "پایان جلسهٔ تمرکز",
  "focus.abandoned": "رهاکردن جلسهٔ تمرکز",
  "planner.generated": "تولید برنامهٔ روزانه",
  "planner.item_moved": "انتقال مورد برنامه",
  "planner.reflection": "مرور روز",
  "planner.rest_day": "روز استراحت",
  "finance.created": "ثبت تراکنش",
  "finance.updated": "ویرایش تراکنش",
  "finance.deleted": "حذف تراکنش",
  "opportunity.created": "ثبت فرصت",
  "opportunity.updated": "ویرایش فرصت",
  "opportunity.deleted": "حذف فرصت",
  "experiment.created": "ثبت آزمایش",
  "experiment.updated": "ویرایش آزمایش",
  "experiment.deleted": "حذف آزمایش",
  "risk.created": "ثبت ریسک",
  "risk.updated": "ویرایش ریسک",
  "risk.deleted": "حذف ریسک",
  "evidence.created": "ثبت سند و شواهد",
  "evidence.deleted": "حذف سند",
  "decision.created": "ثبت تصمیم",
  "decision.updated": "ارزیابی تصمیم",
  "decision.deleted": "حذف تصمیم",
  "weekly_review.saved": "ذخیرهٔ مرور هفتگی",
  "backup.exported": "دریافت پشتیبان",
  "backup.restored": "بازیابی پشتیبان",
  "settings.updated": "به‌روزرسانی تنظیمات",
  "settings.factory_reset": "بازگشت به تنظیمات کارخانه",
  "profile.saved": "ذخیرهٔ پروفایل",
};

function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

/**
 * Phase H — server-side filter options for the audit trail. Every entry is a
 * REAL action prefix that exists in the codebase (writeAudit call sites);
 * the API applies it with startsWith. Empty value = no filter.
 */
const AUDIT_FILTERS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "", label: "همهٔ رخدادها" },
  { value: "auth.", label: "ورود و امنیت حساب" },
  { value: "backup.", label: "پشتیبان‌گیری و بازیابی" },
  { value: "settings.", label: "تنظیمات" },
  { value: "profile.", label: "پروفایل" },
  { value: "planner.", label: "برنامهٔ روزانه" },
  { value: "focus.", label: "جلسه‌های تمرکز" },
  { value: "task.", label: "وظایف" },
  { value: "time_entry.", label: "ثبت زمان" },
  { value: "idea.", label: "ایده‌ها" },
  { value: "project.", label: "پروژه‌ها" },
  { value: "finance.", label: "مالی" },
  { value: "experiment.", label: "آزمایش‌ها" },
  { value: "evidence.", label: "شواهد" },
  { value: "risk.", label: "ریسک‌ها" },
  { value: "decision.", label: "تصمیم‌ها" },
  { value: "opportunity.", label: "فرصت‌ها" },
  { value: "weekly_review.", label: "مرور هفتگی" },
];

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
  const [themeValue, setThemeValue] = React.useState<ThemeValue>(DEFAULT_THEME);
  // Merged theme section (decision #48, owner request): the two #42 family
  // groups are now ONE collapsible holding all 21 presets with the
  // OfficeFlow pack FIRST. Open by default — the single section always
  // holds the active theme, so the «group of the active theme stays
  // reachable» contract is satisfied without a force-reopen effect.
  const [themesOpen, setThemesOpen] = React.useState(true);
  // Per-device spoken-feedback preference (decision #23) — local, not a
  // server setting: audio capability differs per device. Default ON (the
  // voice contract) until the stored pref says otherwise.
  const [voiceFeedback, setVoiceFeedback] = React.useState(true);
  // Wave #66 — per-device speaker choice (dilara/farid), device-local like
  // the spoken-feedback flag. Read through the self-initializing external
  // store (no setState-in-effect): the Settings card, every guide player and
  // the runtime announcer all follow the same live value.
  const speaker = React.useSyncExternalStore(
    subscribeVoiceSpeaker,
    getVoiceSpeaker,
    () => "dilara" as VoiceSpeakerId,
  );
  const [samplePlaying, setSamplePlaying] = React.useState<VoiceSpeakerId | null>(null);
  // Wave #70 — per-device playback speed («سرعت پخش»): the honest answer to
  // «گویش‌های دیگر» — no dialect voice exists to fabricate, so the closest
  // REAL voice customization is the same studio voice at a chosen pace.
  const speed = React.useSyncExternalStore(
    subscribeVoiceSpeed,
    getVoiceSpeed,
    () => "1" as VoiceSpeedId,
  );
  // Wave #68 — per-device caption-bar visibility (owner request: on mobile
  // the guide text box must not show). Same device-local contract as the
  // speaker choice; the layout-mounted bar follows this live value.
  const captionPref = React.useSyncExternalStore(
    subscribeVoiceCaption,
    getVoiceCaption,
    () => "desktop" as const,
  );
  const [timezone, setTimezone] = React.useState("Asia/Tehran");
  const [tzBusy, setTzBusy] = React.useState(false);
  const [capacity, setCapacity] = React.useState("180");
  const [capacityBusy, setCapacityBusy] = React.useState(false);
  // Wave #82 — the adaptive persistence caps (backend-enforced ceilings; the
  // per-strategy cap stops the METHOD, never the task or the goal).
  const [caps, setCaps] = React.useState({
    attemptsPerStrategy: "3",
    strategies: "3",
    totalAttempts: "9",
    timeBudget: "0",
    costBudget: "0",
    // Wave #83 — stale-escalation reminder threshold (0 = reminder honestly off).
    escalationStaleHours: "72",
  });
  const [capsBusy, setCapsBusy] = React.useState(false);
  // ── Wave #68 — focus timer prefs (server-persisted; editable here) ──
  const [focusDurationsList, setFocusDurationsList] = React.useState<number[]>([15, 25, 45, 60]);
  const [focusDefault, setFocusDefault] = React.useState("25");
  const [focusGoal, setFocusGoal] = React.useState("0");
  const [newDuration, setNewDuration] = React.useState("");
  const [focusBusy, setFocusBusy] = React.useState(false);
  const [currency, setCurrency] = React.useState("TOMAN");
  const [currencyBusy, setCurrencyBusy] = React.useState(false);

  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [pwBusy, setPwBusy] = React.useState(false);

  // ── Wave 0.28.0 — recovery codes (the in-app path back into a locked-out
  // account). Counts come from GET (the server keeps hashes only — it can
  // never re-show codes); generation requires the CURRENT password and
  // reveals the 8 codes EXACTLY ONCE with copy + TXT download; revocation
  // is a two-step destructive confirm. ──
  const [recoveryCounts, setRecoveryCounts] = React.useState<{ total: number; used: number; unused: number } | null>(null);
  const [recoveryError, setRecoveryError] = React.useState(false);
  const [recoveryPassword, setRecoveryPassword] = React.useState("");
  const [recoveryBusy, setRecoveryBusy] = React.useState(false);
  const [recoveryCodesShown, setRecoveryCodesShown] = React.useState<string[] | null>(null);
  const [recoveryRevokeOpen, setRecoveryRevokeOpen] = React.useState(false);
  const [recoveryRevokeBusy, setRecoveryRevokeBusy] = React.useState(false);

  // ── Personal Operating Profile ──
  const [skillsInput, setSkillsInput] = React.useState("");
  const [weeklyFreeHours, setWeeklyFreeHours] = React.useState("");
  const [budgetCap, setBudgetCap] = React.useState("");
  const [devices, setDevices] = React.useState("");
  const [experienceLevel, setExperienceLevel] = React.useState("UNKNOWN");
  const [projectPreferences, setProjectPreferences] = React.useState("");
  const [automationLevel, setAutomationLevel] = React.useState("UNKNOWN");
  const [constraints, setConstraints] = React.useState("");
  const [shortTermGoals, setShortTermGoals] = React.useState("");
  const [longTermGoals, setLongTermGoals] = React.useState("");
  // ── P1-W2 (0.31.0) — Revenue Profile completion (§7.1) ──
  const [languages, setLanguages] = React.useState("");
  const [marketRegion, setMarketRegion] = React.useState("");
  const [paymentConstraints, setPaymentConstraints] = React.useState("");
  const [availableResources, setAvailableResources] = React.useState("");
  const [profileBusy, setProfileBusy] = React.useState(false);

  const [csvEntity, setCsvEntity] = React.useState("tasks");
  const [downloadBusy, setDownloadBusy] = React.useState(false);
  const [restoreParsed, setRestoreParsed] = React.useState<unknown>(null);
  const [restoreOpen, setRestoreOpen] = React.useState(false);
  const [restoreBusy, setRestoreBusy] = React.useState(false);
  // Wave #75 — the raw `<input type="file">` rendered the browser-default
  // English caption («No file chosen / Choose File») inside the Persian UI.
  // The picker is now a styled Persian label + hidden input; the chosen
  // filename is shown here.
  const [restoreFileName, setRestoreFileName] = React.useState<string | null>(null);
  const [backups, setBackups] = React.useState<BackupRecord[]>([]);
  const [backupsLoading, setBackupsLoading] = React.useState(true);
  // Decision #43 — sample workspace (seed/clear); null = idle.
  const [demoBusy, setDemoBusy] = React.useState<"seed" | "clear" | null>(null);
  // Wave #84 — «برگرداندن به تنظیمات کارخانه»: two-step confirm, then the
  // server-side factory reset + device-local voice prefs back to defaults.
  const [factoryResetOpen, setFactoryResetOpen] = React.useState(false);
  const [factoryResetBusy, setFactoryResetBusy] = React.useState(false);
  // Wave #90 — «پاک کردن تمام موارد ایجاد شده»: the real data wipe (one
  // atomic server transaction, audited with per-model counts). Two-step
  // confirm like the factory reset, destructive variant.
  const [wipeAllOpen, setWipeAllOpen] = React.useState(false);
  const [wipeAllBusy, setWipeAllBusy] = React.useState(false);
  // Honest-error contract (decision #37): a failed fetch must NEVER render as
  // «no backups yet» — that would fabricate a false fact about real data.
  const [backupsError, setBackupsError] = React.useState(false);

  // ── Audit trail (Phase E) — Phase H: real page navigation, server-side
  // action filter and an honest total from the API. ──
  const [auditEvents, setAuditEvents] = React.useState<AuditEventDto[]>([]);
  const [auditPage, setAuditPage] = React.useState(1);
  const [auditHasMore, setAuditHasMore] = React.useState(false);
  const [auditLoading, setAuditLoading] = React.useState(true);
  const [auditError, setAuditError] = React.useState(false);
  const [auditTotal, setAuditTotal] = React.useState<number | null>(null);
  const [auditFilter, setAuditFilter] = React.useState("");

  React.useEffect(() => {
    if (user) setName(user.name);
  }, [user]);

  React.useEffect(() => {
    if (settings) {
      const normalized = settings.theme.toUpperCase();
      const valid = isThemeValue(normalized) ? normalized : DEFAULT_THEME;
      setThemeValue(valid);
      // Adopt the server value only when it differs from what is already
      // applied — avoids a redundant PATCH (and audit row) on every visit.
      if (valid !== appliedTheme) setTheme(valid);
      setTimezone(settings.timezone);
      setCapacity(String(settings.dailyCapacityMinutes));
      setCurrency(settings.currency);
      // Wave #82 — caps come from the server row (honest defaults otherwise).
      setCaps({
        attemptsPerStrategy: String(settings.persistenceAttemptsPerStrategy ?? 3),
        strategies: String(settings.persistenceStrategies ?? 3),
        totalAttempts: String(settings.persistenceTotalAttempts ?? 9),
        timeBudget: String(settings.persistenceTimeBudgetMinutes ?? 0),
        costBudget: String(settings.persistenceCostBudget ?? 0),
        escalationStaleHours: String(settings.escalationStaleHours ?? 72),
      });
      // Wave #68 — focus timer prefs (honest parse; fallback [15,25,45,60])
      const focusDurations = parseFocusDurations(settings.focusDurations);
      setFocusDurationsList(focusDurations);
      setFocusDefault(String(resolveFocusDefaultMinutes(focusDurations, settings.focusDefaultMinutes)));
      setFocusGoal(String(parseFocusDailyGoal(settings.focusDailyGoalMinutes)));
      // Personal Operating Profile
      try {
        const parsed: unknown = JSON.parse(settings.skills ?? "[]");
        setSkillsInput(Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string").join("، ") : "");
      } catch {
        setSkillsInput("");
      }
      setWeeklyFreeHours(settings.weeklyFreeHours ? String(settings.weeklyFreeHours) : "");
      setBudgetCap(settings.budgetCap ? String(settings.budgetCap) : "");
      setDevices(settings.devices ?? "");
      setExperienceLevel(settings.experienceLevel ?? "UNKNOWN");
      setProjectPreferences(settings.projectPreferences ?? "");
      setAutomationLevel(settings.automationLevel ?? "UNKNOWN");
      setConstraints(settings.constraints ?? "");
      setShortTermGoals(settings.shortTermGoals ?? "");
      setLongTermGoals(settings.longTermGoals ?? "");
      setLanguages(settings.languages ?? "");
      setMarketRegion(settings.marketRegion ?? "");
      setPaymentConstraints(settings.paymentConstraints ?? "");
      setAvailableResources(settings.availableResources ?? "");
    }
  }, [settings]);

  // Wave #85 — the REAL completion count (the exact same honest 10-field
  // formula /profile renders): a filled field counts, unknown stays unknown,
  // nothing is fabricated. Rendered as a chip + progress bar so the owner
  // SEES what saving produced.
  const profileSkillsParsed: string[] = React.useMemo(() => {
    try {
      const parsed: unknown = JSON.parse(settings?.skills ?? "[]");
      return Array.isArray(parsed)
        ? parsed.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        : [];
    } catch {
      return [];
    }
  }, [settings?.skills]);
  const providedCount = [
    profileSkillsParsed.length > 0,
    (settings?.weeklyFreeHours ?? 0) > 0,
    (settings?.budgetCap ?? 0) > 0,
    (settings?.devices ?? "").trim().length > 0,
    (settings?.experienceLevel ?? "UNKNOWN") !== "UNKNOWN",
    (settings?.projectPreferences ?? "").trim().length > 0,
    (settings?.automationLevel ?? "UNKNOWN") !== "UNKNOWN",
    (settings?.constraints ?? "").trim().length > 0,
    (settings?.shortTermGoals ?? "").trim().length > 0,
    (settings?.longTermGoals ?? "").trim().length > 0,
    (settings?.languages ?? "").trim().length > 0,
    (settings?.marketRegion ?? "").trim().length > 0,
    (settings?.paymentConstraints ?? "").trim().length > 0,
    (settings?.availableResources ?? "").trim().length > 0,
  ].filter(Boolean).length;

  const loadBackups = React.useCallback(async () => {
    setBackupsLoading(true);
    try {
      const data = await api<{ backups: BackupRecord[] }>("/api/backups");
      setBackups(Array.isArray(data?.backups) ? data.backups : []);
      setBackupsError(false);
    } catch {
      setBackups([]);
      setBackupsError(true);
      toast.error("بارگیری تاریخچه پشتیبان‌ها ناموفق بود — دوباره تلاش کنید");
    } finally {
      setBackupsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  const loadAudit = React.useCallback(async (page: number, filter: string) => {
    setAuditLoading(true);
    try {
      const suffix = filter ? `&action=${encodeURIComponent(filter)}` : "";
      const data = await api<{
        events: AuditEventDto[];
        page: number;
        pageSize: number;
        hasMore: boolean;
        total?: number;
      }>(`/api/audit?page=${page}&pageSize=15${suffix}`);
      // Page-based navigation: each page replaces the table (no appending).
      setAuditEvents(data.events);
      setAuditPage(data.page);
      setAuditHasMore(data.hasMore);
      setAuditTotal(typeof data.total === "number" ? data.total : null);
      setAuditError(false);
    } catch {
      setAuditEvents([]);
      setAuditHasMore(false);
      setAuditTotal(null);
      setAuditError(true);
      toast.error("بارگیری دفتر رخدادها ناموفق بود — دوباره تلاش کنید");
    } finally {
      setAuditLoading(false);
    }
  }, []);

  // Filter changes always return to page 1 — same server-side rule as the
  // Phase F/G lists.
  React.useEffect(() => {
    void loadAudit(1, auditFilter);
  }, [loadAudit, auditFilter]);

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

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const hours = weeklyFreeHours.trim() ? Number(weeklyFreeHours) : 0;
    const budget = budgetCap.trim() ? Number(budgetCap) : 0;
    if (!Number.isInteger(hours) || hours < 0 || hours > 100) {
      toast.error("ساعات آزاد هفتگی باید عددی صحیح بین ۰ تا ۱۰۰ باشد.");
      return;
    }
    if (!Number.isInteger(budget) || budget < 0) {
      toast.error("سقف سرمایه باید عددی صحیح و نامنفی باشد.");
      return;
    }
    setProfileBusy(true);
    try {
      await api<unknown>("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({
          skills: skillsInput
            .split(/[،,]/)
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 30),
          weeklyFreeHours: hours,
          budgetCap: budget,
          devices,
          experienceLevel,
          projectPreferences,
          automationLevel,
          constraints,
          shortTermGoals,
          longTermGoals,
          languages,
          marketRegion,
          paymentConstraints,
          availableResources,
          markProfileComplete: true,
        }),
      });
      toast.success("پروفایل عملیاتی ذخیره شد — هوشمندی ایده‌ها از این پس از آن استفاده می‌کند.");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setProfileBusy(false);
    }
  };

  // Decision #53 (owner request — supersedes the #49 hover preview): resting
  // the pointer on a card must NEVER paint the page. The click below is the
  // ONLY commit path; the card's local swatch (already inside every card) is
  // the preview. The old previewTheme/cancelPreview provider APIs were
  // removed entirely — a whole-UI hover repaint is gone, not gated.
  const changeTheme = (value: ThemeValue) => {
    setThemeValue(value);
    setTheme(value); // provider applies instantly, persists locally + server
  };

  // Applied on mount so the switch reflects the real device pref, and so a
  // pref set earlier on this device gates announcements from the first page.
  React.useEffect(() => {
    setVoiceFeedback(
      applyVoiceFeedbackPref(window.localStorage, setVoiceFeedbackEnabled),
    );
  }, []);

  // Wave #66 — sync the external store with the stored device pref on mount
  // (a store write, not React state) so the card reflects the real choice.
  React.useEffect(() => {
    applyVoiceSpeakerPref(window.localStorage);
  }, []);

  // Wave #68 — sync the caption visibility store with the stored device pref.
  React.useEffect(() => {
    applyVoiceCaptionPref(window.localStorage);
  }, []);

  // Wave #70 — sync the playback-speed store with the stored device pref.
  React.useEffect(() => {
    applyVoiceSpeedPref(window.localStorage);
  }, []);

  // Leaving the page must never leave the sample preview playing.
  React.useEffect(() => {
    return () => {
      previewAudio?.pause();
    };
  }, []);

  // Toast BEFORE the flag flips (decision #23): the wrapper announces while
  // the flag is still live, so turning the feedback OFF speaks one final
  // confirmation — a graceful goodbye — and turning it ON confirms audibly.
  const changeVoiceFeedback = (enabled: boolean) => {
    toast.success(
      enabled
        ? "پاسخ صوتی پیام‌ها روشن شد"
        : "پاسخ صوتی پیام‌ها خاموش شد",
    );
    setVoiceFeedback(enabled);
    setVoiceFeedbackEnabled(enabled);
    writeVoiceFeedbackPref(window.localStorage, enabled);
  };

  // Wave #66 — apply the speaker choice: persists per device and broadcasts
  // to every mounted guide player; the runtime announcer reads the store at
  // speak time, so the next spoken message follows immediately.
  const changeSpeaker = (id: VoiceSpeakerId) => {
    setVoiceSpeaker(id, window.localStorage);
    toast.success(
      id === "farid"
        ? "گویندهٔ راهنما به «فرید» تغییر کرد — همهٔ راهنماها از پخش بعدی با همین صدا خوانده می‌شوند."
        : "گویندهٔ راهنما به «دلارا» تغییر کرد — همهٔ راهنماها از پخش بعدی با همین صدا خوانده می‌شوند.",
    );
  };

  // Wave #68 — caption-bar visibility: persists per device and broadcasts to
  // the layout-mounted bar instantly (no reload needed).
  const changeVoiceCaption = (pref: VoiceCaptionPref) => {
    setVoiceCaption(pref, window.localStorage);
    toast.success(
      pref === "never"
        ? "کادر متن راهنمای صوتی در همهٔ دستگاه‌ها حذف شد — فقط صدا پخش می‌شود."
        : pref === "always"
          ? "کادر متن راهنمای صوتی در همهٔ دستگاه‌ها نشان داده می‌شود."
          : "کادر متن راهنمای صوتی فقط در دسکتاپ نشان داده می‌شود — در موبایل حذف شد.",
    );
  };

  // Wave #70 — playback speed: persists per device and broadcasts to every
  // mounted guide player; a guide that is already playing picks the new rate
  // up live (no restart), and the runtime announcer multiplies its calm
  // baseline (0.95) by the same ratio.
  const changeVoiceSpeed = (id: VoiceSpeedId) => {
    setVoiceSpeed(id, window.localStorage);
    toast.success(
      id === "0.75"
        ? "سرعت پخش راهنمای صوتی آهسته شد (۰٫۷۵×) — برای تمرکز و یادداشت‌برداری."
        : id === "1.25"
          ? "سرعت پخش راهنمای صوتی تندتر شد (۱٫۲۵×)."
          : id === "1.5"
            ? "سرعت پخش راهنمای صوتی روی حالت بسیار تند گذاشته شد (۱٫۵×)."
            : "سرعت پخش راهنمای صوتی روی ریتم استودیویی برگشت (۱×).",
    );
  };

  // ── Wave #68 — focus timer prefs editors ──
  const addFocusDuration = () => {
    const v = Number(newDuration);
    if (!Number.isInteger(v) || v < 5 || v > 240) {
      toast.error("طول جلسه باید عدد صحیح بین ۵ تا ۲۴۰ دقیقه باشد.");
      return;
    }
    if (focusDurationsList.includes(v)) {
      toast.error("این طول قبلاً در فهرست هست.");
      return;
    }
    if (focusDurationsList.length >= 10) {
      toast.error("حداکثر ۱۰ گزینهٔ طول جلسه ممکن است.");
      return;
    }
    setFocusDurationsList((prev) => [...prev, v].sort((a, b) => a - b));
    setNewDuration("");
  };

  const removeFocusDuration = (m: number) => {
    if (focusDurationsList.length <= 1) {
      toast.error("حداقل یک گزینهٔ طول جلسه باید بماند.");
      return;
    }
    const next = focusDurationsList.filter((x) => x !== m);
    setFocusDurationsList(next);
    if (focusDefault === String(m)) setFocusDefault(String(next[0]));
  };

  const saveFocusPrefs = async () => {
    const defaultNum = Number(focusDefault);
    const goalNum = Number(focusGoal);
    if (!focusDurationsList.includes(defaultNum)) {
      toast.error("طول پیش‌فرض باید یکی از گزینه‌های طول جلسه باشد.");
      return;
    }
    if (!Number.isInteger(goalNum) || goalNum < 0 || goalNum > 960) {
      toast.error("هدف روزانه باید عدد صحیح بین ۰ تا ۹۶۰ دقیقه باشد (۰ = خاموش).");
      return;
    }
    setFocusBusy(true);
    try {
      await api<unknown>("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({
          focusDurations: focusDurationsList,
          focusDefaultMinutes: defaultNum,
          focusDailyGoalMinutes: goalNum,
        }),
      });
      toast.success("تنظیمات تمرکز ذخیره شد — صفحهٔ تمرکز بلافاصله از آن استفاده می‌کند.");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setFocusBusy(false);
    }
  };

  /** Short sample per speaker; halts any playing guide first (one voice at a time). */
  const previewSpeaker = (id: VoiceSpeakerId) => {
    haltSharedGuide();
    const audio = previewAudio ?? new Audio();
    previewAudio = audio;
    if (samplePlaying === id) {
      audio.pause();
      audio.currentTime = 0;
      setSamplePlaying(null);
      return;
    }
    audio.src = voiceSampleSrc(id);
    // Wave #70 — the sample preview honors the device speed too, so the user
    // judges the voice at the pace guides will actually play.
    audio.playbackRate = getVoiceSpeedNumber();
    audio.onended = () => setSamplePlaying(null);
    void audio.play().catch(() => {
      setSamplePlaying(null);
      toast.error("پخش نمونهٔ صدا ممکن نشد — دوباره تلاش کنید.");
    });
    setSamplePlaying(id);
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

  const saveCaps = async () => {
    const parsed = {
      persistenceAttemptsPerStrategy: Number(caps.attemptsPerStrategy),
      persistenceStrategies: Number(caps.strategies),
      persistenceTotalAttempts: Number(caps.totalAttempts),
      persistenceTimeBudgetMinutes: Number(caps.timeBudget),
      persistenceCostBudget: Number(caps.costBudget),
      escalationStaleHours: Number(caps.escalationStaleHours),
    };
    if (
      !Number.isInteger(parsed.persistenceAttemptsPerStrategy) || parsed.persistenceAttemptsPerStrategy < 1 || parsed.persistenceAttemptsPerStrategy > 10 ||
      !Number.isInteger(parsed.persistenceStrategies) || parsed.persistenceStrategies < 1 || parsed.persistenceStrategies > 10 ||
      !Number.isInteger(parsed.persistenceTotalAttempts) || parsed.persistenceTotalAttempts < 1 || parsed.persistenceTotalAttempts > 50 ||
      !Number.isInteger(parsed.persistenceTimeBudgetMinutes) || parsed.persistenceTimeBudgetMinutes < 0 ||
      !Number.isInteger(parsed.persistenceCostBudget) || parsed.persistenceCostBudget < 0 ||
      !Number.isInteger(parsed.escalationStaleHours) || parsed.escalationStaleHours < 0 || parsed.escalationStaleHours > 720
    ) {
      toast.error("مقادیر سقف‌ها نامعتبر است (۱–۱۰، ۱–۵۰، بودجهٔ ۰ یعنی بدون سقف، یادآور ۰–۷۲۰ ساعت).");
      return;
    }
    setCapsBusy(true);
    try {
      await api<unknown>("/api/settings", {
        method: "PATCH",
        body: JSON.stringify(parsed),
      });
      toast.success("سقف‌های پایداری ذخیره شد — بک‌اند از همین لحظه اعمالشان می‌کند");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setCapsBusy(false);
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

  // ── Wave 0.28.0 — recovery codes handlers ──
  const loadRecoveryCounts = React.useCallback(async () => {
    setRecoveryError(false);
    try {
      const data = await api<{ total: number; used: number; unused: number }>(
        "/api/auth/recovery-codes"
      );
      setRecoveryCounts(data);
    } catch {
      // Honest-error contract: a failed load is an ERROR state, never a
      // fabricated «no codes» — the user retries instead of being lied to.
      setRecoveryError(true);
    }
  }, []);

  React.useEffect(() => {
    void loadRecoveryCounts();
  }, [loadRecoveryCounts]);

  const generateRecoveryCodes = async () => {
    if (!recoveryPassword) {
      toast.error("برای ساخت کدهای جدید، گذرواژهٔ فعلی را وارد کنید.");
      return;
    }
    setRecoveryBusy(true);
    try {
      const data = await api<{ codes: string[]; count: number }>("/api/auth/recovery-codes", {
        method: "POST",
        body: JSON.stringify({ currentPassword: recoveryPassword }),
      });
      setRecoveryCodesShown(data.codes);
      setRecoveryPassword("");
      toast.success(`${formatFa(data.count)} کد بازیابی ساخته شد — فقط همین یک بار نمایش داده می‌شود`);
      await loadRecoveryCounts();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setRecoveryBusy(false);
    }
  };

  const revokeRecoveryCodes = async () => {
    setRecoveryRevokeBusy(true);
    try {
      const data = await api<{ revoked: number }>("/api/auth/recovery-codes", {
        method: "DELETE",
      });
      toast.success(`${formatFa(data.revoked)} کد بازیابی باطل شد`);
      setRecoveryCodesShown(null);
      await loadRecoveryCounts();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setRecoveryRevokeBusy(false);
    }
  };

  const copyRecoveryCodes = async () => {
    if (!recoveryCodesShown) return;
    try {
      await navigator.clipboard.writeText(recoveryCodesShown.join("\n"));
      toast.success("کدها کپی شدند — در جای امن نگه دارید");
    } catch {
      toast.error("کپی ناموفق بود — از دکمهٔ دانلود استفاده کنید");
    }
  };

  const downloadRecoveryTxt = () => {
    if (!recoveryCodesShown) return;
    const stamp = new Date().toISOString().slice(0, 10);
    const blob = new Blob(
      [
        "FocusOS — کدهای بازیابی حساب\n",
        "هر کد فقط یک بار قابل استفاده است؛ این فایل را امن نگه دارید.\n\n",
        ...recoveryCodesShown.map((c) => `${c}\n`),
      ],
      { type: "text/plain;charset=utf-8" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `focusos-recovery-codes-${stamp}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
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

  // Decision #43 — sample workspace lifecycle. Errors surface verbatim
  // (the 409 DEMO_EXISTS message tells the user what to do next).
  const seedDemo = async () => {
    if (demoBusy !== null) return;
    setDemoBusy("seed");
    try {
      const res = await api<{ message: string }>("/api/demo/seed", { method: "POST" });
      toast.success(res.message ?? "دادهٔ نمونه بارگذاری شد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setDemoBusy(null);
    }
  };

  const clearDemo = async () => {
    if (demoBusy !== null) return;
    setDemoBusy("clear");
    try {
      const res = await api<{ message: string }>("/api/demo/clear", { method: "POST" });
      toast.success(res.message ?? "دادهٔ نمونه پاک شد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setDemoBusy(null);
    }
  };

  // Wave #84 — factory reset. Server preferences return to the schema
  // defaults through /api/settings/factory-reset; the device-local voice
  // prefs go back to their defaults through the SAME setters the cards use
  // (the external stores broadcast, so every card follows instantly). The
  // kill fuse stays untouched — going back to factory must never silently
  // re-arm the agent. The settings-context refresh re-seeds every card's
  // local state from the fresh factory row (the [settings] effect), and the
  // audit trail reloads so the factory_reset event is visible immediately.
  const factoryReset = async () => {
    if (factoryResetBusy) return;
    setFactoryResetBusy(true);
    try {
      const res = await api<{ message: string }>("/api/settings/factory-reset", { method: "POST" });
      setVoiceSpeaker("dilara");
      setVoiceSpeed("1");
      setVoiceCaption("desktop");
      writeVoiceFeedbackPref(window.localStorage, true);
      setVoiceFeedbackEnabled(true);
      setVoiceFeedback(true);
      haltSharedGuide();
      await refresh();
      await loadAudit(1, auditFilter);
      toast.success(res.message ?? "تنظیمات به پیش‌فرض کارخانه بازگشت");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setFactoryResetBusy(false);
    }
  };

  // Wave #90 — the ONE-click wipe of ALL created business data. The dialog
  // names exactly what is deleted and what survives; the server answers with
  // the real per-model counts and the audit trail records the event (the
  // wipe itself is the event that must stay visible).
  const wipeAllData = async () => {
    if (wipeAllBusy) return;
    setWipeAllBusy(true);
    try {
      const res = await api<{ message: string }>("/api/settings/wipe-all-data", { method: "POST" });
      toast.success(res.message ?? "همهٔ داده‌ها پاک شد");
      await loadAudit(1, auditFilter);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setWipeAllBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <PageHeader title="تنظیمات" voiceClip="settings" />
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
        <div className="flex flex-wrap items-center gap-2">
          <AiInsightButton section="settings" />
          <VoiceGuide clip="settings" />
        </div>
      </div>

      {/* ── Wave #85 — «بخش پروفایل کاربر … حرفه‌ای‌تر باشد و ذخیره گردد» ──
          ONE unified profile section: identity (avatar + name + email +
          real completion chip), the decision-#39 picture card, and the
          operating profile regrouped into three labelled fieldsets with the
          completion bar and the explicit last-saved stamp. Every save path
          is the same real PATCH /api/settings that was always there — what
          changed is that persistence is now VISIBLE, never implied. */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <UserRound className="size-4" aria-hidden="true" />
            پروفایل کاربر
          </CardTitle>
          <CardDescription>
            هویت حساب؛ هر ذخیره واقعی و بلافاصله در دیتابیس ثبت می‌شود.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <UserAvatar
              name={user?.name}
              avatar={user?.avatar}
              className="size-14 shrink-0 border shadow-sm"
              fallbackClassName="text-xl font-bold"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="truncate text-base font-semibold leading-tight">
                {user?.name ?? "—"}
              </p>
              <p className="truncate text-sm text-muted-foreground" dir="ltr">
                {user?.email ?? "—"}
              </p>
            </div>
            <Badge
              variant={providedCount === 14 ? "secondary" : "outline"}
              className="justify-self-start sm:justify-self-end"
            >
              {providedCount === 14
                ? "پروفایل عملیاتی کامل"
                : `${formatFa(providedCount)} از ${formatFa(14)} فیلد مشخص‌شده`}
            </Badge>
          </div>
          <form onSubmit={saveName} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="settings-name">نام نمایشی</Label>
              <Input
                id="settings-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={nameBusy} className="h-11">
              {nameBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
              ذخیره نام
            </Button>
          </form>
        </CardContent>
      </Card>

      <AvatarCard />

      {/* Personal Operating Profile — feeds idea intelligence */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ClipboardList className="size-4" aria-hidden="true" />
            پروفایل عملیاتی شخصی
          </CardTitle>
          <CardDescription>
            مهارت‌ها، زمان، سرمایه و محدودیت‌های واقعی شما — مبنای هوشمندی ایده‌ها و پیشنهادها. خالی = نامشخص، هرگز جعلی پر نمی‌شود.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveProfile} className="space-y-4">
            <div className="space-y-4 rounded-lg border p-4">
              <div className="flex items-center gap-2">
                <GraduationCap className="size-4 text-primary" aria-hidden="true" />
                <p className="text-sm font-semibold">توان و تجربه</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="profile-skills">مهارت‌ها (با ، جدا کنید)</Label>
                  <Input
                    id="profile-skills"
                    value={skillsInput}
                    onChange={(e) => setSkillsInput(e.target.value)}
                    placeholder="مثلاً: برنامه‌نویسی، طراحی، فروش تلفنی"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-experience">سطح تجربه</Label>
                  <Select value={experienceLevel} onValueChange={setExperienceLevel}>
                    <SelectTrigger id="profile-experience">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="UNKNOWN">نامشخص</SelectItem>
                      <SelectItem value="BEGINNER">مبتدی</SelectItem>
                      <SelectItem value="INTERMEDIATE">متوسط</SelectItem>
                      <SelectItem value="EXPERIENCED">باتجربه</SelectItem>
                      <SelectItem value="EXPERT">متخصص</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-automation">سطح خودکارسازی مطلوب</Label>
                  <Select value={automationLevel} onValueChange={setAutomationLevel}>
                    <SelectTrigger id="profile-automation">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="UNKNOWN">نامشخص</SelectItem>
                      <SelectItem value="LOW">کم</SelectItem>
                      <SelectItem value="MEDIUM">متوسط</SelectItem>
                      <SelectItem value="HIGH">زیاد</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <div className="space-y-4 rounded-lg border p-4">
              <div className="flex items-center gap-2">
                <Wallet className="size-4 text-primary" aria-hidden="true" />
                <p className="text-sm font-semibold">منابع و ابزار</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="profile-hours">ساعات آزاد در هفته (عدد)</Label>
                  <Input
                    id="profile-hours"
                    value={weeklyFreeHours}
                    onChange={(e) => setWeeklyFreeHours(e.target.value)}
                    inputMode="numeric"
                    placeholder="مثلاً: ۱۲"
                  />
                </div>
                <div className="space-y-2">
                  {/* Wave #85 — the unit is the SELECTED currency, shown
                      honestly (تومان / دلار / یورو) — never a hardcoded one. */}
                  <Label htmlFor="profile-budget">سقف سرمایه ({currencyLabel(currency)})</Label>
                  <Input
                    id="profile-budget"
                    value={budgetCap}
                    onChange={(e) => setBudgetCap(e.target.value)}
                    inputMode="numeric"
                    placeholder="مثلاً: ۵۰۰۰۰۰۰"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-devices">دستگاه‌ها و ابزارها</Label>
                  <Input
                    id="profile-devices"
                    value={devices}
                    onChange={(e) => setDevices(e.target.value)}
                    placeholder="مثلاً: لپ‌تاپ، دوربین، کارگاه کوچک"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4 rounded-lg border p-4">
              <div className="flex items-center gap-2">
                <Target className="size-4 text-primary" aria-hidden="true" />
                <p className="text-sm font-semibold">اهداف و محدودیت‌ها</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="profile-prefs">ترجیح نوع پروژه</Label>
                  <Input
                    id="profile-prefs"
                    value={projectPreferences}
                    onChange={(e) => setProjectPreferences(e.target.value)}
                    placeholder="مثلاً: آنلاین، کم‌رفت‌وآمد، قابل خودکارسازی"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-constraints">محدودیت‌های زمانی و فنی</Label>
                  <Input
                    id="profile-constraints"
                    value={constraints}
                    onChange={(e) => setConstraints(e.target.value)}
                    placeholder="مثلاً: شاغل تمام‌وقت، اینترنت محدود"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-short">اهداف کوتاه‌مدت (۳ ماه)</Label>
                  <Input
                    id="profile-short"
                    value={shortTermGoals}
                    onChange={(e) => setShortTermGoals(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-long">اهداف بلندمدت (۱ سال+)</Label>
                  <Input
                    id="profile-long"
                    value={longTermGoals}
                    onChange={(e) => setLongTermGoals(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-languages">زبان‌ها</Label>
                  <Input
                    id="profile-languages"
                    value={languages}
                    onChange={(e) => setLanguages(e.target.value)}
                    placeholder="مثلاً: فارسی، انگلیسی مکاتباتی"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-region">بازهٔ بازار</Label>
                  <Input
                    id="profile-region"
                    value={marketRegion}
                    onChange={(e) => setMarketRegion(e.target.value)}
                    placeholder="مثلاً: ایران، جهانی، هر دو"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-payment">محدودیت‌های دریافت پول</Label>
                  <Input
                    id="profile-payment"
                    value={paymentConstraints}
                    onChange={(e) => setPaymentConstraints(e.target.value)}
                    placeholder="مثلاً: کارت بین‌المللی ندارم، درگاه پرداخت داخلی دارم"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-resources">منابع در دسترس</Label>
                  <Input
                    id="profile-resources"
                    value={availableResources}
                    onChange={(e) => setAvailableResources(e.target.value)}
                    placeholder="مثلاً: لایسنس نرم‌افزار، شبکهٔ تماس‌های حرفه‌ای"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">وضعیت تکمیل — شمارش واقعی فیلدهای پرشده</span>
                <span className="font-medium">
                  {formatFa(providedCount)} از {formatFa(14)}
                </span>
              </div>
              <Progress
                value={(providedCount / 14) * 100}
                aria-label={`تکمیل پروفایل: ${providedCount} از ۱۴`}
              />
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">
                  {settings?.profileCompletedAt
                    ? `آخرین ذخیرهٔ صریح پروفایل: ${formatDateTimeFa(settings.profileCompletedAt, settings?.timezone ?? "Asia/Tehran")}`
                    : "هنوز ذخیرهٔ صریحی ثبت نشده — با دکمهٔ ذخیره، ذخیره‌شدن را اینجا می‌بینید."}
                </p>
                <Button type="submit" disabled={profileBusy} className="h-11">
                  {profileBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
                  ذخیره پروفایل عملیاتی
                </Button>
              </div>
            </div>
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
        <CardContent className="space-y-2">
          {/* Decision #48 (owner request): the two #42 family sections are
              merged into ONE collapsible — all 21 presets in a single
              radiogroup, OfficeFlow pack first (owner priority). Family
              provenance survives as a small chip on each card. */}
          <Collapsible open={themesOpen} onOpenChange={setThemesOpen}>
            <CollapsibleTrigger
              aria-label={`${themesOpen ? "بستن" : "باز کردن"} تم‌ها`}
              className="group/trigger flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <ChevronDown
                className={cn(
                  "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
                  !themesOpen && "rotate-90"
                )}
                aria-hidden="true"
              />
              <span className="flex-1 text-sm font-semibold">تم‌ها</span>
              <span className="flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                <Sparkles className="size-3" aria-hidden="true" />
                OfficeFlow در صدر
              </span>
              <span className="shrink-0 text-[11px] font-medium text-muted-foreground" aria-hidden="true">
                {THEME_MERGED_PRESETS.length.toLocaleString("fa-IR")}
              </span>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div
                role="radiogroup"
                aria-label="تم‌ها — بستهٔ OfficeFlow در صدر"
                className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"
              >
                {THEME_MERGED_PRESETS.map((preset) => {
                  const active = themeValue === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => changeTheme(preset.value)}
                      aria-label={`${preset.label} — ${preset.description}${active ? " (تم فعلی)" : " (کلیک برای اعمال)"}`}
                      className={cn(
                        "group flex flex-col gap-2 rounded-xl border p-3 text-right transition-all duration-150 hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-ring",
                        active
                          ? "border-primary bg-primary/[0.04] ring-2 ring-primary/30"
                          : "hover:border-primary/40"
                      )}
                    >
                      <span
                        className="relative flex h-16 overflow-hidden rounded-lg border border-black/10 shadow-inner"
                        style={{ backgroundColor: preset.swatch[0] }}
                        aria-hidden="true"
                      >
                        <span className="w-5 shrink-0" style={{ backgroundColor: preset.swatch[1] }} />
                        <span className="flex flex-1 flex-col justify-center gap-1.5 px-2">
                          <span className="h-2 w-3/4 rounded-full" style={{ backgroundColor: preset.swatch[1] }} />
                          <span className="h-2 w-1/2 rounded-full" style={{ backgroundColor: preset.swatch[2] }} />
                          <span className="h-2 w-2/3 rounded-full bg-black/10" />
                        </span>
                        {active ? (
                          <span className="absolute left-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm">
                            <Check className="size-3" aria-hidden="true" />
                          </span>
                        ) : null}
                      </span>
                      <span className="flex items-start justify-between gap-1">
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-1">
                            <span
                              className={cn(
                                "shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold leading-none",
                                preset.family === "officeflow"
                                  ? "bg-primary/10 text-primary"
                                  : "bg-muted text-muted-foreground"
                              )}
                            >
                              {preset.family === "officeflow" ? "OfficeFlow" : "FocusOS"}
                            </span>
                            <span className="text-sm font-semibold leading-tight">
                              {preset.label}
                              {preset.value === "SYSTEM" && active && resolvedTheme
                                ? ` (فعلی: ${resolvedTheme === "dark" ? "تاریک" : "روشن"})`
                                : ""}
                            </span>
                          </span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">{preset.description}</span>
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </CollapsibleContent>
          </Collapsible>
          <p className="mt-3 text-xs text-muted-foreground">
            تم انتخابی بلافاصله اعمال می‌شود و در حساب شما ذخیره می‌گردد؛ «سیستم» با حالت روشن/تاریک دستگاه هماهنگ می‌ماند. بخش تم‌ها یکپارچه است و بستهٔ OfficeFlow در صدر فهرست می‌درخشد؛ دکمهٔ خورشید هدر هم همهٔ ۲۱ تم را به‌ترتیب همین فهرست می‌چرخاند.
            {" "}رنگ هر پالت فقط در همان کارت دیده می‌شود — عبور نشانگر یا پیمایش صفحه‌کلید روی کارت‌ها هرگز تم برنامه را عوض نمی‌کند؛ فقط کلیک (یا Enter روی کارت) تم را در کل برنامه اعمال می‌کند.
          </p>
        </CardContent>
      </Card>

      {/* Spoken feedback (decision #23) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Volume2 className="size-4" aria-hidden="true" />
            پاسخ صوتی پیام‌ها
          </CardTitle>
          <CardDescription>
            خواندن فارسی پیام‌های موفقیت و خطا با صدای دستگاه. راهنماهای صوتی صفحه‌ها مستقل از این تنظیم همیشه فعال‌اند.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">
            این تنظیم روی همین دستگاه ذخیره می‌شود؛ اگر دستگاه صدای فارسی نداشته باشد، پیام‌ها فقط نمایش داده می‌شوند.
          </p>
          <Switch
            checked={voiceFeedback}
            onCheckedChange={changeVoiceFeedback}
            aria-label="پاسخ صوتی پیام‌ها"
          />
        </CardContent>
      </Card>

      {/* Wave #66 — the professional speaker choice («انتخاب گویندهٔ حرفه‌ای»): */}
      {/* two pre-generated studio-quality packs + per-device preference.     */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Mic className="size-4" aria-hidden="true" />
            گویندهٔ راهنمای صوتی
          </CardTitle>
          <CardDescription>
            نمونهٔ هر گوینده را بشنوید و صدا را انتخاب کنید — هر دو با کیفیت استودیویی پیش‌تولید شده‌اند.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {VOICE_SPEAKERS.map((sp) => {
              const active = speaker === sp.id;
              const samplePlayingActive = samplePlaying === sp.id;
              return (
                <div
                  key={sp.id}
                  className={cn(
                    "rounded-lg border p-3 transition-colors",
                    active ? "border-primary bg-primary/5" : "border-border",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold">{sp.label}</p>
                      <p className="text-xs leading-5 text-muted-foreground">{sp.description}</p>
                      <p className="text-[11px] text-muted-foreground" dir="ltr">{sp.neural}</p>
                    </div>
                    <Button
                      type="button"
                      variant={samplePlayingActive ? "default" : "outline"}
                      size="icon"
                      className="size-9 shrink-0"
                      onClick={() => previewSpeaker(sp.id)}
                      aria-pressed={samplePlayingActive}
                      aria-label={samplePlayingActive ? "توقف نمونهٔ صدا" : `پخش نمونهٔ صدای ${sp.label}`}
                    >
                      {samplePlayingActive ? (
                        <Square className="size-4" aria-hidden="true" />
                      ) : (
                        <Play className="size-4" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                  <Button
                    type="button"
                    variant={active ? "default" : "outline"}
                    size="sm"
                    className="mt-3 h-9 w-full"
                    onClick={() => changeSpeaker(sp.id)}
                    aria-pressed={active}
                  >
                    {active ? (
                      <>
                        <Check className="size-4" aria-hidden="true" />
                        گویندهٔ فعلی
                      </>
                    ) : (
                      "انتخاب این گوینده"
                    )}
                  </Button>
                </div>
              );
            })}
          </div>
          <p className="text-xs leading-6 text-muted-foreground">
            انتخاب روی همین دستگاه ذخیره می‌شود؛ راهنماهای همهٔ صفحه‌ها از پخش بعدی با صدای انتخابی خوانده می‌شوند و پیام‌های صوتی پویا هم اگر صدای همان گوینده روی دستگاه موجود باشد از آن استفاده می‌کنند. اگر دستگاه صدای گویندهٔ انتخابی را نداشته باشد، بهترین صدای فارسی دستگاه جایگزین می‌شود — صدا قطع نمی‌شود و هیچ بخشی از کار نمی‌افتد.
          </p>
          {/* Wave #70 — the honest «گویش‌های دیگر» boundary, stated in the UI
              where the choice is made: the provider has exactly two REAL
              Persian voices; dialects do not exist to fabricate. */}
          <div className="rounded-lg border border-border bg-muted/40 p-3">
            <p className="text-xs font-semibold">پاسخ صادقانه دربارهٔ «گویش‌های دیگر»</p>
            <p className="mt-1 text-xs leading-6 text-muted-foreground">
              ارائه‌دهندهٔ صدای عصبی استودیویی در حال حاضر دقیقاً دو صدای واقعی فارسی دارد — دلارا و فرید، هر دو فارسی معیار. صدای عصبی برای گویش‌های منطقه‌ای (اصفهانی، شیرازی، خراسانی و …) یا گونه‌های خانوادهٔ فارسی مثل دری و کردی در هیچ ارائه‌دهندهٔ قابل‌دسترسی وجود ندارد؛ صدای زبان‌های دیگر (آذری، پشتو و …) هم با متن فارسی «لهجه» نمی‌سازد — صدای زبان اشتباه است، نه گویش. قرارداد صداقت فوکوس‌او‌اس اجازه نمی‌دهد گویش جعلی بسازیم؛ اگر ارائه‌دهنده روزی صدای فارسی واقعی تازه‌ای بیاورد، بلافاصله به‌عنوان گویندهٔ سوم اضافه می‌شود. تا آن زمان، نزدیک‌ترین تنظیم واقعی صدا — سرعت پخش — در کارت بعدی در اختیار شماست.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Wave #68 — caption-bar visibility (owner request: «در موبایل … نشان نده»).
          Device-local; default keeps the caption on desktop only. */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ScrollText className="size-4" aria-hidden="true" />
            نمایش متن راهنمای صوتی
          </CardTitle>
          <CardDescription>
            کادر متنِ راهنمای در حال پخش؛ پیش‌فرض حرفه‌ای: در موبایل نشان داده نمی‌شود و فقط صدا پخش می‌شود.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="settings-caption">کجا نشان داده شود؟</Label>
              <Select
                value={captionPref}
                onValueChange={(v) => changeVoiceCaption(v as VoiceCaptionPref)}
              >
                <SelectTrigger id="settings-caption" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="desktop">فقط دسکتاپ (پیش‌فرض حرفه‌ای)</SelectItem>
                  <SelectItem value="always">همیشه — روی همهٔ دستگاه‌ها</SelectItem>
                  <SelectItem value="never">هرگز — بدون کادر متن</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-xs leading-6 text-muted-foreground">
            این تنظیم روی همین دستگاه ذخیره می‌شود و بلافاصله اعمال می‌شود؛ پخش صدا به هیچ حالتی وابسته نیست — حتی با «هرگز»، خود راهنمای صوتی همان‌طور پخش می‌شود، فقط کادر متن حذف می‌شود. اگر دستگاه بی‌صدا است یا لازم است متن را بخوانید، «همیشه» را انتخاب کنید.
          </p>
        </CardContent>
      </Card>

      {/* Wave #70 — playback speed (the honest answer to «گویش‌های دیگر»):
          the same studio voice at a pace the listener chooses. Device-local;
          default stays the decision-#62 studio pace (1×). */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Gauge className="size-4" aria-hidden="true" />
            سرعت پخش راهنمای صوتی
          </CardTitle>
          <CardDescription>
            همان صدای استودیویی، با سرعتی که خودتان انتخاب می‌کنید — از پخش بعدی اعمال می‌شود و تغییرش وسط پخش هم بلافاصله اثر می‌گذارد.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="settings-voice-speed">چه سرعتی؟</Label>
              <Select
                value={speed}
                onValueChange={(v) => changeVoiceSpeed(v as VoiceSpeedId)}
              >
                <SelectTrigger id="settings-voice-speed" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0.75">آهسته — برای تمرکز و یادداشت‌برداری (۰٫۷۵×)</SelectItem>
                  <SelectItem value="1">ریتم استودیویی — پیش‌فرض (۱×)</SelectItem>
                  <SelectItem value="1.25">تندتر — برای مرور سریع (۱٫۲۵×)</SelectItem>
                  <SelectItem value="1.5">بسیار تند (۱٫۵×)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-xs leading-6 text-muted-foreground">
            این تنظیم روی همین دستگاه ذخیره می‌شود؛ راهنماهای صوتی از پخش بعدی با همین سرعت خوانده می‌شوند و اگر وسط پخش تغییرش دهید بلافاصله اثر می‌گذارد. پیام‌های صوتی پویا هم همان نسبت را روی ریتم آرام خودشان می‌گیرند و نمونهٔ صدای گوینده‌ها هم با همین سرعت پخش می‌شود. سرعت، صدای گوینده را عوض نمی‌کند — همان صدای واقعی استودیویی است که خودتان انتخاب کرده‌اید.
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

      {/* Wave #82 — adaptive persistence caps (backend-enforced ceilings). */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Gauge className="size-4" aria-hidden="true" />
            سقف‌های پایداری و یادگیری
          </CardTitle>
          <CardDescription>
            سقف شکست برای «هر راهبرد» است نه کل پروژه — بعد از سقف، تغییر روش الزامی می‌شود و بعد از چند راهبرد مستقل، تصمیم با شما.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="caps-per-strategy">شکست برای هر راهبرد (۱–۱۰)</Label>
              <Input
                id="caps-per-strategy"
                type="number"
                min={1}
                max={10}
                value={caps.attemptsPerStrategy}
                onChange={(e) => setCaps({ ...caps, attemptsPerStrategy: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="caps-strategies">راهبردهای مستقلِ ناموفق (۱–۱۰)</Label>
              <Input
                id="caps-strategies"
                type="number"
                min={1}
                max={10}
                value={caps.strategies}
                onChange={(e) => setCaps({ ...caps, strategies: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="caps-total">کل تلاش‌ها در هر دور (۱–۵۰)</Label>
              <Input
                id="caps-total"
                type="number"
                min={1}
                max={50}
                value={caps.totalAttempts}
                onChange={(e) => setCaps({ ...caps, totalAttempts: e.target.value })}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="caps-time">بودجهٔ زمان (دقیقه — ۰ یعنی بدون سقف)</Label>
              <Input
                id="caps-time"
                type="number"
                min={0}
                value={caps.timeBudget}
                onChange={(e) => setCaps({ ...caps, timeBudget: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="caps-cost">بودجهٔ هزینه (خرد پول — ۰ یعنی بدون سقف)</Label>
              <Input
                id="caps-cost"
                type="number"
                min={0}
                value={caps.costBudget}
                onChange={(e) => setCaps({ ...caps, costBudget: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="caps-escalation-stale">یادآور تصمیم معلق فرسوده (ساعت — ۰ یعنی خاموش)</Label>
            <Input
              id="caps-escalation-stale"
              type="number"
              min={0}
              max={720}
              value={caps.escalationStaleHours}
              onChange={(e) => setCaps({ ...caps, escalationStaleHours: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              اگر پس از عبور از مرز تصمیم انسانی، این ساعت‌ها بی‌تصمیم بمانید، ضربان سیستم فقط یادآور می‌دهد — هیچ اقدام خودکاری انجام نمی‌شود.
            </p>
          </div>
          <Button onClick={() => void saveCaps()} disabled={capsBusy} className="h-11">
            {capsBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
            ذخیرهٔ سقف‌ها
          </Button>
        </CardContent>
      </Card>

      {/* Wave #68 — focus timer settings (owner request: «در بخش تنظیمات قابل
          تغییر و ویرایش باشد»). Server-persisted on UserSettings; the focus
          page's duration chips, the initial length and the widget's daily
          goal all read from here. */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="size-4" aria-hidden="true" />
            تنظیمات تمرکز
          </CardTitle>
          <CardDescription>
            گزینه‌های طول جلسه، طول پیش‌فرض و هدف روزانهٔ تمرکز را خودتان تعیین کنید.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>گزینه‌های طول جلسه (دقیقه)</Label>
            <div className="flex flex-wrap gap-2">
              {focusDurationsList.map((m) => (
                <span
                  key={m}
                  className="inline-flex items-center gap-1 rounded-full border bg-muted/40 py-1 pl-1.5 pr-3 text-sm tabular-nums"
                >
                  {formatFa(m)}
                  <button
                    type="button"
                    onClick={() => removeFocusDuration(m)}
                    aria-label={`حذف گزینهٔ ${formatFa(m)} دقیقه`}
                    className="rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                type="number"
                min={5}
                max={240}
                step={5}
                value={newDuration}
                onChange={(e) => setNewDuration(e.target.value)}
                placeholder="مثلاً ۳۰"
                aria-label="طول جلسهٔ جدید (دقیقه)"
                className="w-36"
              />
              <Button type="button" variant="outline" onClick={addFocusDuration} className="h-10">
                <Plus className="size-4" aria-hidden="true" />
                افزودن
              </Button>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="settings-focus-default">طول پیش‌فرض جلسه</Label>
              <Select value={focusDefault} onValueChange={setFocusDefault}>
                <SelectTrigger id="settings-focus-default" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {focusDurationsList.map((m) => (
                    <SelectItem key={m} value={String(m)}>
                      {formatFa(m)} دقیقه
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="settings-focus-goal">هدف روزانهٔ تمرکز (دقیقه)</Label>
              <Input
                id="settings-focus-goal"
                type="number"
                min={0}
                max={960}
                step={5}
                value={focusGoal}
                onChange={(e) => setFocusGoal(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                صفر = بدون هدف؛ در ویجت «در یک نگاه» کنار ساعتِ صفحهٔ تمرکز پیشرفت هدف دیده می‌شود.
              </p>
            </div>
          </div>
          <Button onClick={() => void saveFocusPrefs()} disabled={focusBusy} className="h-11">
            {focusBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
            ذخیرهٔ تنظیمات تمرکز
          </Button>
        </CardContent>
      </Card>

      {/* Wave #69 — AI agent settings (owner request: ایجنت هوشمند + کلید قطع
          اضطراری). Self-contained card: mode ladder, prefs, kill switch. */}
      <AgentSettingsCard />

      {/* Wave #74 — real phone delivery (owner request: «نوفیکشن روی پیام روی
          گوشی می‌آید؟»). Self-contained card: honest support matrix, enable,
          REAL test send, per-device delivery bookkeeping. */}
      <PushSettingsCard />

      {/* Wave #84 — «وضعیت هوش مصنوعی را در بخش تنظیمات ادغام کن»: the
          former standalone /ai-status page is now this self-contained card
          (same honest payload from /api/ai/status, same ai-status voice
          clip) — one home for AI transparency, right after the agent card. */}
      <AiStatusPanel />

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
          <CardDescription>
            گذرواژه باید حداقل ۱۰ نویسه و شامل حرف و رقم باشد. با تغییر گذرواژه، همهٔ نشست‌های دستگاه‌های دیگر بلافاصله باطل می‌شوند و نشست همین دستگاه تازه‌سازی می‌شود.
          </CardDescription>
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

      {/* Wave 0.28.0 — recovery codes: the in-app path back into a locked-out
          account. Codes are shown ONCE at generation (the server keeps only
          PBKDF2 hashes and can never re-show them); rotation requires the
          current password; revocation is a two-step destructive confirm. */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1.5">
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="size-4" aria-hidden="true" />
                کدهای بازیابی
              </CardTitle>
              <CardDescription>
                هشت کد یک‌بارمصرف برای زمانی که گذرواژه‌تان یادتان نیست — هر کد فقط یک بار کار می‌کند و فقط هنگام ساخت نشان داده می‌شود؛ سرور فقط مقدار هش‌شده را نگه می‌دارد و دیگر نمی‌تواند کدها را نشان دهد.
              </CardDescription>
            </div>
            <VoiceGuide clip="recovery-codes" compact className="mt-1" />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {recoveryError ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5">
              <p className="flex items-center gap-2 text-sm text-destructive">
                <TriangleAlert className="size-4" aria-hidden="true" />
                بارگیری وضعیت کدها ناموفق بود — این «خالی» نیست، خطاست.
              </p>
              <Button variant="outline" size="sm" onClick={() => void loadRecoveryCounts()}>
                <RefreshCw className="size-4" aria-hidden="true" />
                تلاش دوباره
              </Button>
            </div>
          ) : recoveryCounts === null ? (
            <Skeleton className="h-10 w-56" />
          ) : (
            <p className="text-sm text-muted-foreground">
              وضعیت واقعی: {formatFa(recoveryCounts.total)} کد — {formatFa(recoveryCounts.used)} استفاده‌شده — {formatFa(recoveryCounts.unused)} باقی‌مانده
            </p>
          )}
          {recoveryCodesShown ? (
            <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
              <p className="flex items-center gap-2 text-sm font-medium text-destructive">
                <TriangleAlert className="size-4" aria-hidden="true" />
                این کدها فقط همین یک بار نمایش داده می‌شوند — همین حالا ذخیره‌شان کنید.
              </p>
              <ul className="grid gap-1.5 sm:grid-cols-2" dir="ltr">
                {recoveryCodesShown.map((code) => (
                  <li key={code} className="font-mono text-sm tracking-wider">
                    {code}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => void copyRecoveryCodes()}>
                  <Check className="size-4" aria-hidden="true" />
                  کپی همه
                </Button>
                <Button variant="outline" size="sm" onClick={downloadRecoveryTxt}>
                  <DownloadCloud className="size-4" aria-hidden="true" />
                  دانلود TXT
                </Button>
                <Button variant="outline" size="sm" onClick={() => setRecoveryCodesShown(null)}>
                  <X className="size-4" aria-hidden="true" />
                  بستن و پنهان‌کردن
                </Button>
              </div>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <div className="space-y-2">
              <Label htmlFor="recovery-password">گذرواژهٔ فعلی (برای ساخت کدهای جدید)</Label>
              <Input
                id="recovery-password"
                type="password"
                dir="ltr"
                autoComplete="current-password"
                value={recoveryPassword}
                onChange={(e) => setRecoveryPassword(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void generateRecoveryCodes()} disabled={recoveryBusy} className="h-11">
                {recoveryBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="size-4" aria-hidden="true" />}
                ساخت کدهای جدید
              </Button>
              <Button
                variant="outline"
                disabled={recoveryRevokeBusy || !recoveryCounts || recoveryCounts.total === 0}
                onClick={() => setRecoveryRevokeOpen(true)}
                className="h-11 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                {recoveryRevokeBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Trash2 className="size-4" aria-hidden="true" />}
                باطل‌کردن همهٔ کدها
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={recoveryRevokeOpen}
        onOpenChange={setRecoveryRevokeOpen}
        title="باطل‌کردن همهٔ کدهای بازیابی"
        description="همهٔ کدهای بازیابی این حساب باطل می‌شوند و هیچ‌کدام دیگر کار نمی‌کنند — اگر گذرواژه‌تان را فراموش کنید و کد دیگری نداشته باشید، فقط مسیر ایمیل باقی می‌ماند. ادامه می‌دهید؟"
        confirmLabel="بله، همه را باطل کن"
        destructive
        onConfirm={revokeRecoveryCodes}
      />

      {/* Audit trail (Phase E) — Phase H: real page navigation + server-side
          action filter + honest total. Read-only view of the user's own log */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ScrollText className="size-4" aria-hidden="true" />
            دفتر رخدادهای امنیتی
          </CardTitle>
          <CardDescription>
            عملیات حساس حساب شما فقط‌خواندنی ثبت می‌شود؛ این فهرست آخرین رخدادهای واقعی است — رخداد ناشناخته با نام خام نمایش داده می‌شود، هرگز ساختگی نمی‌شود.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <label htmlFor="audit-filter" className="text-sm text-muted-foreground">
              فیلتر رخداد:
            </label>
            <Select
              value={auditFilter || "__all__"}
              onValueChange={(v) => setAuditFilter(v === "__all__" ? "" : v)}
              disabled={auditLoading}
            >
              <SelectTrigger id="audit-filter" className="w-56">
                <SelectValue aria-label="فیلتر دفتر رخدادها" />
              </SelectTrigger>
              <SelectContent>
                {AUDIT_FILTERS.map((f) => (
                  <SelectItem key={f.value || "__all__"} value={f.value || "__all__"}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {auditLoading && auditEvents.length === 0 ? (
            <Skeleton className="h-24 w-full" />
          ) : auditError && auditEvents.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5">
              <p className="flex items-center gap-2 text-sm text-destructive">
                <TriangleAlert className="size-4" aria-hidden="true" />
                بارگیری رخدادها ناموفق بود — فهرست واقعی در دسترس نیست؛ این «خالی» نیست، خطاست.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void loadAudit(auditPage, auditFilter)}
                disabled={auditLoading}
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                تلاش دوباره
              </Button>
            </div>
          ) : auditEvents.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {auditFilter
                ? "با این فیلتر رخدادی یافت نشد؛ فیلتر دیگری برگزینید یا «همهٔ رخدادها» را انتخاب کنید."
                : "هنوز رخدادی ثبت نشده است؛ با کار کردن در سیستم، عملیات حساس این‌جا دیده می‌شود."}
            </p>
          ) : (
            <div className="space-y-3">
              <div className="max-h-96 overflow-y-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>رخداد</TableHead>
                      <TableHead>موضوع</TableHead>
                      <TableHead>زمان</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {auditEvents.map((ev) => (
                      <TableRow key={ev.id}>
                        <TableCell className="font-medium">{auditActionLabel(ev.action)}</TableCell>
                        <TableCell className="text-muted-foreground">{ev.entity ?? "—"}</TableCell>
                        <TableCell>{formatDateFa(ev.createdAt, settings?.timezone ?? "Asia/Tehran")}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Pager
                info={{
                  page: auditPage,
                  pageSize: 15,
                  hasMore: auditHasMore,
                  ...(auditTotal !== null ? { total: auditTotal } : {}),
                }}
                onPage={(p) => void loadAudit(p, auditFilter)}
                disabled={auditLoading}
              />
              <p className="text-xs text-muted-foreground">
                این دفتر از طریق API قابل ویرایش یا حذف نیست؛ صفحه‌بندی روی دادهٔ واقعی کار می‌کند — «صفحهٔ بعدی» فقط وقتی فعال است که صفحهٔ واقعی بعدی وجود داشته باشد و تعداد کل، شمارش واقعی رخدادهای منطبق با فیلتر است.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Backups */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <DatabaseBackup className="size-4" aria-hidden="true" />
            پشتیبان‌گیری کامل حساب
          </CardTitle>
          <CardDescription>
            «دریافت پشتیبان JSON» کل داده‌های شماست — همه‌ی بخش‌ها با هم: ایده‌ها، امتیازها، پروژه‌ها،
            وظایف، زمان‌ها، جلسات تمرکز، آزمایش‌ها، ریسک‌ها، مالی، تصمیم‌ها، بازنگری‌ها، فرصت‌ها،
            نوتفیکشن‌ها و تاریخچهٔ تحلیل. داده‌ی شما مال شماست؛ خروجی بگیرید یا پشتیبان قبلی را بازیابی کنید.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-wrap items-end gap-3">
            <Button onClick={() => void exportBackup("json")} disabled={downloadBusy} className="h-11">
              {downloadBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <DownloadCloud className="size-4" aria-hidden="true" />}
              دریافت پشتیبان کامل (JSON)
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
              {/* Wave #75 — Persian-labeled file picker (the browser-default
                  «No file chosen / Choose File» was English text leaking into
                  the RTL template). The input stays fully functional and
                  keyboard/AT reachable; only its visual shell changed. */}
              <input
                id="backup-restore-file"
                type="file"
                accept=".json"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setRestoreFileName(f ? f.name : null);
                  void onRestoreFile(f);
                }}
                className="sr-only"
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  disabled={restoreBusy}
                  onClick={() => document.getElementById("backup-restore-file")?.click()}
                >
                  <FileUp className="size-4" aria-hidden="true" />
                  انتخاب فایل JSON
                </Button>
                <span className="min-w-0 max-w-56 truncate text-sm text-muted-foreground">
                  {restoreFileName ?? "فایلی انتخاب نشده است"}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">تاریخچه پشتیبان‌ها</p>
            {backupsLoading ? (
              <Skeleton className="h-24 w-full" />
            ) : backupsError && backups.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5">
                <p className="flex items-center gap-2 text-sm text-destructive">
                  <TriangleAlert className="size-4" aria-hidden="true" />
                  بارگیری تاریخچه ناموفق بود — «پشتیبانی ثبت نشده» نیست؛ خطاست.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void loadBackups()}
                  disabled={backupsLoading}
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                  تلاش دوباره
                </Button>
              </div>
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

      {/* Decision #43 — sample workspace: learn the product on real-looking
          data, or wipe the marker-scoped sample rows when done. */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <FlaskConical className="size-4" aria-hidden="true" />
            دادهٔ نمونهٔ دمو
          </CardTitle>
          <CardDescription>
            یک فضای کاری کامل نمونه (ایده، پروژه، وظیفه، ریسک، مالی و آزمایش) بارگذاری می‌کند تا محصول را روی دادهٔ واقعی‌نما بشناسی. همهٔ ردیف‌های نمونه پیشوند «نمونه — » دارند و پاک‌سازی فقط همان‌ها را حذف می‌کند؛ توجه: اگر خودت داخل پروژهٔ نمونه دادهٔ تازه ساخته باشی، آن داده با حذف پروژهٔ نمونه همراهش می‌رود.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button onClick={() => void seedDemo()} disabled={demoBusy !== null} className="h-11">
            {demoBusy === "seed" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="size-4" aria-hidden="true" />
            )}
            بارگذاری دادهٔ نمونه
          </Button>
          <Button
            variant="outline"
            onClick={() => void clearDemo()}
            disabled={demoBusy !== null}
            className="h-11"
          >
            {demoBusy === "clear" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="size-4" aria-hidden="true" />
            )}
            پاک‌سازی دادهٔ نمونه
          </Button>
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

      {/* Wave #84 — «برگرداندن به تنظیمات کارخانه»: the honest danger-zone
          card. The dialog names EXACTLY what resets and what survives — no
          surprise data loss is possible (the endpoint carries no delete). */}
      <Card className="border-destructive/40">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Undo2 className="size-4 text-destructive" aria-hidden="true" />
            بازگشت به تنظیمات کارخانه
          </CardTitle>
          <CardDescription>
            همهٔ تنظیمات به پیش‌فرض اولیه برمی‌گردد: ظاهر، منطقهٔ زمانی، ظرفیت روزانه، ارز، تنظیمات تمرکز،
            حالت ایجنت (خاموش)، سقف‌های پایداری و یادگیری و پروفایل عملیاتی شخصی. تنظیمات صوتی همین دستگاه
            (گوینده، سرعت، زیرنویس، پاسخ صوتی) هم به پیش‌فرض برمی‌گردد. ایده‌ها، پروژه‌ها، وظایف، تلاش‌های
            «اجرا و یادگیری»، مالی و کل حساب شما دست‌نخورده می‌مانند — این عملیات هیچ داده‌ای حذف نمی‌کند و
            کلید قطع اضطراری ایجنت در صورت فعال‌بودن حفظ می‌شود.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => setFactoryResetOpen(true)}
            disabled={factoryResetBusy}
            className="h-11 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            {factoryResetBusy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <TriangleAlert className="size-4" aria-hidden="true" />
            )}
            بازگشت به تنظیمات کارخانه
          </Button>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={factoryResetOpen}
        onOpenChange={setFactoryResetOpen}
        title="بازگشت به تنظیمات کارخانه"
        description="تمام تنظیمات به پیش‌فرض کارخانه بازمی‌گردد و این عمل در دفتر رخدادها ثبت می‌شود. هیچ دادهٔ کاری حذف نمی‌شود؛ برگرداندن هر تنظیم به سلیقهٔ فعلی، دستی و دوباره انجام می‌شود. ادامه می‌دهید؟"
        confirmLabel="بله، بازگشت به کارخانه"
        onConfirm={factoryReset}
      />

      {/* Wave #90 — «پاک کردن تمام موارد ایجاد شده»: the ONE-click wipe of
          every created business row. The dialog names EXACTLY what is
          deleted and what survives — no surprise loss; the audit trail and
          backups remain as the honest trail and the only undo path. */}
      <Card className="border-destructive/40">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Trash2 className="size-4 text-destructive" aria-hidden="true" />
            پاک‌سازی همهٔ داده‌ها
          </CardTitle>
          <CardDescription>
            همهٔ موارد ساخته‌شده در یک عملیات اتمیک حذف می‌شوند: ایده‌ها و امتیازهایشان، پروژه‌ها با
            همهٔ اهداف، فازها، نقاط عطف، تحویل‌دادنی‌ها، اقلام اجرا و پژوهش‌ها، وظایف با چک‌لیست،
            وابستگی‌ها، تلاش‌ها، توقف‌ها، جلسات تمرکز و ثبت زمان، برنامه‌های روزانه، آزمایش‌ها،
            ریسک‌ها، تصمیم‌ها، اسناد، تراکنش‌های مالی، فرصت‌ها و تحلیل‌های رادار، بازنگری‌های هفتگی
            و نوتیفیکیشن‌ها. حساب شما، تنظیمات، دفتر رخدادها، پشتیبان‌ها، آمار مصرف هوش مصنوعی و
            اشتراک نوتیفیکیشن دستگاه‌ها دست‌نخورده می‌مانند.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => setWipeAllOpen(true)}
            disabled={wipeAllBusy}
            className="h-11 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            {wipeAllBusy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="size-4" aria-hidden="true" />
            )}
            پاک‌سازی همهٔ داده‌ها
          </Button>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={wipeAllOpen}
        onOpenChange={setWipeAllOpen}
        title="پاک‌سازی همهٔ داده‌ها"
        description="همهٔ ایده‌ها، پروژه‌ها، وظایف، برنامه‌ها، مالی و دانش ثبت‌شده برای همیشه حذف می‌شود؛ بازگرداندن فقط با بازیابی پشتیبان ممکن است. این عمل در دفتر رخدادها ثبت می‌شود. ادامه می‌دهید؟"
        confirmLabel="بله، همه را پاک کن"
        destructive
        onConfirm={wipeAllData}
      />
    </div>
  );
}
