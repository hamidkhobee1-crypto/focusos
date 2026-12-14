"use client";

import * as React from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  Eye,
  GitCompare,
  GitMerge,
  Lightbulb,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Sparkles,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { useSettings } from "@/components/shared/settings-context";
import { Pager, type PagerInfo } from "@/components/shared/pager";
import { StatusBadge } from "@/components/shared/status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ApiClientError, api } from "@/components/shared/api-client";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { formatFa, formatDateTimeFa } from "@/components/shared/format";
import { IdeaGlanceDialog } from "@/components/ideas/idea-glance-dialog";
import type {
  DuplicatePair,
  Idea,
  IdeaCompareItem,
  IdeaCompareResponse,
  IdeaCompetitorEntry,
  IdeaFeatureEntry,
  IdeaRevenuePathEntry,
  MergePreview,
  ResearchLink,
  SimilarIdea,
} from "@/components/shared/api-types";
import { BUCKET_LABELS } from "@/components/shared/scoring-criteria";
// Wave #56 — the pure comparison builder shapes the side-by-side table from
// the STORED score rows; the page never recomputes or invents a number.
// Wave #59 — the deep-profile table joins the board: stored #57 rows shown
// verbatim, never ranked (a qualitative list has no honest winner).
import {
  buildDeepProfileComparison,
  buildIdeaComparison,
  type DeepProfileIdeaInput,
} from "@/modules/ideas/comparison";
import { VoiceGuide } from "@/components/shared/voice-guide";
import { IDEA_CATEGORIES, type IdeaAutofill } from "@/lib/ai/helpers";

function parseTags(idea: Pick<Idea, "tags">): string[] {
  if (Array.isArray(idea.tags)) return idea.tags;
  try {
    const parsed: unknown = JSON.parse(idea.tags);
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === "string") : [];
  } catch {
    return [];
  }
}

function parseLinks(idea: Pick<Idea, "researchLinks">): ResearchLink[] {
  if (Array.isArray(idea.researchLinks)) return idea.researchLinks;
  try {
    const parsed: unknown = JSON.parse(idea.researchLinks);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (l): l is ResearchLink =>
        !!l &&
        typeof l === "object" &&
        typeof (l as Record<string, unknown>).title === "string" &&
        typeof (l as Record<string, unknown>).url === "string"
    );
  } catch {
    return [];
  }
}

/* ── Wave 57 — the deep idea profile (revenue paths / features / competitors).
   Wave 67 — the profile goes COMPREHENSIVE: idea-level strengths and
   weaknesses (each drawback with its fix path), the probable production
   structure and the probable advertising / customer-acquisition ways.
   Stored as JSON in DB; the API may return the raw string or a parsed array —
   these defensive readers degrade to an empty array, never a guess. ── */

interface IdeaFeatureRow {
  title: string;
  detail: string;
}
interface IdeaRevenuePathRow {
  model: string;
  pricing: string;
  notes: string;
}
interface IdeaCompetitorRow {
  name: string;
  url: string;
  capabilities: string;
  pros: string;
  cons: string;
}
interface IdeaStrengthRow {
  point: string;
  why: string;
}
interface IdeaWeaknessRow {
  point: string;
  fix: string;
}
interface IdeaProductionStepRow {
  stage: string;
  detail: string;
}
interface IdeaAdvertisingChannelRow {
  channel: string;
  tactic: string;
  notes: string;
}
interface IdeaAcquisitionChannelRow {
  channel: string;
  approach: string;
  notes: string;
}

function parseDeepRows(value: unknown, key: string): Array<Record<string, string>> {
  let arr: unknown = value;
  if (typeof value === "string") {
    try {
      arr = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  const rows: Array<Record<string, string>> = [];
  for (const e of arr) {
    if (!e || typeof e !== "object" || Array.isArray(e)) continue;
    const rec = e as Record<string, unknown>;
    if (typeof rec[key] !== "string") continue;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(rec)) {
      if (typeof v === "string") out[k] = v;
    }
    rows.push(out);
  }
  return rows;
}

const parseFeatureRows = (v: unknown) => parseDeepRows(v, "title") as unknown as IdeaFeatureRow[];
const parseRevenuePathRows = (v: unknown) => parseDeepRows(v, "model") as unknown as IdeaRevenuePathRow[];
const parseCompetitorRows = (v: unknown) => parseDeepRows(v, "name") as unknown as IdeaCompetitorRow[];
// Wave 67 — the comprehensive families use the same defensive reader.
const parseStrengthRows = (v: unknown) => parseDeepRows(v, "point") as unknown as IdeaStrengthRow[];
const parseWeaknessRows = (v: unknown) => parseDeepRows(v, "point") as unknown as IdeaWeaknessRow[];
const parseProductionStepRows = (v: unknown) => parseDeepRows(v, "stage") as unknown as IdeaProductionStepRow[];
const parseAdvertisingRows = (v: unknown) => parseDeepRows(v, "channel") as unknown as IdeaAdvertisingChannelRow[];
const parseAcquisitionRows = (v: unknown) => parseDeepRows(v, "channel") as unknown as IdeaAcquisitionChannelRow[];

interface IdeaFormState {
  title: string;
  description: string;
  problem: string;
  targetCustomer: string;
  revenueModel: string;
  capitalNotes: string;
  difficultyNotes: string;
  riskNotes: string;
  category: string;
  tagsInput: string;
  links: ResearchLink[];
  // Wave 57 — the deep profile rows (manual cap 8, mirrors the API contract).
  revenuePaths: IdeaRevenuePathRow[];
  features: IdeaFeatureRow[];
  competitors: IdeaCompetitorRow[];
  // Wave 67 — the comprehensive profile rows (same manual cap 8).
  strengths: IdeaStrengthRow[];
  weaknesses: IdeaWeaknessRow[];
  productionSteps: IdeaProductionStepRow[];
  advertisingChannels: IdeaAdvertisingChannelRow[];
  acquisitionChannels: IdeaAcquisitionChannelRow[];
}

/** AI intake proposal — everything here is EXTRACTED until user-confirmed. */
interface IntakeProposal {
  title: string;
  description: string;
  problem: string;
  targetCustomer: string;
  revenueModel: string;
  capitalNotes: string;
  difficultyNotes: string;
  riskNotes: string;
  category: string;
  tags: string[];
  // Wave 57 — the deep-profile drafts (empty array = honestly unknown).
  revenuePaths: Array<{ model: string; pricing: string; notes: string }>;
  features: Array<{ title: string; detail: string }>;
  competitors: Array<{ name: string; url: string; capabilities: string; pros: string; cons: string }>;
  // Wave 67 — the comprehensive-profile drafts (same honest-optional shape).
  strengths: Array<{ point: string; why: string }>;
  weaknesses: Array<{ point: string; fix: string }>;
  productionSteps: Array<{ stage: string; detail: string }>;
  advertisingChannels: Array<{ channel: string; tactic: string; notes: string }>;
  acquisitionChannels: Array<{ channel: string; approach: string; notes: string }>;
  unknowns: string[];
  questions: string[];
  confidence: number;
}

/** The deep-profile array keys that appear in the intake review as sections. */
type DeepProfileKey =
  | "revenuePaths"
  | "features"
  | "competitors"
  | "strengths"
  | "weaknesses"
  | "productionSteps"
  | "advertisingChannels"
  | "acquisitionChannels";

const INTAKE_FIELD_LABELS: {
  key: keyof Omit<
    IntakeProposal,
    | "tags"
    | "unknowns"
    | "questions"
    | "confidence"
    | "revenuePaths"
    | "features"
    | "competitors"
    | "strengths"
    | "weaknesses"
    | "productionSteps"
    | "advertisingChannels"
    | "acquisitionChannels"
  >;
  label: string;
}[] = [
  { key: "description", label: "توضیح" },
  { key: "problem", label: "مسئله" },
  { key: "targetCustomer", label: "مشتری هدف" },
  { key: "revenueModel", label: "مدل درآمد" },
  { key: "capitalNotes", label: "سرمایه لازم" },
  { key: "difficultyNotes", label: "سخت‌ترین بخش اجرا" },
  { key: "riskNotes", label: "ریسک‌ها" },
  { key: "category", label: "دسته‌بندی" },
];

const UNKNOWN_LABELS: Record<string, string> = {
  problem: "مسئله",
  targetCustomer: "مشتری هدف",
  revenueModel: "مدل درآمد",
  capital: "سرمایه",
  risk: "ریسک",
  difficulty: "دشواری اجرا",
  features: "امکانات ایده",
  competitors: "رقبا",
  revenuePaths: "راه‌های درآمدی",
  strengths: "مزیت‌های ایده",
  weaknesses: "معایب و راه رفع",
  production: "ساختار تولید",
  advertising: "راه‌های تبلیغات",
  acquisition: "راه‌های مشتری‌گیری",
};

/** Provenance tags the reviewer can assign per field beyond the confirm
 *  toggle — the 7-tag vocabulary (default = follow the confirm checkbox). */
const INTAKE_TAG_OPTIONS = [
  { value: "DEFAULT", label: "پیش‌فرض" },
  { value: "UNKNOWN", label: "نامشخص" },
  { value: "REJECTED", label: "ردشده" },
  { value: "RESEARCHED", label: "تحقیق‌شده" },
  { value: "INFERRED", label: "استنباطی" },
  { value: "ESTIMATED", label: "برآوردی" },
] as const;

const emptyForm: IdeaFormState = {
  title: "",
  description: "",
  problem: "",
  targetCustomer: "",
  revenueModel: "",
  capitalNotes: "",
  difficultyNotes: "",
  riskNotes: "",
  category: "",
  tagsInput: "",
  links: [],
  revenuePaths: [],
  features: [],
  competitors: [],
  strengths: [],
  weaknesses: [],
  productionSteps: [],
  advertisingChannels: [],
  acquisitionChannels: [],
};

function ideaToForm(idea: Idea): IdeaFormState {
  return {
    title: idea.title,
    description: idea.description,
    problem: idea.problem,
    targetCustomer: idea.targetCustomer,
    revenueModel: idea.revenueModel,
    capitalNotes: idea.capitalNotes,
    difficultyNotes: idea.difficultyNotes,
    riskNotes: idea.riskNotes,
    category: idea.category,
    tagsInput: parseTags(idea).join("، "),
    links: parseLinks(idea),
    revenuePaths: parseRevenuePathRows(idea.revenuePaths),
    features: parseFeatureRows(idea.features),
    competitors: parseCompetitorRows(idea.competitors),
    strengths: parseStrengthRows(idea.strengths),
    weaknesses: parseWeaknessRows(idea.weaknesses),
    productionSteps: parseProductionStepRows(idea.productionSteps),
    advertisingChannels: parseAdvertisingRows(idea.advertisingChannels),
    acquisitionChannels: parseAcquisitionRows(idea.acquisitionChannels),
  };
}

export default function IdeasPage() {
  // Wave #66 — Jalali dates on the inbox cards follow the account timezone.
  const { settings } = useSettings();
  const tz = settings?.timezone ?? "Asia/Tehran";
  const [ideas, setIdeas] = React.useState<Idea[]>([]);
  const [hasMoreIdeas, setHasMoreIdeas] = React.useState(false);
  const [ideaPage, setIdeaPage] = React.useState(1);
  const [ideaPager, setIdeaPager] = React.useState<PagerInfo | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [searchInput, setSearchInput] = React.useState("");
  const q = useDebouncedValue(searchInput, 300);
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [categoryInput, setCategoryInput] = React.useState("");
  const [selectedTags, setSelectedTags] = React.useState<string[]>([]);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  // Wave #66 — the read-first inbox: card tap opens the comprehensive
  // «نمایش در یک نگاه» dialog; the pencil still goes straight to the form.
  const [glanceOpen, setGlanceOpen] = React.useState(false);
  const [glanceTarget, setGlanceTarget] = React.useState<Idea | null>(null);
  const [form, setForm] = React.useState<IdeaFormState>(emptyForm);
  const [saving, setSaving] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<Idea | null>(null);
  const [similarIdeas, setSimilarIdeas] = React.useState<SimilarIdea[]>([]);
  // Merge flow (فاز B + ارتقای پیش‌نمایش): pick → similar list → FULL preview
  // (exact field-by-field plan from the dry-run API) → confirm → merge.
  const [similarOpen, setSimilarOpen] = React.useState(false);
  const [similarTarget, setSimilarTarget] = React.useState<Idea | null>(null);
  const [similarCandidates, setSimilarCandidates] = React.useState<SimilarIdea[]>([]);
  const [similarLoading, setSimilarLoading] = React.useState(false);
  const [mergeTarget, setMergeTarget] = React.useState<{
    primaryId: string;
    primaryTitle: string;
    absorbId: string;
    absorbTitle: string;
  } | null>(null);
  const [mergePreview, setMergePreview] = React.useState<MergePreview | null>(null);
  const [mergePreviewState, setMergePreviewState] = React.useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  // Merge executes only while this is false — a double-click or a click during
  // the request can never fire two merges (decision #37).
  const [merging, setMerging] = React.useState(false);
  // Duplicate scanner (دوگانه‌یاب): whole-backlog pair scan → merge any pair.
  const [dupOpen, setDupOpen] = React.useState(false);
  const [dupLoading, setDupLoading] = React.useState(false);
  const [dupPairs, setDupPairs] = React.useState<DuplicatePair[]>([]);
  // Wave #56 — the comparison board: 2–4 stored score rows side by side.
  // Nothing auto-compares: the user picks the ideas, the board renders the
  // stored numbers with honest «نامشخص» cells and no fabricated winner.
  const [compareOpen, setCompareOpen] = React.useState(false);
  const [compareLoading, setCompareLoading] = React.useState(false);
  const [compareItems, setCompareItems] = React.useState<IdeaCompareItem[]>([]);
  const [compareSelected, setCompareSelected] = React.useState<string[]>([]);
  const comparison = buildIdeaComparison(
    compareSelected
      .map((id) => compareItems.find((i) => i.id === id))
      .filter((i): i is IdeaCompareItem => !!i)
  );
  // Wave #59 — the same selected rows, through the deep-profile builder.
  // Defensive default for any response shape that predates the deep table:
  // missing deep arrays degrade to honest empties, never a crash.
  const deepComparison = buildDeepProfileComparison(
    compareSelected
      .map((id) => compareItems.find((i) => i.id === id))
      .filter((i): i is IdeaCompareItem => !!i)
      .map(
        (i): DeepProfileIdeaInput => ({
          id: i.id,
          title: i.title,
          revenuePaths: i.deepProfile?.revenuePaths ?? [],
          features: i.deepProfile?.features ?? [],
          competitors: i.deepProfile?.competitors ?? [],
          // Wave 67 — the comprehensive families ride the deep board too
          // (old responses without them degrade to honest empties).
          strengths: i.deepProfile?.strengths ?? [],
          weaknesses: i.deepProfile?.weaknesses ?? [],
          productionSteps: i.deepProfile?.productionSteps ?? [],
          advertisingChannels: i.deepProfile?.advertisingChannels ?? [],
          acquisitionChannels: i.deepProfile?.acquisitionChannels ?? [],
        })
      )
  );
  const [autofilling, setAutofilling] = React.useState(false);
  const [autofilled, setAutofilled] = React.useState<ReadonlySet<string>>(new Set());

  // ── Smart Intake: one sentence → AI proposal → user review → save ──
  const [intakeOpen, setIntakeOpen] = React.useState(false);
  const [intakeSentence, setIntakeSentence] = React.useState("");
  const [intakeLoading, setIntakeLoading] = React.useState(false);
  const [intake, setIntake] = React.useState<{ proposal: IntakeProposal; similarIdeas: SimilarIdea[] } | null>(null);
  const [intakeConfirmed, setIntakeConfirmed] = React.useState<ReadonlySet<string>>(new Set());
  const [intakeAnswers, setIntakeAnswers] = React.useState<Record<string, string>>({});
  // Per-field provenance override from the review UI (DEFAULT = follow confirm
  // checkbox); RESEARCHED carries a mandatory source URL.
  const [intakeFieldTags, setIntakeFieldTags] = React.useState<Record<string, string>>({});
  const [intakeSourceUrls, setIntakeSourceUrls] = React.useState<Record<string, string>>({});
  const [intakeSaving, setIntakeSaving] = React.useState(false);

  // Deep-link support (decision #41): /ideas?q=<عنوان> — the command palette
  // lands the user directly on a filtered list. Client-only read keeps the
  // page statically renderable (no useSearchParams bailout).
  React.useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qParam = params.get("q");
      if (qParam?.trim()) setSearchInput(qParam.trim());
      // Wave #60 — dashboard hand-off: /ideas?intake=<جمله> opens the Smart
      // Intake dialog with the sentence prefilled. The user still presses
      // «تولید هوشمند ایده» themselves — no AI call without explicit intent,
      // and the review/confirm/save flow below stays the only save path.
      const intakeParam = params.get("intake");
      if (intakeParam && intakeParam.trim().length >= 10) {
        setIntake(null);
        setIntakeConfirmed(new Set());
        setIntakeAnswers({});
        setIntakeFieldTags({});
        setIntakeSourceUrls({});
        setIntakeOpen(true);
        setIntakeSentence(intakeParam.trim());
      }
    } catch {
      // URL parsing unavailable — ignore.
    }
     
  }, []);

  // Track the filters the last fetch used: a filter change always means page 1
  // IN THE SAME request (decision #37). The old reset-effect fired a
  // stale-page fetch and then a page-1 fetch — two round-trips per keystroke.
  const lastFiltersRef = React.useRef({ q, statusFilter });

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const filtersChanged =
        lastFiltersRef.current.q !== q || lastFiltersRef.current.statusFilter !== statusFilter;
      const page = filtersChanged ? 1 : ideaPage;
      if (filtersChanged) {
        lastFiltersRef.current = { q, statusFilter };
        setIdeaPage(1);
      }
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      // Phase F: real pagination — the UI always requests a page so older
      // records stay reachable without the backup export.
      params.set("page", String(page));
      params.set("pageSize", "50");
      const data = await api<{ ideas: Idea[]; hasMore?: boolean; page?: number; pageSize?: number }>(`/api/ideas${params.toString() ? `?${params.toString()}` : ""}`);
      setIdeas(Array.isArray(data?.ideas) ? data.ideas : []);
      setHasMoreIdeas(data?.hasMore === true);
      setIdeaPager(
        typeof data?.page === "number"
          ? {
              page: data.page,
              pageSize: typeof data.pageSize === "number" ? data.pageSize : 50,
              hasMore: data?.hasMore === true,
            }
          : null
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter, ideaPage]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const allTags = React.useMemo(() => {
    const set = new Set<string>();
    for (const idea of ideas) for (const t of parseTags(idea)) set.add(t);
    return Array.from(set).sort();
  }, [ideas]);

  const visibleIdeas = React.useMemo(() => {
    const cat = categoryInput.trim().toLowerCase();
    return ideas.filter((idea) => {
      if (cat && !idea.category.toLowerCase().includes(cat)) return false;
      if (selectedTags.length > 0) {
        const tags = parseTags(idea);
        if (!selectedTags.every((t) => tags.includes(t))) return false;
      }
      return true;
    });
  }, [ideas, categoryInput, selectedTags]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openIntake = () => {
    setIntake(null);
    setIntakeConfirmed(new Set());
    setIntakeAnswers({});
    setIntakeFieldTags({});
    setIntakeSourceUrls({});
    setIntakeOpen(true);
  };

  /** Step 1 of Smart Intake: extract a full profile from ONE sentence.
   *  Nothing is saved — the dialog shows everything for review. */
  const extractIntake = async () => {
    const sentence = intakeSentence.trim();
    if (sentence.length < 10 || intakeLoading) return;
    setIntakeLoading(true);
    try {
      const res = await api<{ proposal: IntakeProposal; similarIdeas: SimilarIdea[]; provenance: string }>(
        "/api/ideas/intake",
        { method: "POST", body: JSON.stringify({ sentence }) }
      );
      setIntake({ proposal: res.proposal, similarIdeas: res.similarIdeas ?? [] });
      // Fields marked as unknown by the model start UNCONFIRMED; concrete ones
      // start confirmed ONLY if the user confirms them explicitly below.
      setIntakeConfirmed(new Set());
      setIntakeFieldTags({});
      setIntakeSourceUrls({});
      toast.info(
        `استخراج انجام شد (اطمینان مدل: ${formatFa(res.proposal.confidence)}٪) — قبل از ثبت، هر فیلد را مرور و تأیید کنید.`
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setIntakeLoading(false);
    }
  };

  const toggleIntakeField = (key: string) => {
    setIntakeConfirmed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  /** Step 2: save ONLY after explicit review. Fields stay EXTRACTED in the
   *  provenance ledger unless the user confirmed/tagged them here (7-tag
   *  vocabulary — RESEARCHED requires a source URL, never fabricated). */
  const saveIntake = async () => {
    if (!intake || intakeSaving) return;
    const p = intake.proposal;
    const qa = Object.entries(intakeAnswers)
      .filter(([, v]) => v.trim())
      .map(([k, v]) => `پرسش: ${k} — پاسخ شما: ${v.trim()}`);
    const confirmed = new Set(intakeConfirmed);
    for (const key of Object.keys(intakeAnswers)) {
      if (intakeAnswers[key]?.trim()) confirmed.add("description");
    }
    const fieldFlags: Record<string, { tag: string; sourceUrl?: string }> = {};
    for (const [field, tag] of Object.entries(intakeFieldTags)) {
      if (tag === "DEFAULT") continue;
      if (tag === "RESEARCHED") {
        const url = (intakeSourceUrls[field] ?? "").trim();
        if (!url) {
          toast.error(`برای برچسب «تحقیق‌شده» روی فیلد انتخابی، لینک منبع لازم است.`);
          return;
        }
        fieldFlags[field] = { tag, sourceUrl: url };
      } else {
        fieldFlags[field] = { tag };
      }
    }
    setIntakeSaving(true);
    try {
      const res = await api<{ idea: Idea; similarIdeas: SimilarIdea[] }>("/api/ideas", {
        method: "POST",
        body: JSON.stringify({
          title: p.title,
          description: qa.length ? `${p.description}\n${qa.join("\n")}` : p.description,
          problem: p.problem,
          targetCustomer: p.targetCustomer,
          revenueModel: p.revenueModel,
          capitalNotes: p.capitalNotes,
          difficultyNotes: p.difficultyNotes,
          riskNotes: p.riskNotes,
          category: p.category,
          tags: p.tags,
          revenuePaths: p.revenuePaths ?? [],
          features: p.features ?? [],
          competitors: p.competitors ?? [],
          // Wave 67 — the comprehensive profile rides the AI intake save too.
          strengths: p.strengths ?? [],
          weaknesses: p.weaknesses ?? [],
          productionSteps: p.productionSteps ?? [],
          advertisingChannels: p.advertisingChannels ?? [],
          acquisitionChannels: p.acquisitionChannels ?? [],
          researchLinks: [],
          intakeSource: "AI_INTAKE",
          confirmedFields: Array.from(confirmed),
          fieldFlags,
        }),
      });
      const tagged = Object.entries(fieldFlags)
        .map(([f, v]) => `${f}: ${INTAKE_TAG_OPTIONS.find((o) => o.value === v.tag)?.label ?? v.tag}`)
        .join("، ");
      toast.success(
        tagged
          ? `ایده ذخیره شد — برچسب‌های منبع ثبت‌شده: ${tagged}. بقیهٔ فیلدهای هوش مصنوعی «استخراج‌شده (تأییدنشده)» هستند.`
          : "ایده با ثبت منبع‌شناسی ذخیره شد — فیلدهای تأییدنشده با برچسب «استخراج‌شده» ثبت شده‌اند."
      );
      setIntakeOpen(false);
      setIntakeSentence("");
      setSimilarIdeas(res.similarIdeas ?? []);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setIntakeSaving(false);
    }
  };

  const openEdit = React.useCallback((idea: Idea) => {
    setEditingId(idea.id);
    setForm(ideaToForm(idea));
    setFormOpen(true);
  }, []);

  const viewSimilar = async (id: string) => {
    try {
      const res = await api<{ idea: Idea }>(`/api/ideas/${id}`);
      setSimilarIdeas([]);
      openEdit(res.idea);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  /** Merge flow — list this idea's lexical twins from the user's own backlog. */
  const checkSimilar = async (idea: Idea) => {
    setSimilarTarget(idea);
    setSimilarCandidates([]);
    setSimilarOpen(true);
    setSimilarLoading(true);
    try {
      const res = await api<SimilarIdea[]>(
        `/api/ideas/similar?title=${encodeURIComponent(idea.title)}&excludeId=${encodeURIComponent(idea.id)}`
      );
      setSimilarCandidates(Array.isArray(res) ? res : []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
      setSimilarOpen(false);
    } finally {
      setSimilarLoading(false);
    }
  };

  const confirmMerge = async () => {
    if (!mergeTarget || merging) return;
    setMerging(true);
    try {
      const res = await api<{
        primary: { id: string; title: string };
        absorbed: { id: string; title: string; status: string };
        fieldsTaken: string[];
      }>("/api/ideas/merge", {
        method: "POST",
        body: JSON.stringify({ primaryId: mergeTarget.primaryId, absorbId: mergeTarget.absorbId }),
      });
      // The preview's Persian labels are still in state — reuse them for an
      // honest toast that says WHAT moved, not just how many.
      const takenLabels = (mergePreview?.plan.fieldsTaken ?? [])
        .map((f) => f.label)
        .join("، ");
      toast.success(
        res.fieldsTaken.length > 0
          ? `ادغام شد — «${res.absorbed.title}» آرشیو شد و ${takenLabels} منتقل شد.`
          : `ادغام شد — «${res.absorbed.title}» آرشیو شد (حذف نشد).`
      );
      setMergeTarget(null);
      setMergePreview(null);
      setMergePreviewState("idle");
      setSimilarOpen(false);
      setDupOpen(false);
      // Stale pairs must not survive the merge — reopening the scanner right
      // after a merge showed the just-merged pair until now (decision #37).
      setDupPairs([]);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ادغام ناموفق بود — دوباره تلاش کنید");
      // State may have changed server-side (status guard, 409…) — refresh the
      // preview so what the user confirms is what will really happen.
      void fetchMergePreview(mergeTarget.primaryId, mergeTarget.absorbId);
    } finally {
      setMerging(false);
    }
  };

  /** Dry-run preview — fetched the moment a merge target is picked. */
  const fetchMergePreview = React.useCallback(async (primaryId: string, absorbId: string) => {
    setMergePreview(null);
    setMergePreviewState("loading");
    try {
      const res = await api<MergePreview>(
        `/api/ideas/merge/preview?primaryId=${encodeURIComponent(primaryId)}&absorbId=${encodeURIComponent(absorbId)}`
      );
      setMergePreview(res);
      setMergePreviewState("ready");
    } catch {
      setMergePreviewState("error");
    }
  }, []);

  React.useEffect(() => {
    if (!mergeTarget) return;
    void fetchMergePreview(mergeTarget.primaryId, mergeTarget.absorbId);
  }, [mergeTarget, fetchMergePreview]);

  /** Swap which idea survives — the user knows best which one is the real one. */
  const swapMergeDirection = () => {
    if (!mergeTarget) return;
    setMergeTarget({
      primaryId: mergeTarget.absorbId,
      primaryTitle: mergeTarget.absorbTitle,
      absorbId: mergeTarget.primaryId,
      absorbTitle: mergeTarget.primaryTitle,
    });
  };

  /** دوگانه‌یاب — scan the whole backlog for duplicate pairs, proactively. */
  const openDuplicates = async () => {
    setDupOpen(true);
    setDupPairs([]);
    setDupLoading(true);
    try {
      const res = await api<DuplicatePair[]>("/api/ideas/duplicates");
      setDupPairs(Array.isArray(res) ? res : []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
      setDupOpen(false);
    } finally {
      setDupLoading(false);
    }
  };

  // Wave #56 — load the scored BACKLOG ideas (the endpoint sorts them
  // finalScore-desc) and preselect the top two so the dialog opens with a
  // real comparison instead of an empty selection.
  const openCompare = async () => {
    setCompareOpen(true);
    setCompareItems([]);
    setCompareSelected([]);
    setCompareLoading(true);
    try {
      const res = await api<IdeaCompareResponse>("/api/ideas/compare");
      const items = Array.isArray(res?.ideas) ? res.ideas : [];
      setCompareItems(items);
      setCompareSelected(items.slice(0, 2).map((i) => i.id));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
      setCompareOpen(false);
    } finally {
      setCompareLoading(false);
    }
  };

  const toggleCompare = (id: string) => {
    setCompareSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return prev; // hard cap — the checkbox is disabled too
      return [...prev, id];
    });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error("عنوان ایده الزامی است.");
      return;
    }
    const tags = form.tagsInput
      .split(/[،,]/)
      .map((t) => t.trim())
      .filter(Boolean);
    const payload = {
      title: form.title.trim(),
      description: form.description,
      problem: form.problem,
      targetCustomer: form.targetCustomer,
      revenueModel: form.revenueModel,
      capitalNotes: form.capitalNotes,
      difficultyNotes: form.difficultyNotes,
      riskNotes: form.riskNotes,
      category: form.category.trim(),
      tags,
      researchLinks: form.links.filter((l) => l.title.trim() || l.url.trim()),
      // Wave 57 — drop fully-empty rows server-side too (the API trims again).
      revenuePaths: form.revenuePaths
        .filter((r) => r.model.trim())
        .map((r) => ({ model: r.model.trim(), pricing: r.pricing.trim(), notes: r.notes.trim() })),
      features: form.features
        .filter((r) => r.title.trim())
        .map((r) => ({ title: r.title.trim(), detail: r.detail.trim() })),
      competitors: form.competitors
        .filter((r) => r.name.trim())
        .map((r) => ({
          name: r.name.trim(),
          url: r.url.trim(),
          capabilities: r.capabilities.trim(),
          pros: r.pros.trim(),
          cons: r.cons.trim(),
        })),
      // Wave 67 — the comprehensive profile rows (same empty-row drop).
      strengths: form.strengths
        .filter((r) => r.point.trim())
        .map((r) => ({ point: r.point.trim(), why: r.why.trim() })),
      weaknesses: form.weaknesses
        .filter((r) => r.point.trim())
        .map((r) => ({ point: r.point.trim(), fix: r.fix.trim() })),
      productionSteps: form.productionSteps
        .filter((r) => r.stage.trim())
        .map((r) => ({ stage: r.stage.trim(), detail: r.detail.trim() })),
      advertisingChannels: form.advertisingChannels
        .filter((r) => r.channel.trim())
        .map((r) => ({ channel: r.channel.trim(), tactic: r.tactic.trim(), notes: r.notes.trim() })),
      acquisitionChannels: form.acquisitionChannels
        .filter((r) => r.channel.trim())
        .map((r) => ({ channel: r.channel.trim(), approach: r.approach.trim(), notes: r.notes.trim() })),
    };
    setSaving(true);
    try {
      if (editingId) {
        await api(`/api/ideas/${editingId}`, { method: "PATCH", body: JSON.stringify(payload) });
        toast.success("ایده ذخیره شد");
        setSimilarIdeas([]);
        setFormOpen(false);
      } else {
        const res = await api<{ idea: Idea; similarIdeas: SimilarIdea[] }>("/api/ideas", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        toast.success("ایده ثبت شد");
        setFormOpen(false);
        setSimilarIdeas(res.similarIdeas ?? []);
      }
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (idea: Idea) => {
    try {
      const nextStatus = idea.status === "ARCHIVED" ? "BACKLOG" : "ARCHIVED";
      await api(`/api/ideas/${idea.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      toast.success(nextStatus === "ARCHIVED" ? "ایده آرشیو شد" : "ایده از آرشیو خارج شد");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api(`/api/ideas/${deleteTarget.id}`, { method: "DELETE" });
      toast.success("ایده حذف شد");
      setDeleteTarget(null);
      await load();
    } catch (error) {
      setDeleteTarget(null);
      if (error instanceof ApiClientError && error.code === "IDEA_IN_USE") {
        toast.error("به پروژه متصل است");
      } else {
        toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
      }
    }
  };

  const setField = (
    key: keyof IdeaFormState,
    value: string | ResearchLink[] | IdeaFeatureRow[] | IdeaRevenuePathRow[] | IdeaCompetitorRow[] | IdeaStrengthRow[] | IdeaWeaknessRow[] | IdeaProductionStepRow[] | IdeaAdvertisingChannelRow[] | IdeaAcquisitionChannelRow[]
  ) => setForm((prev) => ({ ...prev, [key]: value }));

  /* ── Wave 57+67 — structured row editors for the deep profile ── */
  type DeepKind =
    | "revenuePaths"
    | "features"
    | "competitors"
    | "strengths"
    | "weaknesses"
    | "productionSteps"
    | "advertisingChannels"
    | "acquisitionChannels";

  const addDeepRow = (kind: DeepKind) =>
    setForm((prev) => {
      if (kind === "revenuePaths") {
        if (prev.revenuePaths.length >= 8) return prev;
        return { ...prev, revenuePaths: [...prev.revenuePaths, { model: "", pricing: "", notes: "" }] };
      }
      if (kind === "features") {
        if (prev.features.length >= 8) return prev;
        return { ...prev, features: [...prev.features, { title: "", detail: "" }] };
      }
      if (kind === "competitors") {
        if (prev.competitors.length >= 8) return prev;
        return { ...prev, competitors: [...prev.competitors, { name: "", url: "", capabilities: "", pros: "", cons: "" }] };
      }
      if (kind === "strengths") {
        if (prev.strengths.length >= 8) return prev;
        return { ...prev, strengths: [...prev.strengths, { point: "", why: "" }] };
      }
      if (kind === "weaknesses") {
        if (prev.weaknesses.length >= 8) return prev;
        return { ...prev, weaknesses: [...prev.weaknesses, { point: "", fix: "" }] };
      }
      if (kind === "productionSteps") {
        if (prev.productionSteps.length >= 8) return prev;
        return { ...prev, productionSteps: [...prev.productionSteps, { stage: "", detail: "" }] };
      }
      if (kind === "advertisingChannels") {
        if (prev.advertisingChannels.length >= 8) return prev;
        return { ...prev, advertisingChannels: [...prev.advertisingChannels, { channel: "", tactic: "", notes: "" }] };
      }
      if (prev.acquisitionChannels.length >= 8) return prev;
      return { ...prev, acquisitionChannels: [...prev.acquisitionChannels, { channel: "", approach: "", notes: "" }] };
    });

  const updateDeepRow = (
    kind: DeepKind,
    index: number,
    patch: Record<string, string>
  ) =>
    setForm((prev) => {
      if (kind === "revenuePaths") {
        return { ...prev, revenuePaths: prev.revenuePaths.map((r, i) => (i === index ? { ...r, ...patch } : r)) };
      }
      if (kind === "features") {
        return { ...prev, features: prev.features.map((r, i) => (i === index ? { ...r, ...patch } : r)) };
      }
      if (kind === "competitors") {
        return { ...prev, competitors: prev.competitors.map((r, i) => (i === index ? { ...r, ...patch } : r)) };
      }
      if (kind === "strengths") {
        return { ...prev, strengths: prev.strengths.map((r, i) => (i === index ? { ...r, ...patch } : r)) };
      }
      if (kind === "weaknesses") {
        return { ...prev, weaknesses: prev.weaknesses.map((r, i) => (i === index ? { ...r, ...patch } : r)) };
      }
      if (kind === "productionSteps") {
        return { ...prev, productionSteps: prev.productionSteps.map((r, i) => (i === index ? { ...r, ...patch } : r)) };
      }
      if (kind === "advertisingChannels") {
        return { ...prev, advertisingChannels: prev.advertisingChannels.map((r, i) => (i === index ? { ...r, ...patch } : r)) };
      }
      return { ...prev, acquisitionChannels: prev.acquisitionChannels.map((r, i) => (i === index ? { ...r, ...patch } : r)) };
    });

  const removeDeepRow = (kind: DeepKind, index: number) =>
    setForm((prev) => {
      if (kind === "revenuePaths") {
        return { ...prev, revenuePaths: prev.revenuePaths.filter((_, i) => i !== index) };
      }
      if (kind === "features") {
        return { ...prev, features: prev.features.filter((_, i) => i !== index) };
      }
      if (kind === "competitors") {
        return { ...prev, competitors: prev.competitors.filter((_, i) => i !== index) };
      }
      if (kind === "strengths") {
        return { ...prev, strengths: prev.strengths.filter((_, i) => i !== index) };
      }
      if (kind === "weaknesses") {
        return { ...prev, weaknesses: prev.weaknesses.filter((_, i) => i !== index) };
      }
      if (kind === "productionSteps") {
        return { ...prev, productionSteps: prev.productionSteps.filter((_, i) => i !== index) };
      }
      if (kind === "advertisingChannels") {
        return { ...prev, advertisingChannels: prev.advertisingChannels.filter((_, i) => i !== index) };
      }
      return { ...prev, acquisitionChannels: prev.acquisitionChannels.filter((_, i) => i !== index) };
    });

  /** AI-completes every idea field from the title (+ optional description).
   *  Result is fully editable — the user reviews and adjusts before saving. */
  const applyAutofill = async () => {
    const title = form.title.trim();
    if (title.length < 3 || autofilling) return;
    setAutofilling(true);
    try {
      const res = await api<{ fields: IdeaAutofill; source: string }>("/api/ideas/autofill", {
        method: "POST",
        body: JSON.stringify({ title, description: form.description.trim() || undefined }),
      });
      const f = res.fields;
      setForm((prev) => ({
        ...prev,
        description: f.description,
        problem: f.problem,
        targetCustomer: f.targetCustomer,
        revenueModel: f.revenueModel,
        capitalNotes: f.capitalNotes,
        difficultyNotes: f.difficultyNotes,
        riskNotes: f.riskNotes,
        category: f.category,
        tagsInput: f.tags.join("، "),
        // Deep profile: the AI draft REPLACES only when the model actually
        // drafted entries — an empty array never wipes the user's own rows.
        ...(f.features.length > 0 ? { features: f.features } : {}),
        ...(f.revenuePaths.length > 0 ? { revenuePaths: f.revenuePaths } : {}),
        ...(f.competitors.length > 0 ? { competitors: f.competitors } : {}),
        ...(f.strengths.length > 0 ? { strengths: f.strengths } : {}),
        ...(f.weaknesses.length > 0 ? { weaknesses: f.weaknesses } : {}),
        ...(f.productionSteps.length > 0 ? { productionSteps: f.productionSteps } : {}),
        ...(f.advertisingChannels.length > 0 ? { advertisingChannels: f.advertisingChannels } : {}),
        ...(f.acquisitionChannels.length > 0 ? { acquisitionChannels: f.acquisitionChannels } : {}),
      }));
      const keys = [
        "description",
        "problem",
        "targetCustomer",
        "revenueModel",
        "capitalNotes",
        "difficultyNotes",
        "riskNotes",
        "category",
        "tagsInput",
        ...(f.features.length > 0 ? ["features"] : []),
        ...(f.revenuePaths.length > 0 ? ["revenuePaths"] : []),
        ...(f.competitors.length > 0 ? ["competitors"] : []),
        ...(f.strengths.length > 0 ? ["strengths"] : []),
        ...(f.weaknesses.length > 0 ? ["weaknesses"] : []),
        ...(f.productionSteps.length > 0 ? ["productionSteps"] : []),
        ...(f.advertisingChannels.length > 0 ? ["advertisingChannels"] : []),
        ...(f.acquisitionChannels.length > 0 ? ["acquisitionChannels"] : []),
      ];
      setAutofilled(new Set(keys));
      window.setTimeout(() => setAutofilled(new Set()), 5000);
      toast.success("تکمیل شد — همه‌ی فیلدها قابل ویرایش‌اند؛ مرور کنید و ذخیره کنید.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setAutofilling(false);
    }
  };

  const hl = (key: string) =>
    autofilled.has(key) ? "ring-2 ring-primary/60 transition-shadow duration-500" : "";

  return (
    <div className="space-y-6">
      <PageHeader
        title="صندوق ایده‌ها"
        description="ایده‌ها را قبل از هر هزینه‌ای ثبت، رده‌بندی و پالایش کنید."
        voiceClip="ideas"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              به‌روزرسانی
            </Button>
            <Button variant="outline" onClick={openIntake} className="h-11">
              <Sparkles className="size-4 text-primary" aria-hidden="true" />
              دریافت هوشمند
            </Button>
            <Button variant="outline" onClick={() => void openDuplicates()} className="h-11">
              <GitCompare className="size-4 text-primary" aria-hidden="true" />
              دوگانه‌یاب
            </Button>
            <Button variant="outline" onClick={() => void openCompare()} className="h-11">
              <Scale className="size-4 text-primary" aria-hidden="true" />
              مقایسه
            </Button>
            <Button onClick={openCreate} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              ایده جدید
            </Button>
          </div>
        }
      />

      {ideaPager === null && hasMoreIdeas && (
        <p className="rounded-lg border border-accent/50 bg-accent/10 px-4 py-2 text-sm">
          در این فهرست بیش از ۲۰۰ ایده هست؛ برای سبک‌ماندن پاسخ فقط موارد اخیر نمایش داده می‌شود و موارد قدیمی‌تر از خروجی پشتیبان (تنظیمات ← پشتیبان‌گیری) در دسترس‌اند.
        </p>
      )}

      {similarIdeas.length > 0 ? (
        <Card className="border-accent/60">
          <CardContent className="space-y-3 p-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              <TriangleAlert className="size-4 text-accent-foreground" aria-hidden="true" />
              ایده‌های مشابه از قبل موجود است:
            </p>
            <ul className="space-y-2">
              {similarIdeas.map((s) => {
                const pct = s.similarity <= 1 ? Math.round(s.similarity * 100) : Math.round(s.similarity);
                return (
                  <li key={s.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate">{s.title}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <Badge variant="outline">شباهت: {formatFa(pct)}٪</Badge>
                      <Button variant="ghost" size="sm" className="h-8" onClick={() => void viewSimilar(s.id)}>
                        مشاهده
                      </Button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="جستجو در ایده‌ها..."
              className="pr-9"
              aria-label="جستجوی ایده"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-44" aria-label="فیلتر وضعیت">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">همه</SelectItem>
              <SelectItem value="BACKLOG">در صندوق</SelectItem>
              <SelectItem value="ARCHIVED">آرشیو</SelectItem>
            </SelectContent>
          </Select>
          <Input
            value={categoryInput}
            onChange={(e) => setCategoryInput(e.target.value)}
            placeholder="فیلتر دسته‌بندی"
            className="w-full sm:w-44"
            aria-label="فیلتر دسته‌بندی"
          />
        </div>
        {allTags.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {allTags.map((tag) => {
              const active = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() =>
                    setSelectedTags((prev) =>
                      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                    )
                  }
                  aria-pressed={active}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-accent/10"
                  }`}
                >
                  {tag}
                </button>
              );
            })}
            {selectedTags.length > 0 ? (
              <button
                type="button"
                onClick={() => setSelectedTags([])}
                className="rounded-full px-3 py-1 text-xs text-muted-foreground underline underline-offset-4"
              >
                پاک‌کردن فیلترها
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : visibleIdeas.length === 0 ? (
        <EmptyState
          icon={Lightbulb}
          title={ideas.length === 0 ? "هیچ ایده‌ای ثبت نشده است" : "نتیجه‌ای برای فیلترهای فعلی نیست"}
          hint={
            ideas.length === 0
              ? "هر ایده را با مسئله، مشتری هدف، راه‌های درآمدی، امکانات، تحلیل رقبا، مزایا و معایب، ساختار تولید، تبلیغات و مشتری‌گیری ثبت کنید تا بعدا قابل تحلیل باشد."
              : "فیلترهای جستجو یا دسته‌بندی را تغییر دهید."
          }
          action={
            ideas.length === 0 ? (
              <Button onClick={openCreate} className="h-11">
                <Plus className="size-4" aria-hidden="true" />
                ثبت اولین ایده
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-3">
          {visibleIdeas.map((idea) => {
            const tags = parseTags(idea);
            const deep = {
              rp: parseRevenuePathRows(idea.revenuePaths).length,
              f: parseFeatureRows(idea.features).length,
              c: parseCompetitorRows(idea.competitors).length,
            };
            return (
              <li key={idea.id}>
                <Card
                  className="cursor-pointer py-0 transition-shadow hover:shadow-md"
                  onClick={() => {
                    setGlanceTarget(idea);
                    setGlanceOpen(true);
                  }}
                  aria-label={`نمایش در یک نگاه: ${idea.title}`}
                >
                  <CardContent className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate font-semibold">{idea.title}</h2>
                          <StatusBadge status={idea.status} />
                          {idea.score ? (
                            <Badge variant="secondary">امتیاز: {formatFa(Math.round(idea.score.finalScore * 10) / 10)}</Badge>
                          ) : null}
                          {idea.category ? <Badge variant="outline">{idea.category}</Badge> : null}
                          <Badge variant="outline" className="text-muted-foreground">
                            ویرایش: {formatDateTimeFa(idea.updatedAt, tz)}
                          </Badge>
                          {idea.intelligence ? (
                            idea.intelligence.bucket === "MERGE_CANDIDATE" && idea.status === "BACKLOG" ? (
                              <button
                                type="button"
                                onClick={() => void checkSimilar(idea)}
                                className="inline-flex w-fit shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-accent-foreground/40 px-2 py-0.5 text-xs font-medium text-accent-foreground transition-colors hover:bg-accent/10 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                                title={idea.intelligence.reason}
                                aria-label={`کاندید ادغام — بررسی ایده‌های مشابه برای: ${idea.title}`}
                              >
                                {BUCKET_LABELS[idea.intelligence.bucket]}
                              </button>
                            ) : (
                              <Badge
                                variant="outline"
                                className={
                                  idea.intelligence.bucket === "EXECUTE_FIRST"
                                    ? "border-primary/40 text-primary"
                                    : idea.intelligence.bucket === "HIGH_RISK"
                                      ? "border-destructive/40 text-destructive"
                                      : "text-muted-foreground"
                                }
                              >
                                {BUCKET_LABELS[idea.intelligence.bucket]}
                              </Badge>
                            )
                          ) : null}
                          {idea.intelligence && idea.intelligence.unknownCriteria.length > 0 ? (
                            <Badge variant="outline" className="border-dashed text-muted-foreground">
                              {formatFa(idea.intelligence.unknownCriteria.length)} معیار نامشخص
                            </Badge>
                          ) : null}
                        </div>
                        {idea.description ? (
                          <p className="line-clamp-2 text-sm text-muted-foreground">{idea.description}</p>
                        ) : null}
                        {tags.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {tags.map((t) => (
                              <Badge key={t} variant="outline" className="text-muted-foreground">
                                {t}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                        {deep.rp + deep.f + deep.c > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {deep.rp > 0 ? (
                              <Badge variant="secondary" className="text-muted-foreground">
                                {formatFa(deep.rp)} راه درآمد
                              </Badge>
                            ) : null}
                            {deep.f > 0 ? (
                              <Badge variant="secondary" className="text-muted-foreground">
                                {formatFa(deep.f)} امکان
                              </Badge>
                            ) : null}
                            {deep.c > 0 ? (
                              <Badge variant="secondary" className="text-muted-foreground">
                                {formatFa(deep.c)} رقیب
                              </Badge>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                      <div
                        className="flex shrink-0 gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {idea.status === "BACKLOG" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className={
                              "h-8 gap-1 text-xs " +
                              (idea.intelligence?.bucket === "MERGE_CANDIDATE"
                                ? "text-accent-foreground"
                                : "")
                            }
                            onClick={() => void checkSimilar(idea)}
                            aria-label={`بررسی ایده‌های مشابه برای ادغام: ${idea.title}`}
                            title="بررسی ایده‌های مشابه برای ادغام"
                          >
                            <GitMerge className="size-4" aria-hidden="true" />
                            <span className="hidden sm:inline">ادغام</span>
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setGlanceTarget(idea);
                            setGlanceOpen(true);
                          }}
                          aria-label={`نمایش در یک نگاه: ${idea.title}`}
                          title="نمایش در یک نگاه — همهٔ فیلدها بدون ویرایش"
                        >
                          <Eye className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openEdit(idea)}
                          aria-label={`ویرایش ${idea.title}`}
                        >
                          <Pencil className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => void toggleArchive(idea)}
                          aria-label={idea.status === "ARCHIVED" ? "خروج از آرشیو" : "آرشیو کردن"}
                        >
                          {idea.status === "ARCHIVED" ? (
                            <ArchiveRestore className="size-4" aria-hidden="true" />
                          ) : (
                            <Archive className="size-4" aria-hidden="true" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          onClick={() => setDeleteTarget(idea)}
                          aria-label={`حذف ${idea.title}`}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {!loading && ideaPager !== null && visibleIdeas.length > 0 && (
        <Pager info={ideaPager} onPage={(p) => setIdeaPage(p)} disabled={loading} />
      )}

      {/* Wave #66 — «نمایش در یک نگاه»: the comprehensive read-only view. */}
      <IdeaGlanceDialog
        idea={glanceTarget}
        open={glanceOpen}
        onOpenChange={setGlanceOpen}
        onEdit={(idea) => {
          setGlanceOpen(false);
          openEdit(idea);
        }}
      />

      {/* Smart Intake: one sentence → review → save with provenance */}
      <Dialog open={intakeOpen} onOpenChange={setIntakeOpen}>
        <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>دریافت هوشمند ایده</DialogTitle>
            <DialogDescription>
              فقط یک جمله طبیعی بنویسید؛ هوش مصنوعی پروفایل ایده را استخراج می‌کند. هیچ چیزی بدون مرور و تأیید شما ذخیره نمی‌شود.
            </DialogDescription>
          </DialogHeader>

          {!intake ? (
            <div className="space-y-3">
              <Label htmlFor="intake-sentence">جمله‌ی ایده</Label>
              <Textarea
                id="intake-sentence"
                value={intakeSentence}
                onChange={(e) => setIntakeSentence(e.target.value)}
                rows={3}
                placeholder="مثلاً: می‌خواهم یک وب‌سایت فروش صنایع‌دستی ایرانی راه بیندازم که کمیسیون از فروش می‌گیرد"
                aria-label="جمله‌ی ایده"
              />
              <Button
                onClick={() => void extractIntake()}
                disabled={intakeLoading || intakeSentence.trim().length < 10}
                className="h-11 w-full"
              >
                {intakeLoading ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="size-4 text-primary" aria-hidden="true" />
                )}
                استخراج پروفایل ایده
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">اطمینان مدل: {formatFa(intake.proposal.confidence)}٪</Badge>
                <Badge variant="outline" className="text-muted-foreground">منبع: استخراج‌شده توسط هوش مصنوعی</Badge>
                <span className="text-xs text-muted-foreground">— تحلیل هوش مصنوعی مدرک بازار نیست</span>
              </div>

              {intake.similarIdeas.length > 0 ? (
                <div className="rounded-lg border border-accent/60 bg-accent/10 p-3 text-sm">
                  <p className="flex items-center gap-2 font-medium">
                    <TriangleAlert className="size-4 text-accent-foreground" aria-hidden="true" />
                    ایده‌های مشابه از قبل دارید — شاید ادغام بهتر باشد:
                  </p>
                  <ul className="mt-2 space-y-1">
                    {intake.similarIdeas.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">{s.title}</span>
                        <Badge variant="outline">{formatFa(Math.round((s.similarity <= 1 ? s.similarity : s.similarity / 100) * 100))}٪</Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {intake.proposal.unknowns.length > 0 ? (
                <div className="rounded-lg border border-dashed bg-muted/40 p-3 text-sm">
                  <p className="font-medium">از جمله‌ی شما معلوم نشد:</p>
                  <p className="mt-1 text-muted-foreground">
                    {intake.proposal.unknowns.map((u) => UNKNOWN_LABELS[u] ?? u).join("، ")}
                  </p>
                </div>
              ) : null}

              <div className="space-y-2">
                {INTAKE_FIELD_LABELS.map((f) => {
                  const confirmed = intakeConfirmed.has(f.key);
                  const tag = intakeFieldTags[f.key] ?? "DEFAULT";
                  return (
                    <div key={f.key} className="rounded-lg border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-sm font-semibold">{f.label}</Label>
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                          <input
                            type="checkbox"
                            checked={confirmed}
                            onChange={() => toggleIntakeField(f.key)}
                            className="size-4 accent-primary"
                            aria-label={`تأیید فیلد ${f.label}`}
                          />
                          {confirmed ? "تأیید کردم" : "تأیید"}
                        </label>
                      </div>
                      <p className="mt-1.5 text-sm leading-7 text-foreground/90">{intake.proposal[f.key]}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <label className="text-xs text-muted-foreground" htmlFor={`tag-${f.key}`}>
                          برچسب منبع:
                        </label>
                        <select
                          id={`tag-${f.key}`}
                          value={tag}
                          onChange={(e) => setIntakeFieldTags((prev) => ({ ...prev, [f.key]: e.target.value }))}
                          className="h-8 rounded-md border bg-background px-2 text-xs"
                          aria-label={`برچسب منبع فیلد ${f.label}`}
                        >
                          {INTAKE_TAG_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                        {tag === "RESEARCHED" ? (
                          <input
                            type="url"
                            value={intakeSourceUrls[f.key] ?? ""}
                            onChange={(e) => setIntakeSourceUrls((prev) => ({ ...prev, [f.key]: e.target.value }))}
                            placeholder="لینک منبع (الزامی)"
                            className="h-8 flex-1 rounded-md border bg-background px-2 text-xs"
                            dir="ltr"
                            aria-label={`لینک منبع فیلد ${f.label}`}
                          />
                        ) : null}
                      </div>
                    </div>
                  );
                })}
                {/* Wave 57 — the deep-profile drafts reviewed like every other
                    field: confirm toggle + tag select + optional source URL. */}
                {(
                  [
                    {
                      key: "revenuePaths" as const,
                      label: "راه‌های درآمدی",
                      emptyHint: "از جملهٔ شما معلوم نشد — بعداً در ویرایش ایده تکمیلش کنید.",
                      rows: intake.proposal.revenuePaths.map((e) => [e.model, [e.pricing, e.notes].filter(Boolean).join(" — ")] as const),
                    },
                    {
                      key: "features" as const,
                      label: "امکانات ایده",
                      emptyHint: "از جملهٔ شما معلوم نشد — بعداً در ویرایش ایده تکمیلش کنید.",
                      rows: intake.proposal.features.map((e) => [e.title, e.detail] as const),
                    },
                    {
                      key: "competitors" as const,
                      label: "رقبا (امکانات، مزایا، معایب)",
                      emptyHint: "از جملهٔ شما معلوم نشد — با تحقیق واقعی در ویرایش ایده تکمیلش کنید.",
                      rows: intake.proposal.competitors.map((e) => [e.name, [e.capabilities, e.pros, e.cons].filter(Boolean).join(" — ")] as const),
                    },
                    // Wave 67 — the comprehensive families join the review.
                    {
                      key: "strengths" as const,
                      label: "مزیت‌های ایده",
                      emptyHint: "از جملهٔ شما معلوم نشد — بعداً در ویرایش ایده تکمیلش کنید.",
                      rows: intake.proposal.strengths.map((e) => [e.point, e.why] as const),
                    },
                    {
                      key: "weaknesses" as const,
                      label: "معایب و راه رفع",
                      emptyHint: "از جملهٔ شما معلوم نشد — بعداً در ویرایش ایده تکمیلش کنید.",
                      rows: intake.proposal.weaknesses.map((e) => [e.point, e.fix] as const),
                    },
                    {
                      key: "productionSteps" as const,
                      label: "ساختار احتمالی تولید",
                      emptyHint: "از جملهٔ شما معلوم نشد — بعداً در ویرایش ایده تکمیلش کنید.",
                      rows: intake.proposal.productionSteps.map((e) => [e.stage, e.detail] as const),
                    },
                    {
                      key: "advertisingChannels" as const,
                      label: "راه‌های تبلیغات احتمالی",
                      emptyHint: "از جملهٔ شما معلوم نشد — بعداً در ویرایش ایده تکمیلش کنید.",
                      rows: intake.proposal.advertisingChannels.map((e) => [e.channel, [e.tactic, e.notes].filter(Boolean).join(" — ")] as const),
                    },
                    {
                      key: "acquisitionChannels" as const,
                      label: "راه‌های مشتری‌گیری احتمالی",
                      emptyHint: "از جملهٔ شما معلوم نشد — بعداً در ویرایش ایده تکمیلش کنید.",
                      rows: intake.proposal.acquisitionChannels.map((e) => [e.channel, [e.approach, e.notes].filter(Boolean).join(" — ")] as const),
                    },
                  ] as Array<{ key: DeepProfileKey; label: string; emptyHint: string; rows: ReadonlyArray<readonly [string, string]> }>
                ).map((sec) => {
                  const confirmed = intakeConfirmed.has(sec.key);
                  const tag = intakeFieldTags[sec.key] ?? "DEFAULT";
                  return (
                    <div key={sec.key} className="rounded-lg border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-sm font-semibold">{sec.label}</Label>
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                          <input
                            type="checkbox"
                            checked={confirmed}
                            onChange={() => toggleIntakeField(sec.key)}
                            className="size-4 accent-primary"
                            aria-label={`تأیید فیلد ${sec.label}`}
                          />
                          {confirmed ? "تأیید کردم" : "تأیید"}
                        </label>
                      </div>
                      {sec.rows.length === 0 ? (
                        <p className="mt-1.5 text-sm text-muted-foreground">{sec.emptyHint}</p>
                      ) : (
                        <ul className="mt-1.5 space-y-1">
                          {sec.rows.map(([t, d], i) => (
                            <li key={i} className="text-sm leading-7 text-foreground/90">
                              <span className="font-medium">{t}</span>
                              {d ? <span className="text-muted-foreground"> — {d}</span> : null}
                            </li>
                          ))}
                        </ul>
                      )}
                      {sec.key === "competitors" ? (
                        <p className="mt-2 text-xs text-muted-foreground">
                          این‌ها حدس اولیهٔ هوش مصنوعی برای شروع تحقیق شماست؛ با لینک منبع «تحقیق‌شده» ثبت می‌شود.
                        </p>
                      ) : null}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <label className="text-xs text-muted-foreground" htmlFor={`tag-${sec.key}`}>
                          برچسب منبع:
                        </label>
                        <select
                          id={`tag-${sec.key}`}
                          value={tag}
                          onChange={(e) => setIntakeFieldTags((prev) => ({ ...prev, [sec.key]: e.target.value }))}
                          className="h-8 rounded-md border bg-background px-2 text-xs"
                          aria-label={`برچسب منبع فیلد ${sec.label}`}
                        >
                          {INTAKE_TAG_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                        {tag === "RESEARCHED" ? (
                          <input
                            type="url"
                            value={intakeSourceUrls[sec.key] ?? ""}
                            onChange={(e) => setIntakeSourceUrls((prev) => ({ ...prev, [sec.key]: e.target.value }))}
                            placeholder="لینک منبع (الزامی)"
                            className="h-8 flex-1 rounded-md border bg-background px-2 text-xs"
                            dir="ltr"
                            aria-label={`لینک منبع فیلد ${sec.label}`}
                          />
                        ) : null}
                      </div>
                    </div>
                  );
                })}
                <div className="rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-sm font-semibold">برچسب‌ها</Label>
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={intakeConfirmed.has("tags")}
                        onChange={() => toggleIntakeField("tags")}
                        className="size-4 accent-primary"
                        aria-label="تأیید برچسب‌ها"
                      />
                      {intakeConfirmed.has("tags") ? "تأیید کردم" : "تأیید"}
                    </label>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {intake.proposal.tags.map((t) => (
                      <Badge key={t} variant="outline">{t}</Badge>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <label className="text-xs text-muted-foreground" htmlFor="tag-tags">
                      برچسب منبع:
                    </label>
                    <select
                      id="tag-tags"
                      value={intakeFieldTags["tags"] ?? "DEFAULT"}
                      onChange={(e) => setIntakeFieldTags((prev) => ({ ...prev, tags: e.target.value }))}
                      className="h-8 rounded-md border bg-background px-2 text-xs"
                      aria-label="برچسب منبع برچسب‌ها"
                    >
                      {INTAKE_TAG_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    {(intakeFieldTags["tags"] ?? "DEFAULT") === "RESEARCHED" ? (
                      <input
                        type="url"
                        value={intakeSourceUrls["tags"] ?? ""}
                        onChange={(e) => setIntakeSourceUrls((prev) => ({ ...prev, tags: e.target.value }))}
                        placeholder="لینک منبع (الزامی)"
                        className="h-8 flex-1 rounded-md border bg-background px-2 text-xs"
                        dir="ltr"
                        aria-label="لینک منبع برچسب‌ها"
                      />
                    ) : null}
                  </div>
                </div>
              </div>

              {intake.proposal.questions.length > 0 ? (
                <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
                  <p className="text-sm font-medium">فقط سؤال‌هایی که جوابشان تحلیل را عوض می‌کند:</p>
                  {intake.proposal.questions.map((q, qIdx) => (
                    <div key={q} className="space-y-1.5">
                      <Label htmlFor={`intake-question-${qIdx}`} className="text-xs">{q}</Label>
                      <Textarea
                        id={`intake-question-${qIdx}`}
                        value={intakeAnswers[q] ?? ""}
                        onChange={(e) => setIntakeAnswers((prev) => ({ ...prev, [q]: e.target.value }))}
                        rows={2}
                        placeholder="اگر جواب می‌دانید بنویسید؛ خالی هم می‌توانید ثبت کنید"
                      />
                    </div>
                  ))}
                </div>
              ) : null}

              <p className="text-xs leading-6 text-muted-foreground">
                فیلدهایی که تأیید نکنید با برچسب «استخراج‌شده» ثبت می‌شوند تا بعداً مشخص باشد چه چیزی تأیید شما را ندارد.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void saveIntake()} disabled={intakeSaving} className="h-11 flex-1">
                  {intakeSaving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
                  ثبت در صندوق ایده‌ها
                </Button>
                <Button variant="outline" onClick={() => setIntake(null)} className="h-11">
                  جمله‌ی دیگر
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Merge flow: similar ideas list + explicit confirmation */}
      <Dialog open={similarOpen} onOpenChange={setSimilarOpen}>
        <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>ایده‌های مشابه</DialogTitle>
            <DialogDescription>
              مشابهت واژگانی میان «{similarTarget?.title}» و ایده‌های صندوق شما (حداقل ۲۰٪ شباهت). ادغام، ایدهٔ دوم را آرشیو می‌کند — حذف نمی‌کند.
            </DialogDescription>
          </DialogHeader>
          {similarLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : similarCandidates.length === 0 ? (
            <EmptyState
              icon={Lightbulb}
              title="ایدهٔ مشابه‌ای پیدا نشد"
              hint="این ایده در صندوق شما تکراری نیست — با شباهت قابل توجهی هم‌پوشان نیست."
            />
          ) : (
            <ul className="space-y-2">
              {similarCandidates.map((c) => (
                <li
                  key={c.id}
                  className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{c.title}</p>
                    {c.sharedTokens?.length ? (
                      <p className="mt-1 truncate text-xs text-muted-foreground">
                        واژه‌های مشترک: {c.sharedTokens.join("، ")}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant="outline">
                      شباهت: {formatFa(Math.round((c.similarity <= 1 ? c.similarity : c.similarity / 100) * 100))}٪
                    </Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8"
                      onClick={() =>
                        setMergeTarget({
                          primaryId: similarTarget!.id,
                          primaryTitle: similarTarget!.title,
                          absorbId: c.id,
                          absorbTitle: c.title,
                        })
                      }
                    >
                      ادغام
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      {/* Merge confirm — full dry-run preview, nothing left implicit */}
      <Dialog
        open={!!mergeTarget}
        onOpenChange={(open) => {
          if (!open) {
            setMergeTarget(null);
            setMergePreview(null);
            setMergePreviewState("idle");
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>ادغام دو ایده</DialogTitle>
            <DialogDescription>
              «{mergeTarget?.primaryTitle}» باقی می‌ماند و «{mergeTarget?.absorbTitle}» آرشیو می‌شود
              (حذف نمی‌شود). این دقیقاً همان کاری است که پس از تأیید انجام می‌شود:
            </DialogDescription>
          </DialogHeader>
          {mergePreviewState === "loading" ? (
            <div className="space-y-2" aria-live="polite">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-4 w-3/5" />
              <p className="text-xs text-muted-foreground">در حال آماده‌سازی پیش‌نمایش دقیق...</p>
            </div>
          ) : mergePreviewState === "error" ? (
            <div className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
              <p>پیش‌نمایش ادغام دریافت نشد — تا وقتی پلان دقیق را نبینید، دکمهٔ ادغام خاموش است.</p>
              {mergeTarget ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={() =>
                    void fetchMergePreview(mergeTarget.primaryId, mergeTarget.absorbId)
                  }
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  تلاش دوباره
                </Button>
              ) : null}
            </div>
          ) : mergePreview && mergeTarget ? (
            <div className="space-y-3 text-sm">
              {mergePreview.plan.fieldsTaken.length > 0 ? (
                <div className="rounded-lg border p-3 space-y-1">
                  <p className="font-medium">
                    فیلدهای منتقل‌شونده از «{mergePreview.absorb.title}»:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {mergePreview.plan.fieldsTaken.map((f) => (
                      <Badge key={f.field}>{f.label}</Badge>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="rounded-lg border p-3 text-muted-foreground">
                  هیچ فیلدی منتقل نمی‌شود — همهٔ فیلدهای ایدهٔ اصلی از قبل پُر است.
                </p>
              )}
              {mergePreview.plan.tagsToAdd.length > 0 ? (
                <p>
                  برچسب‌های افزوده‌شونده:{" "}
                  <span className="text-muted-foreground">
                    {mergePreview.plan.tagsToAdd.join("، ")}
                  </span>
                </p>
              ) : (
                <p className="text-muted-foreground">برچسب جدیدی اضافه نمی‌شود.</p>
              )}
              <p className="text-muted-foreground">
                {mergePreview.plan.linksToAddCount > 0
                  ? `${formatFa(mergePreview.plan.linksToAddCount)} لینک تحقیق جدید اضافه می‌شود.`
                  : "لینک تحقیق جدیدی اضافه نمی‌شود."}
              </p>
              {mergePreview.plan.absorbHasScores ? (
                <p className="flex items-start gap-1.5 rounded-lg border border-accent/60 bg-accent/10 p-2 text-xs">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  امتیاز تحلیلی «{mergePreview.absorb.title}» با آرشیو حفظ می‌شود ولی به ایدهٔ اصلی
                  منتقل نمی‌شود.
                </p>
              ) : null}
              <p className="text-xs leading-6 text-muted-foreground">{mergePreview.plan.summary}</p>
            </div>
          ) : null}
          <DialogFooter className="flex-col-reverse gap-2 sm:justify-between sm:flex-row sm:items-center">
            <Button
              variant="ghost"
              size="sm"
              className="h-9 gap-1.5"
              onClick={swapMergeDirection}
              disabled={mergePreviewState !== "ready"}
              title="به‌جای این ایده، ایدهٔ دیگر بماند"
            >
              <ArrowLeftRight className="size-4" aria-hidden="true" />
              برعکس‌کردن جهت
            </Button>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setMergeTarget(null);
                  setMergePreview(null);
                  setMergePreviewState("idle");
                }}
              >
                انصراف
              </Button>
              <Button
                onClick={() => void confirmMerge()}
                disabled={merging || mergePreviewState !== "ready"}
                title={
                  mergePreviewState === "ready"
                    ? "ادغام طبق پلان نمایش‌داده‌شده"
                    : "تا آماده‌شدن پیش‌نمایش، ادغام فعال نیست"
                }
              >
                {merging ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <GitMerge className="size-4" aria-hidden="true" />
                )}
                ادغام و آرشیو
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* دوگانه‌یاب — whole-backlog duplicate pairs */}
      <Dialog open={dupOpen} onOpenChange={setDupOpen}>
        <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <GitCompare className="size-4 text-primary" aria-hidden="true" />
              دوگانه‌یاب صندوق ایده‌ها
            </DialogTitle>
            <DialogDescription>
              جفت‌های مشابه در کل صندوق شما (تا ۲۰۰ ایدهٔ اخیر). هر جفت را می‌توانید با پیش‌نمایش
              کامل ادغام کنید — جهت پیش‌فرض: ایدهٔ قدیمی‌تر می‌ماند.
            </DialogDescription>
          </DialogHeader>
          {dupLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : dupPairs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              هیچ جفت تکراری پیدا نشد — صندوق شما از این نظر تمیز است.
            </p>
          ) : (
            <ul className="space-y-2">
              {dupPairs.map((p) => (
                <li key={`${p.aId}-${p.bId}`} className="rounded-lg border p-3 text-sm space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate font-medium">
                      «{p.aTitle}» + «{p.bTitle}»
                    </span>
                    <Badge variant="outline" className="shrink-0">
                      شباهت: {formatFa(Math.round((p.similarity <= 1 ? p.similarity : p.similarity / 100) * 100))}٪
                    </Badge>
                  </div>
                  {p.sharedTokens.length ? (
                    <p className="truncate text-xs text-muted-foreground">
                      واژه‌های مشترک: {p.sharedTokens.join("، ")}
                    </p>
                  ) : null}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8"
                    onClick={() =>
                      setMergeTarget({
                        primaryId: p.aId,
                        primaryTitle: p.aTitle,
                        absorbId: p.bId,
                        absorbTitle: p.bTitle,
                      })
                    }
                  >
                    <GitMerge className="size-3.5" aria-hidden="true" />
                    ادغام با پیش‌نمایش
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      {/* Wave #56 — میز مقایسهٔ ایده‌ها: 2–4 stored score rows side by side.
          Unknown criteria stay «نامشخص» and can never win, a tie picks
          nobody, and the footer says plainly that the board is advisory. */}
      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Scale className="size-4 text-primary" aria-hidden="true" />
              مقایسهٔ ایده‌ها
            </DialogTitle>
            <DialogDescription>
              دو تا چهار ایدهٔ امتیازگرفته را کنار هم بگذارید — جدول از همان امتیازهای ثبت‌شدهٔ شما ساخته می‌شود؛ هیچ عددی دوباره‌محاسبه یا اضافه نمی‌شود و نتیجه صرفاً مشورتی است.
            </DialogDescription>
          </DialogHeader>
          {compareLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : compareItems.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              هنوز هیچ ایدهٔ امتیازگرفته‌ای ندارید — اول از صفحهٔ «امتیازدهی» یک ایده را امتیاز بدهید تا مقایسه معنا پیدا کند.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                {compareItems.map((item) => {
                  const checked = compareSelected.includes(item.id);
                  const disabled = !checked && compareSelected.length >= 4;
                  return (
                    <label
                      key={item.id}
                      className={`flex items-center justify-between gap-2 rounded-md border p-2 text-sm ${disabled ? "opacity-50" : "cursor-pointer"}`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          className="size-4 accent-primary"
                          checked={checked}
                          disabled={disabled}
                          onChange={() => toggleCompare(item.id)}
                          aria-label={`افزودن «${item.title}» به مقایسه`}
                        />
                        <span className="min-w-0 truncate">{item.title}</span>
                      </span>
                      <Badge variant="outline" className="shrink-0">
                        امتیاز: {formatFa(Math.round(item.finalScore * 10) / 10)}
                      </Badge>
                    </label>
                  );
                })}
              </div>
              {comparison ? (
                <div className="space-y-2">
                  <div className="overflow-x-auto rounded-md border">
                    <table className="w-full border-collapse text-xs" aria-label="جدول مقایسهٔ ایده‌ها">
                      <thead>
                        <tr className="border-b bg-muted/40">
                          <th scope="col" className="p-2 text-start font-medium">
                            معیار (وزن)
                          </th>
                          {comparison.columns.map((col) => (
                            <th scope="col" key={col.id} className="p-2 text-start font-medium">
                              <span className="line-clamp-2">{col.title}</span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {comparison.rows.map((row) => (
                          <tr key={row.key} className="border-b last:border-0">
                            <th scope="row" className="p-2 text-start align-top font-normal text-muted-foreground">
                              {row.label}
                              {row.weight > 0 ? <span className="opacity-70"> ({formatFa(row.weight)}٪)</span> : null}
                            </th>
                            {row.cells.map((cell, i) => (
                              <td
                                key={comparison.columns[i]?.id ?? i}
                                className={`p-2 ${cell.best ? "bg-primary/10 font-semibold text-primary" : ""}`}
                              >
                                {cell.unknown ? (
                                  <span className="text-muted-foreground">نامشخص</span>
                                ) : (
                                  formatFa(cell.value ?? 0)
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                        <tr className="border-t bg-muted/30 text-sm">
                          <th scope="row" className="p-2 text-start font-semibold">
                            امتیاز نهایی
                          </th>
                          {comparison.finalRow.cells.map((cell, i) => (
                            <td
                              key={comparison.columns[i]?.id ?? i}
                              className={`p-2 font-semibold ${cell.best ? "text-primary" : ""}`}
                            >
                              {formatFa(Math.round((cell.value ?? 0) * 10) / 10)}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <p className="text-[11px] leading-5 text-muted-foreground">{comparison.advisory}</p>
                  {/* Wave #59 — the deep-profile table: stored #57 rows shown
                      verbatim side by side. No best-marking and no winner — a
                      qualitative list is displayed, never ranked; an empty
                      cell honestly says «ثبت نشده». */}
                  {deepComparison ? (
                    <div className="space-y-2 border-t pt-3">
                      <p className="text-xs font-medium">پروفایل عمیق (محتوای ثبت‌شده)</p>
                      <div className="overflow-x-auto rounded-md border">
                        <table className="w-full border-collapse text-xs" aria-label="جدول مقایسهٔ پروفایل عمیق">
                          <thead>
                            <tr className="border-b bg-muted/40">
                              <th scope="col" className="p-2 text-start font-medium">بخش</th>
                              {deepComparison.columns.map((col) => (
                                <th scope="col" key={col.id} className="p-2 text-start font-medium">
                                  <span className="line-clamp-2">{col.title}</span>
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {deepComparison.rows.map((row) => (
                              <tr key={row.key} className="border-b last:border-0">
                                <th scope="row" className="p-2 text-start align-top font-normal text-muted-foreground">
                                  {row.label}
                                </th>
                                {row.cells.map((cell, i) => (
                                  <td key={deepComparison.columns[i]?.id ?? i} className="p-2 align-top">
                                    {cell.total === 0 ? (
                                      <span className="text-muted-foreground">ثبت نشده</span>
                                    ) : (
                                      <div className="space-y-1">
                                        <span className="block text-[11px] text-muted-foreground">
                                          {row.key === "competitors"
                                            ? `${formatFa(cell.total)} رقیب${cell.researched > 0 ? ` (${formatFa(cell.researched)} تحقیق‌شده)` : ""}`
                                            : `${formatFa(cell.total)} مورد`}
                                        </span>
                                        {cell.items.map((line, j) => (
                                          <span key={j} className="block line-clamp-2">{line}</span>
                                        ))}
                                        {cell.overflow > 0 ? (
                                          <span className="block text-[11px] text-muted-foreground">
                                            و {formatFa(cell.overflow)} مورد دیگر
                                          </span>
                                        ) : null}
                                      </div>
                                    )}
                                  </td>
                                ))}
                              </tr>
                            ))}
                            <tr className="border-t bg-muted/30">
                              <th scope="row" className="p-2 text-start font-semibold">پروفایل</th>
                              {deepComparison.summaries.map((s, i) => (
                                <td key={deepComparison.columns[i]?.id ?? i} className="p-2 text-xs">
                                  {s.text}
                                </td>
                              ))}
                            </tr>
                          </tbody>
                        </table>
                      </div>
                      <p className="text-[11px] leading-5 text-muted-foreground">{deepComparison.advisory}</p>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  دست‌کم دو ایده انتخاب کنید تا جدول مقایسه ساخته شود (بیشینهٔ ۴).
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Create / edit dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingId ? "ویرایش ایده" : "ثبت ایده جدید"}</DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                فقط عنوان را بنویسید و «تکمیل خودکار» را بزنید؛ بقیه را هوش مصنوعی پر می‌کند و همه‌ی فیلدها قابل ویرایش‌اند.
              </span>
              <VoiceGuide clip="ideas-form" compact />
              <span className="text-xs font-normal text-muted-foreground">راهنمای صوتی</span>
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="space-y-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="idea-title">عنوان</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => void applyAutofill()}
                  disabled={autofilling || form.title.trim().length < 3}
                  title="همه‌ی فیلدها را با هوش مصنوعی کامل کن"
                >
                  {autofilling ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
                  )}
                  تکمیل خودکار با هوش مصنوعی
                </Button>
              </div>
              <Input
                id="idea-title"
                value={form.title}
                onChange={(e) => setField("title", e.target.value)}
                placeholder="مثلاً: فروشگاه آنلاین کیف دست‌دوز"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="idea-description">توضیح</Label>
              <Textarea
                id="idea-description"
                value={form.description}
                onChange={(e) => setField("description", e.target.value)}
                placeholder="در یک یا دو جمله: این ایده چه می‌کند؟ اگر خالی بماند، هوش مصنوعی از روی عنوان می‌نویسد."
                rows={2}
                className={hl("description")}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="idea-category">دسته‌بندی</Label>
                <Select
                  value={form.category}
                  onValueChange={(v) => setField("category", v)}
                >
                  <SelectTrigger id="idea-category" className="w-full" aria-label="انتخاب دسته‌بندی">
                    <SelectValue placeholder="دسته‌بندی را انتخاب کنید" />
                  </SelectTrigger>
                  <SelectContent>
                    {form.category && !(IDEA_CATEGORIES as readonly string[]).includes(form.category) ? (
                      <SelectItem value={form.category}>{form.category}</SelectItem>
                    ) : null}
                    {IDEA_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="idea-tags">برچسب‌ها (با ویرگول جدا کنید)</Label>
                <Input
                  id="idea-tags"
                  value={form.tagsInput}
                  onChange={(e) => setField("tagsInput", e.target.value)}
                  placeholder="مثلاً: کیف دست‌دوز، فروش آنلاین، هدیه"
                  className={hl("tagsInput")}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="idea-problem">مسئله</Label>
              <Textarea
                id="idea-problem"
                value={form.problem}
                onChange={(e) => setField("problem", e.target.value)}
                placeholder="چه دردی را حل می‌کند و برای کی دردآور است؟"
                rows={2}
                className={hl("problem")}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="idea-customer">مشتری هدف</Label>
              <Textarea
                id="idea-customer"
                value={form.targetCustomer}
                onChange={(e) => setField("targetCustomer", e.target.value)}
                placeholder="مثلاً: خانم‌های ۲۵ تا ۴۵ سال اهل استایل در شهرهای بزرگ"
                rows={2}
                className={hl("targetCustomer")}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="idea-revenue">مدل درآمد</Label>
              <Textarea
                id="idea-revenue"
                value={form.revenueModel}
                onChange={(e) => setField("revenueModel", e.target.value)}
                placeholder="مثلاً: فروش مستقیم آنلاین با سفارش‌سازی"
                rows={2}
                className={hl("revenueModel")}
              />
            </div>
            {/* Wave 57 — راه‌های درآمدی: هر راه یک ردیف ساختاریافته */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="idea-revenue-paths">راه‌های درآمدی</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => addDeepRow("revenuePaths")}
                  disabled={form.revenuePaths.length >= 8}
                >
                  <Plus className="size-3" aria-hidden="true" />
                  افزودن راه درآمد
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                هر راه درآمد یک ردیف است: مدل، قیمت‌گذاری و شرط واقعی‌شدن — این پارامتر مبنای معیار «درآمد» در امتیازدهی است.
              </p>
              {form.revenuePaths.map((rp, i) => (
                <div key={i} className={`space-y-2 rounded-lg border p-2.5 ${hl("revenuePaths")}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={rp.model}
                      onChange={(e) => updateDeepRow("revenuePaths", i, { model: e.target.value })}
                      placeholder="مثلاً: اشتراک ماهانه"
                      aria-label={`نام راه درآمد ${formatFa(i + 1)}`}
                      className="h-9 flex-1"
                    />
                    <Input
                      value={rp.pricing}
                      onChange={(e) => updateDeepRow("revenuePaths", i, { pricing: e.target.value })}
                      placeholder="قیمت‌گذاری (مثلاً ۲۰۰ هزار تومان در ماه)"
                      aria-label={`قیمت‌گذاری راه درآمد ${formatFa(i + 1)}`}
                      className="h-9 flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-9 w-9 shrink-0 p-0 text-muted-foreground"
                      onClick={() => removeDeepRow("revenuePaths", i)}
                      aria-label={`حذف راه درآمد ${formatFa(i + 1)}`}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                  <Input
                    value={rp.notes}
                    onChange={(e) => updateDeepRow("revenuePaths", i, { notes: e.target.value })}
                    placeholder="شرط واقعی‌شدن این درآمد (مثلاً: پس از ۱۰۰ مشتری اول)"
                    aria-label={`شرط واقعی‌شدن راه درآمد ${formatFa(i + 1)}`}
                    className="h-9"
                  />
                </div>
              ))}
            </div>
            {/* Wave 57 — امکانات ایده: چه امکاناتی دارد */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="idea-features">امکانات ایده</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => addDeepRow("features")}
                  disabled={form.features.length >= 8}
                >
                  <Plus className="size-3" aria-hidden="true" />
                  افزودن امکان
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                چه امکاناتی دارد؟ هر امکان یک ردیف: عنوان کوتاه + توضیح یک‌جمله‌ای.
              </p>
              {form.features.map((ft, i) => (
                <div key={i} className={`space-y-2 rounded-lg border p-2.5 ${hl("features")}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={ft.title}
                      onChange={(e) => updateDeepRow("features", i, { title: e.target.value })}
                      placeholder="مثلاً: سفارش‌سازی رنگ و سایز"
                      aria-label={`عنوان امکان ${formatFa(i + 1)}`}
                      className="h-9 flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-9 w-9 shrink-0 p-0 text-muted-foreground"
                      onClick={() => removeDeepRow("features", i)}
                      aria-label={`حذف امکان ${formatFa(i + 1)}`}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                  <Input
                    value={ft.detail}
                    onChange={(e) => updateDeepRow("features", i, { detail: e.target.value })}
                    placeholder="توضیح یک‌جمله‌ای این امکان"
                    aria-label={`توضیح امکان ${formatFa(i + 1)}`}
                    className="h-9"
                  />
                </div>
              ))}
            </div>
            {/* Wave 57 — رقبا: امکانات + مزایا + معایب؛ منبع‌دار = تحقیق‌شده */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="idea-competitors">رقبا و تحلیل رقابت</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => addDeepRow("competitors")}
                  disabled={form.competitors.length >= 8}
                >
                  <Plus className="size-3" aria-hidden="true" />
                  افزودن رقیب
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                امکانات، مزایا و معایب هر رقیب یا جایگزین فعلی را بنویسید؛ رقیبی که لینک منبع دارد «تحقیق‌شده» ثبت می‌شود. حدس‌های تکمیل خودکار فقط نقطهٔ شروع تحقیق‌اند.
              </p>
              {form.competitors.map((c, i) => (
                <div key={i} className={`space-y-2 rounded-lg border p-2.5 ${hl("competitors")}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={c.name}
                      onChange={(e) => updateDeepRow("competitors", i, { name: e.target.value })}
                      placeholder="نام رقیب یا جایگزین فعلی (مثلاً: فروشگاه‌های حضوری کیف)"
                      aria-label={`نام رقیب ${formatFa(i + 1)}`}
                      className="h-9 min-w-40 flex-1"
                    />
                    <Input
                      value={c.url}
                      onChange={(e) => updateDeepRow("competitors", i, { url: e.target.value })}
                      placeholder="لینک منبع (اختیاری)"
                      dir="ltr"
                      aria-label={`لینک منبع رقیب ${formatFa(i + 1)}`}
                      className="h-9 w-full sm:w-48"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-9 w-9 shrink-0 p-0 text-muted-foreground"
                      onClick={() => removeDeepRow("competitors", i)}
                      aria-label={`حذف رقیب ${formatFa(i + 1)}`}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Input
                      value={c.capabilities}
                      onChange={(e) => updateDeepRow("competitors", i, { capabilities: e.target.value })}
                      placeholder="امکانات رقیب"
                      aria-label={`امکانات رقیب ${formatFa(i + 1)}`}
                      className="h-9"
                    />
                    <Input
                      value={c.pros}
                      onChange={(e) => updateDeepRow("competitors", i, { pros: e.target.value })}
                      placeholder="مزایای رقیب"
                      aria-label={`مزایای رقیب ${formatFa(i + 1)}`}
                      className="h-9"
                    />
                    <Input
                      value={c.cons}
                      onChange={(e) => updateDeepRow("competitors", i, { cons: e.target.value })}
                      placeholder="معایب رقیب"
                      aria-label={`معایب رقیب ${formatFa(i + 1)}`}
                      className="h-9"
                    />
                  </div>
                </div>
              ))}
            </div>
            {/* Wave 67 — مزیت‌های ایده: پارامترهای مثبت با چرایی */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="idea-strengths">مزیت‌های ایده</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => addDeepRow("strengths")}
                  disabled={form.strengths.length >= 8}
                >
                  <Plus className="size-3" aria-hidden="true" />
                  افزودن مزیت
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                پارامترهای مثبت این ایده را استخراج و فهرست کنید؛ هر مزیت یک ردیف است: نقطهٔ قوت + چرایی اثرگذارش. این فهرست مبنای معیار «مزیت رقابتی» در امتیازدهی است.
              </p>
              {form.strengths.map((s, i) => (
                <div key={i} className={`space-y-2 rounded-lg border p-2.5 ${hl("strengths")}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={s.point}
                      onChange={(e) => updateDeepRow("strengths", i, { point: e.target.value })}
                      placeholder="نقطهٔ قوت (مثلاً: تولید بدون کارخانه)"
                      aria-label={`مزیت ${formatFa(i + 1)}`}
                      className="h-9 flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-9 w-9 shrink-0 p-0 text-muted-foreground"
                      onClick={() => removeDeepRow("strengths", i)}
                      aria-label={`حذف مزیت ${formatFa(i + 1)}`}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                  <Input
                    value={s.why}
                    onChange={(e) => updateDeepRow("strengths", i, { why: e.target.value })}
                    placeholder="چرایی (مثلاً: سرمایهٔ اولیه را نصف می‌کند و ریسک را کم می‌کند)"
                    aria-label={`چرایی مزیت ${formatFa(i + 1)}`}
                    className="h-9"
                  />
                </div>
              ))}
            </div>
            {/* Wave 67 — معایب + راه رفع: هر عیب با مسیر تقویت ثبت می‌شود */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="idea-weaknesses">معایب و راه تقویت</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => addDeepRow("weaknesses")}
                  disabled={form.weaknesses.length >= 8}
                >
                  <Plus className="size-3" aria-hidden="true" />
                  افزودن عیب
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                هر عیب صادقانه یک ردیف است — ولی هیچ عیبی بی‌جواب نمی‌ماند: در ستون دوم راهِ رفع یا تقویت همان عیب را بنویسید.
              </p>
              {form.weaknesses.map((w, i) => (
                <div key={i} className={`space-y-2 rounded-lg border p-2.5 ${hl("weaknesses")}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={w.point}
                      onChange={(e) => updateDeepRow("weaknesses", i, { point: e.target.value })}
                      placeholder="عیب (مثلاً: وابسته به تأمین‌کنندهٔ واحد)"
                      aria-label={`عیب ${formatFa(i + 1)}`}
                      className="h-9 min-w-40 flex-1"
                    />
                    <Input
                      value={w.fix}
                      onChange={(e) => updateDeepRow("weaknesses", i, { fix: e.target.value })}
                      placeholder="راه رفع (مثلاً: قرارداد با تأمین‌کنندهٔ دوم از ماه سوم)"
                      aria-label={`راه رفع عیب ${formatFa(i + 1)}`}
                      className="h-9 min-w-40 flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-9 w-9 shrink-0 p-0 text-muted-foreground"
                      onClick={() => removeDeepRow("weaknesses", i)}
                      aria-label={`حذف عیب ${formatFa(i + 1)}`}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            {/* Wave 67 — ساختار احتمالی وارد تولید */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="idea-production">ساختار احتمالی وارد تولید</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => addDeepRow("productionSteps")}
                  disabled={form.productionSteps.length >= 8}
                >
                  <Plus className="size-3" aria-hidden="true" />
                  افزودن مرحله
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                از فکر تا تحویل به مشتری چه مراحلی دارد؟ هر مرحله یک ردیف است: مرحله (مثلاً نمونه‌سازی، تأمین، بسته‌بندی) + توضیح کوتاه.
              </p>
              {form.productionSteps.map((p, i) => (
                <div key={i} className={`space-y-2 rounded-lg border p-2.5 ${hl("productionSteps")}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={p.stage}
                      onChange={(e) => updateDeepRow("productionSteps", i, { stage: e.target.value })}
                      placeholder="مرحله (مثلاً: نمونهٔ اولیه)"
                      aria-label={`مرحلهٔ تولید ${formatFa(i + 1)}`}
                      className="h-9 flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-9 w-9 shrink-0 p-0 text-muted-foreground"
                      onClick={() => removeDeepRow("productionSteps", i)}
                      aria-label={`حذف مرحلهٔ تولید ${formatFa(i + 1)}`}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                  <Input
                    value={p.detail}
                    onChange={(e) => updateDeepRow("productionSteps", i, { detail: e.target.value })}
                    placeholder="توضیح کوتاه (مثلاً: سه نمونه با مواد واقعی تا پایان ماه اول)"
                    aria-label={`توضیح مرحلهٔ تولید ${formatFa(i + 1)}`}
                    className="h-9"
                  />
                </div>
              ))}
            </div>
            {/* Wave 67 — راه‌های تبلیغات احتمالی */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="idea-advertising">راه‌های تبلیغات احتمالی</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => addDeepRow("advertisingChannels")}
                  disabled={form.advertisingChannels.length >= 8}
                >
                  <Plus className="size-3" aria-hidden="true" />
                  افزودن کانال تبلیغ
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                با این ایده چطور می‌شود تبلیغ کرد؟ هر کانال یک ردیف است: کانال (مثلاً اینستاگرام، دیوار، اسنپ‌فود) + تاکتیک مشخص.
              </p>
              {form.advertisingChannels.map((a, i) => (
                <div key={i} className={`space-y-2 rounded-lg border p-2.5 ${hl("advertisingChannels")}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={a.channel}
                      onChange={(e) => updateDeepRow("advertisingChannels", i, { channel: e.target.value })}
                      placeholder="کانال (مثلاً: تبلیغ هدفمند اینستاگرام)"
                      aria-label={`کانال تبلیغ ${formatFa(i + 1)}`}
                      className="h-9 min-w-40 flex-1"
                    />
                    <Input
                      value={a.tactic}
                      onChange={(e) => updateDeepRow("advertisingChannels", i, { tactic: e.target.value })}
                      placeholder="تاکتیک (مثلاً: ویدیو کوتاه قبل از غروب برای مشتری تهران)"
                      aria-label={`تاکتیک کانال تبلیغ ${formatFa(i + 1)}`}
                      className="h-9 min-w-40 flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-9 w-9 shrink-0 p-0 text-muted-foreground"
                      onClick={() => removeDeepRow("advertisingChannels", i)}
                      aria-label={`حذف کانال تبلیغ ${formatFa(i + 1)}`}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                  <Input
                    value={a.notes}
                    onChange={(e) => updateDeepRow("advertisingChannels", i, { notes: e.target.value })}
                    placeholder="شرط جواب دادن یا هزینهٔ تقریبی (اختیاری)"
                    aria-label={`یادداشت کانال تبلیغ ${formatFa(i + 1)}`}
                    className="h-9"
                  />
                </div>
              ))}
            </div>
            {/* Wave 67 — راه‌های مشتری‌گیری احتمالی */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="idea-acquisition">راه‌های مشتری‌گیری احتمالی</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => addDeepRow("acquisitionChannels")}
                  disabled={form.acquisitionChannels.length >= 8}
                >
                  <Plus className="size-3" aria-hidden="true" />
                  افزودن راه مشتری‌گیری
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                مشتری اول و مشتری صد از کجا می‌آیند؟ هر راه یک ردیف است: کانال + روش دقیق گرفتن مشتری (مثلاً پیش‌فروش به ۲۰ دنبال‌کننده).
              </p>
              {form.acquisitionChannels.map((a, i) => (
                <div key={i} className={`space-y-2 rounded-lg border p-2.5 ${hl("acquisitionChannels")}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={a.channel}
                      onChange={(e) => updateDeepRow("acquisitionChannels", i, { channel: e.target.value })}
                      placeholder="کانال (مثلاً: پیشنهاد ویژه به خریداران فروشگاه‌های رقیب)"
                      aria-label={`راه مشتری‌گیری ${formatFa(i + 1)}`}
                      className="h-9 min-w-40 flex-1"
                    />
                    <Input
                      value={a.approach}
                      onChange={(e) => updateDeepRow("acquisitionChannels", i, { approach: e.target.value })}
                      placeholder="روش دقیق (مثلاً: کد تخفیف ۲۰٪ برای ۱۰ خرید اول)"
                      aria-label={`روش مشتری‌گیری ${formatFa(i + 1)}`}
                      className="h-9 min-w-40 flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-9 w-9 shrink-0 p-0 text-muted-foreground"
                      onClick={() => removeDeepRow("acquisitionChannels", i)}
                      aria-label={`حذف راه مشتری‌گیری ${formatFa(i + 1)}`}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                  <Input
                    value={a.notes}
                    onChange={(e) => updateDeepRow("acquisitionChannels", i, { notes: e.target.value })}
                    placeholder="یادداشت — شرط جواب دادن (اختیاری)"
                    aria-label={`یادداشت راه مشتری‌گیری ${formatFa(i + 1)}`}
                    className="h-9"
                  />
                </div>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="idea-capital">یادداشت سرمایه</Label>
                <Textarea
                  id="idea-capital"
                  value={form.capitalNotes}
                  onChange={(e) => setField("capitalNotes", e.target.value)}
                  placeholder="مثلاً: حدود ۱۰ میلیون تومان برای مواد اولیه و ساخت سایت"
                  rows={2}
                  className={hl("capitalNotes")}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="idea-difficulty">یادداشت دشواری</Label>
                <Textarea
                  id="idea-difficulty"
                  value={form.difficultyNotes}
                  onChange={(e) => setField("difficultyNotes", e.target.value)}
                  placeholder="مثلاً: جذب مشتری اولیه و تأمین پایدار مواد"
                  rows={2}
                  className={hl("difficultyNotes")}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="idea-risk">یادداشت ریسک</Label>
                <Textarea
                  id="idea-risk"
                  value={form.riskNotes}
                  onChange={(e) => setField("riskNotes", e.target.value)}
                  placeholder="مثلاً: رقابت با نمونه‌های ارزان‌تر ماشینی"
                  rows={2}
                  className={hl("riskNotes")}
                />
              </div>
            </div>

            <Separator />

            <div className="space-y-3">
              <Label>لینک‌های تحقیق</Label>
              {form.links.map((link, idx) => (
                <div key={idx} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center">
                  <Input
                    value={link.title}
                    onChange={(e) =>
                      setField(
                        "links",
                        form.links.map((l, i) => (i === idx ? { ...l, title: e.target.value } : l))
                      )
                    }
                    placeholder="عنوان"
                    aria-label="عنوان لینک"
                    className="sm:flex-1"
                  />
                  <Input
                    value={link.url}
                    onChange={(e) =>
                      setField(
                        "links",
                        form.links.map((l, i) => (i === idx ? { ...l, url: e.target.value } : l))
                      )
                    }
                    placeholder="آدرس"
                    dir="ltr"
                    aria-label="آدرس لینک"
                    className="sm:flex-1"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-destructive"
                    onClick={() => setField("links", form.links.filter((_, i) => i !== idx))}
                    aria-label="حذف لینک"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                onClick={() => setField("links", [...form.links, { title: "", url: "" }])}
                className="h-11"
              >
                <Plus className="size-4" aria-hidden="true" />
                افزودن لینک
              </Button>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>
                انصراف
              </Button>
              <Button type="submit" disabled={saving} className="h-11">
                {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                {editingId ? "ذخیره تغییرات" : "ثبت ایده"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="حذف ایده"
        description={`ایده «${deleteTarget?.title ?? ""}» برای همیشه حذف می‌شود.`}
        confirmLabel="حذف"
        destructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}
