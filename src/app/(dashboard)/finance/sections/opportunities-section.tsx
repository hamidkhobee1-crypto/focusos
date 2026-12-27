"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronDown, ExternalLink, FlaskConical, Flag, Globe, History, Plus, Radar, RefreshCw, Search, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { VoiceGuide } from "@/components/shared/voice-guide";
import { SmartFillButton } from "@/components/shared/smart-fill-button";
import { Pager, type PagerInfo } from "@/components/shared/pager";
import { api } from "@/components/shared/api-client";
import { formatDateTimeFa, formatFa } from "@/components/shared/format";
import { cn } from "@/lib/utils";
import type { Idea } from "@/components/shared/api-types";

/* ── Honest-by-design: FocusOS never fabricates opportunities. Items below
   were recorded by the user, or pre-filled from one of two PROPOSAL surfaces:
   the advisory AI radar (decision #37 — hypotheses over the user's OWN idea,
   saved as sourceType AI with credibility UNKNOWN) or the optional REAL
   web-search adapter (proposal → user review → explicit save). The search
   card is driven by the server's honest `search.configured` state — when no
   search secret is configured, the search control is hidden entirely
   (decision #45: no developer-facing unconfigured copy in the user UI),
   never fake results. AI proposals never auto-persist: «پیش‌ثبت» only opens
   the form. ── */

import { RADAR_BASIS_LABELS, RADAR_GEOGRAPHY_LABELS, RADAR_HORIZON_LABELS, type AiRadarMarket, type AiRadarProposal } from "@/modules/opportunities/ai-radar";
import { ACQUISITION_PLAN_FIELDS, parseAcquisitionPlan, type AcquisitionPlan } from "@/modules/opportunities/acquisition";
// P1-W4 wave 0.33.0 — the dedicated pilot template for the roadmap's
// offer-pilot step (advice, not data — sourced from the user's own plan).
import { buildPilotTemplate, PILOT_METRIC_HINT } from "@/modules/finance/pilot-template";
import { RESEARCH_FRESHNESS_LABELS, RESEARCH_INTENT_LABELS, RESEARCH_INTENTS, type ResearchHit, type ResearchStats } from "@/modules/opportunities/market-research";
import { MARKETPLACE_DISCLAIMER, MARKETPLACE_NO_MATCH_NOTE, type MarketplaceEntry } from "@/modules/opportunities/marketplaces";

interface RadarHistoryItem {
  id: string;
  ideaId: string | null;
  ideaTitle: string;
  summary: string;
  proposals: AiRadarProposal[];
  // Wave #52 — persisted advisory market structure (null on pre-#52 rows:
  // the UI degrades honestly, never fabricates one).
  market?: AiRadarMarket | null;
  source: string;
  createdAt: string;
}

// Wave #58 — one persisted research run in the history ledger (defensively
// parsed server-side: corrupt rows degrade to empty/null, never fabricated).
interface ResearchHistoryItem {
  id: string;
  ideaId: string | null;
  ideaTitle: string;
  queries: Array<{ intent: string; query: string }>;
  stats: ResearchStats | null;
  hits: ResearchHit[];
  createdAt: string;
}

interface OpportunityProposal {
  title: string;
  url: string;
  snippet: string;
}

// Wave #58 — one real research hit rendered exactly the same everywhere (live
// results AND the persisted history): real http(s) link, real domain, and the
// freshness badge that always carries its basis in the tooltip.
const researchHitRow = (hit: ResearchHit, index: number) => (
  <li key={`${hit.url}-${index}`} className="text-[11px] leading-5">
    <span className="flex flex-wrap items-center gap-1.5">
      <a
        href={hit.url}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium hover:underline"
      >
        {hit.title}
        <ExternalLink className="mr-1 inline size-3 shrink-0" aria-hidden="true" />
      </a>
      <span className="text-muted-foreground" dir="ltr">{hit.domain}</span>
      <Badge
        variant={
          hit.freshness === "FRESH"
            ? "default"
            : hit.freshness === "AGING"
              ? "secondary"
              : hit.freshness === "STALE"
                ? "destructive"
                : "outline"
        }
        title={
          hit.dateBasis === "provider_age"
            ? "تازگی از سیگنال خود ارائه‌دهندهٔ جست‌وجو"
            : hit.dateBasis === "content_date"
              ? "تازگی از تاریخِ صریحِ داخل متن نتیجه"
              : "هیچ سیگنال تاریخی واقعی نبود — عمداً بی‌تاریخ می‌ماند"
        }
      >
        {RESEARCH_FRESHNESS_LABELS[hit.freshness]}
      </Badge>
    </span>
    {hit.snippet ? (
      <span className="block text-muted-foreground">{hit.snippet}</span>
    ) : null}
  </li>
);

type SearchStatus = "idle" | "loading" | "ok" | "unconfigured" | "error";

interface Opportunity {
  id: string;
  title: string;
  description: string;
  sourceUrl: string;
  sourceType: string;
  credibility: string;
  pros: string; // JSON string[]
  cons: string; // JSON string[]
  suggestedAction: string;
  relatedIdeaId: string | null;
  status: string;
  notes: string;
  // P1 wave 0.31.0 — the user-owned §7.4 acquisition plan (JSON text).
  acquisitionPlan: string;
  createdAt: string;
  updatedAt: string;
}

// P1 wave 0.30.0 — the server-derived revenue verification level (L1–L6).
// Shape mirrors GET /api/opportunities/[id]/verification.
interface OpportunityVerification {
  opportunityId: string;
  verification: {
    level: number;
    label: string;
    missing: string[];
    predictionNote: string | null;
  };
  sums: {
    receivedRevenue: number;
    committedRevenue: number;
    invoicedRevenue: number;
    estimatedOrPotentialRevenue: number;
    marketEvidenceCount: number;
    customerEvidenceCount: number;
    intentEvidenceCount: number;
    customerCount: number;
  };
}

// P1 wave 0.31.0 — the First Customer Roadmap (§7.5) + the §7.4 plan gaps.
// Shape mirrors GET /api/opportunities/[id]/roadmap.
interface OpportunityRoadmap {
  opportunityId: string;
  roadmap: {
    steps: { key: string; title: string; status: string; basis: string; missing: string | null }[];
    doneCount: number;
    total: number;
    summary: string;
    nextAction: string | null;
    planFieldsProvided: number;
  };
  planGaps: string[];
  plan: AcquisitionPlan;
}

const ROADMAP_STATUS_LABELS: Record<string, string> = {
  DONE: "انجام‌شده",
  IN_PROGRESS: "در جریان",
  NOT_STARTED: "شروع‌نشده",
};
const ROADMAP_STATUS_TONE: Record<string, string> = {
  DONE: "text-emerald-600 dark:text-emerald-400",
  IN_PROGRESS: "text-amber-600 dark:text-amber-400",
  NOT_STARTED: "text-muted-foreground",
};

const SOURCE_TYPE_LABELS: Record<string, string> = {
  MANUAL: "ثبت دستی",
  AI: "تحلیل AI",
  WEB: "وب",
  NEWS: "خبر",
  REPORT: "گزارش",
  GITHUB: "گیت‌هاب",
  PLATFORM: "پلتفرم",
  PARTNERSHIP: "همکاری",
  API: "API",
};

const CREDIBILITY_LABELS: Record<string, string> = {
  HIGH: "قابلیت اعتماد بالا",
  MEDIUM: "متوسط",
  LOW: "کم",
  UNKNOWN: "نامشخص",
};

const CREDIBILITY_TONE: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  HIGH: "default",
  MEDIUM: "secondary",
  LOW: "destructive",
  UNKNOWN: "outline",
};

const STATUS_LABELS: Record<string, string> = {
  NEW: "جدید",
  REVIEWING: "در بررسی",
  ACTED: "اقدام شد",
  DISMISSED: "کنار گذاشته شد",
};

function parseList(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

interface OpportunityForm {
  title: string;
  description: string;
  sourceUrl: string;
  sourceType: string;
  credibility: string;
  prosInput: string;
  consInput: string;
  suggestedAction: string;
  relatedIdeaId: string;
  notes: string;
  status: string;
  // P1 wave 0.31.0 — the §7.4 acquisition plan fields (edit-mode only).
  plan: Record<string, string>;
}

const emptyForm: OpportunityForm = {
  title: "",
  description: "",
  sourceUrl: "",
  sourceType: "MANUAL",
  credibility: "UNKNOWN",
  prosInput: "",
  consInput: "",
  suggestedAction: "",
  relatedIdeaId: "NONE",
  notes: "",
  status: "NEW",
  plan: {},
};

function toForm(o: Opportunity): OpportunityForm {
  return {
    title: o.title,
    description: o.description,
    sourceUrl: o.sourceUrl,
    sourceType: o.sourceType,
    credibility: o.credibility,
    prosInput: parseList(o.pros).join("، "),
    consInput: parseList(o.cons).join("، "),
    suggestedAction: o.suggestedAction,
    relatedIdeaId: o.relatedIdeaId ?? "NONE",
    notes: o.notes,
    status: o.status,
    // P1 wave 0.31.0 — the stored plan parsed defensively (corrupt rows
    // read as the empty plan; the fields then report themselves as gaps).
    plan: { ...parseAcquisitionPlan(o.acquisitionPlan) as unknown as Record<string, string> },
  };
}

export default function OpportunitiesPage() {
  const [items, setItems] = React.useState<Opportunity[]>([]);
  const [ideas, setIdeas] = React.useState<Idea[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  // Phase G: real pagination — the pager pages through the server-filtered set.
  const [page, setPage] = React.useState(1);
  const [pagerInfo, setPagerInfo] = React.useState<PagerInfo | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<OpportunityForm>(emptyForm);
  const [saving, setSaving] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<Opportunity | null>(null);
  const [searchConfigured, setSearchConfigured] = React.useState<boolean | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searchStatus, setSearchStatus] = React.useState<SearchStatus>("idle");
  const [searchResults, setSearchResults] = React.useState<OpportunityProposal[]>([]);
  const [searchMessage, setSearchMessage] = React.useState("");
  // Decision #37: advisory AI radar — hypotheses over the user's OWN idea.
  const [radarIdeaId, setRadarIdeaId] = React.useState("");
  const [radarStatus, setRadarStatus] = React.useState<"idle" | "loading" | "ok" | "error">("idle");
  const [radarSummary, setRadarSummary] = React.useState("");
  const [radarProposals, setRadarProposals] = React.useState<AiRadarProposal[]>([]);
  const [radarMessage, setRadarMessage] = React.useState("");
  // Decision #40 — real-marketplace suggestions + analysis history.
  const [radarMarkets, setRadarMarkets] = React.useState<MarketplaceEntry[]>([]);
  // Wave 0.29.0 (P0) — deterministic evidence reporting + honest zero state.
  const [radarInsufficient, setRadarInsufficient] = React.useState(false);
  const [radarGaps, setRadarGaps] = React.useState<string[]>([]);
  // P1 wave 0.31.0 — the §7.1 profile gaps shown next to the radar output.
  const [radarProfileGaps, setRadarProfileGaps] = React.useState<string[]>([]);
  const [radarEvidenceNote, setRadarEvidenceNote] = React.useState("");
  const [radarHistory, setRadarHistory] = React.useState<RadarHistoryItem[]>([]);
  // Wave #52 (audit §5) — the advisory market structure of the latest analysis
  // and the real-web research outcome (independent of the AI analysis).
  const [radarMarket, setRadarMarket] = React.useState<AiRadarMarket | null>(null);
  const [researchStatus, setResearchStatus] = React.useState<"idle" | "loading" | "ok" | "error">("idle");
  const [researchHits, setResearchHits] = React.useState<ResearchHit[]>([]);
  const [researchStats, setResearchStats] = React.useState<ResearchStats | null>(null);
  const [researchMessage, setResearchMessage] = React.useState("");
  // Wave #58 — the research-run history ledger (bounded to 30 rows).
  const [researchHistoryOpen, setResearchHistoryOpen] = React.useState(false);
  const [researchHistory, setResearchHistory] = React.useState<ResearchHistoryItem[]>([]);
  const [historyOpen, setHistoryOpen] = React.useState(false);

  // Keep the radar selector on a real idea once the list arrives.
  React.useEffect(() => {
    setRadarIdeaId((cur) => (cur && ideas.some((i) => i.id === cur) ? cur : ideas[0]?.id ?? ""));
  }, [ideas]);

  // ── P1 wave 0.30.0 — the deterministic revenue verification level (L1–L6) ──
  // Fetched per opportunity on demand from the server-side calculator; the
  // level is derived from real ledger rows only — predictions never promote
  // it, and the missing-evidence list is shown as-is, never invented.
  const [verifications, setVerifications] = React.useState<
    Record<string, OpportunityVerification | "loading" | "error">
  >({});
  const loadVerification = React.useCallback(async (id: string) => {
    setVerifications((prev) => ({ ...prev, [id]: "loading" }));
    try {
      const res = await api<OpportunityVerification>(
        `/api/opportunities/${id}/verification`
      );
      setVerifications((prev) => ({ ...prev, [id]: res }));
    } catch {
      setVerifications((prev) => ({ ...prev, [id]: "error" }));
    }
  }, []);

  // ── P1 wave 0.31.0 — the First Customer Roadmap (§7.5), derived per
  // opportunity on demand from the §7.4 plan + real ledger rows only. ──
  const [roadmaps, setRoadmaps] = React.useState<
    Record<string, OpportunityRoadmap | "loading" | "error">
  >({});
  const loadRoadmap = React.useCallback(async (id: string) => {
    setRoadmaps((prev) => ({ ...prev, [id]: "loading" }));
    try {
      const res = await api<OpportunityRoadmap>(`/api/opportunities/${id}/roadmap`);
      setRoadmaps((prev) => ({ ...prev, [id]: res }));
    } catch {
      setRoadmaps((prev) => ({ ...prev, [id]: "error" }));
    }
  }, []);

  // ── P1-W4 wave 0.33.0 — the dedicated pilot-template dialog. The offer-pilot
  // step's missing action finally gets its own door: a deterministic draft
  // built from the §7.4 plan (buildPilotTemplate), the user edits it, and the
  // create goes through the SAME POST /api/experiments the experiments desk
  // uses — attribution to this opportunity is fixed, never smuggled. The
  // honest invariant is surfaced inside the dialog: a PLANNED pilot never
  // completes the roadmap step; only a RUNNING/DONE experiment or a real
  // COMMITTED/INVOICED ledger row counts. ──
  interface PilotFormState {
    title: string;
    hypothesis: string;
    method: string;
    metricTarget: string;
    costNotes: string;
    status: string;
  }
  const EMPTY_PILOT_FORM: PilotFormState = { title: "", hypothesis: "", method: "", metricTarget: "", costNotes: "", status: "PLANNED" };
  const [pilotDialogOpen, setPilotDialogOpen] = React.useState(false);
  const [pilotForm, setPilotForm] = React.useState<PilotFormState>(EMPTY_PILOT_FORM);
  const [pilotOpportunity, setPilotOpportunity] = React.useState<Opportunity | null>(null);
  const [pilotSaving, setPilotSaving] = React.useState(false);

  const openPilotDialog = React.useCallback((o: Opportunity, roadmap: OpportunityRoadmap) => {
    const tpl = buildPilotTemplate(o.title, roadmap.plan);
    setPilotOpportunity(o);
    setPilotForm({ ...EMPTY_PILOT_FORM, ...tpl });
    setPilotDialogOpen(true);
  }, []);

  const submitPilot = React.useCallback(async () => {
    if (!pilotOpportunity) return;
    if (pilotForm.title.trim().length < 2) {
      toast.error("عنوان آزمایش الزامی است (حداقل ۲ نویسه).");
      return;
    }
    setPilotSaving(true);
    try {
      await api("/api/experiments", {
        method: "POST",
        body: JSON.stringify({
          opportunityId: pilotOpportunity.id,
          title: pilotForm.title.trim(),
          hypothesis: pilotForm.hypothesis.trim(),
          method: pilotForm.method.trim(),
          metricTarget: pilotForm.metricTarget.trim(),
          costNotes: pilotForm.costNotes.trim(),
          status: pilotForm.status === "RUNNING" ? "RUNNING" : "PLANNED",
        }),
      });
      toast.success(
        pilotForm.status === "RUNNING"
          ? "آزمایش پایلوت ثبت شد و در حال اجراست."
          : "آزمایش پایلوت برنامه‌ریزی‌شده ثبت شد — شروع واقعی آن را همان‌جا اعلام کن."
      );
      setPilotDialogOpen(false);
      void loadRoadmap(pilotOpportunity.id);
      setPilotOpportunity(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ثبت آزمایش پایلوت ناموفق بود");
    } finally {
      setPilotSaving(false);
    }
  }, [pilotForm, pilotOpportunity, loadRoadmap]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      // Phase G: the UI always requests a page so older records stay reachable.
      params.set("page", String(page));
      params.set("pageSize", "50");
      const [opp, ideaRes] = await Promise.all([
        api<{ opportunities: Opportunity[]; search?: { configured?: boolean }; hasMore?: boolean; page?: number; pageSize?: number }>(
          `/api/opportunities?${params.toString()}`
        ),
        api<{ ideas: Idea[] }>("/api/ideas"),
      ]);
      setItems(Array.isArray(opp?.opportunities) ? opp.opportunities : []);
      setIdeas(Array.isArray(ideaRes?.ideas) ? ideaRes.ideas : []);
      setSearchConfigured(typeof opp?.search?.configured === "boolean" ? opp.search.configured : null);
      setPagerInfo(
        typeof opp?.page === "number"
          ? {
              page: opp.page,
              pageSize: typeof opp.pageSize === "number" ? opp.pageSize : 50,
              hasMore: opp?.hasMore === true,
            }
          : null
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page]);

  // Filter changes always jump back to page 1 — the pager never hides on a
  // page that no longer matches the active filter.
  React.useEffect(() => {
    setPage(1);
  }, [statusFilter]);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Decision #40 — load the radar analysis history once (bounded to 30 rows).
  React.useEffect(() => {
    if (historyOpen && radarHistory.length === 0) {
      void api<{ history: RadarHistoryItem[] }>("/api/opportunities/radar")
        .then((res) => setRadarHistory(Array.isArray(res?.history) ? res.history : []))
        .catch(() => setRadarHistory([]));
    }
  }, [historyOpen, radarHistory.length]);

  // Wave #58 — load the research-run history once per open (bounded to 30).
  React.useEffect(() => {
    if (researchHistoryOpen && researchHistory.length === 0) {
      void api<{ history: ResearchHistoryItem[] }>("/api/opportunities/radar/research")
        .then((res) => setResearchHistory(Array.isArray(res?.history) ? res.history : []))
        .catch(() => setResearchHistory([]));
    }
  }, [researchHistoryOpen, researchHistory.length]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openEdit = (o: Opportunity) => {
    setEditingId(o.id);
    setForm(toForm(o));
    setFormOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error("عنوان فرصت الزامی است.");
      return;
    }
    const splitList = (s: string) =>
      s
        .split(/[،,\n]/)
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 10);
    const base = {
      title: form.title.trim(),
      description: form.description,
      sourceUrl: form.sourceUrl.trim(),
      sourceType: form.sourceType,
      credibility: form.credibility,
      pros: splitList(form.prosInput),
      cons: splitList(form.consInput),
      suggestedAction: form.suggestedAction,
      relatedIdeaId: form.relatedIdeaId === "NONE" ? null : form.relatedIdeaId,
      notes: form.notes,
    };
    setSaving(true);
    try {
      if (editingId) {
        await api(`/api/opportunities/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify({ ...base, status: form.status, acquisitionPlan: form.plan }),
        });
        toast.success("فرصت ذخیره شد");
      } else {
        await api("/api/opportunities", { method: "POST", body: JSON.stringify(base) });
        toast.success("فرصت ثبت شد");
      }
      setFormOpen(false);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api(`/api/opportunities/${deleteTarget.id}`, { method: "DELETE" });
      toast.success("فرصت حذف شد");
      setDeleteTarget(null);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const ideaTitle = (id: string | null) =>
    id ? ideas.find((i) => i.id === id)?.title ?? null : null;

  const runSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) {
      toast.error("عبارت جست‌وجو حداقل دو نویسه است.");
      return;
    }
    setSearchStatus("loading");
    try {
      const res = await api<{ status: string; message?: string; results?: OpportunityProposal[] }>(
        `/api/opportunities/search?q=${encodeURIComponent(q)}`
      );
      setSearchResults(Array.isArray(res?.results) ? res.results : []);
      setSearchMessage(res?.message ?? "");
      setSearchStatus(
        res?.status === "ok" ? "ok" : res?.status === "unconfigured" ? "unconfigured" : "error"
      );
    } catch (error) {
      setSearchStatus("error");
      setSearchMessage(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const prefillFromResult = (r: OpportunityProposal) => {
    setEditingId(null);
    setForm({
      ...emptyForm,
      title: r.title.slice(0, 200),
      description: r.snippet,
      sourceUrl: r.url,
      sourceType: "WEB",
      credibility: "UNKNOWN",
    });
    setFormOpen(true);
  };

  const runRadar = async () => {
    if (!radarIdeaId) {
      toast.error("ابتدا یک ایده انتخاب کنید.");
      return;
    }
    setRadarStatus("loading");
    setRadarMessage("");
    try {
      const res = await api<{
        status: string;
        summary?: string;
        proposals?: AiRadarProposal[];
        market?: AiRadarMarket | null;
        marketplaces?: MarketplaceEntry[];
        gaps?: string[];
        profileGaps?: string[];
        evidenceNote?: string;
      }>("/api/opportunities/radar", { method: "POST", body: JSON.stringify({ ideaId: radarIdeaId }) });
      setRadarSummary(typeof res?.summary === "string" ? res.summary : "");
      setRadarProposals(Array.isArray(res?.proposals) ? res.proposals : []);
      // Wave #52 — the market structure the model actually produced (or null:
      // absent never becomes fabricated data).
      setRadarMarket(res?.market && typeof res.market === "object" ? res.market : null);
      setRadarMarkets(Array.isArray(res?.marketplaces) ? res.marketplaces : []);
      // Wave 0.29.0 (P0) — the honest zero path + deterministic evidence note.
      const insufficient = res?.status === "insufficient_input";
      setRadarInsufficient(Boolean(insufficient));
      setRadarGaps(Array.isArray(res?.gaps) ? res.gaps.filter((g) => typeof g === "string") : []);
      setRadarProfileGaps(Array.isArray(res?.profileGaps) ? res.profileGaps.filter((g) => typeof g === "string") : []);
      setRadarEvidenceNote(typeof res?.evidenceNote === "string" ? res.evidenceNote : "");
      setRadarStatus("ok");
      setRadarHistory([]); // refetch on next history open
      if (insufficient) {
        toast.error("دادهٔ ایده برای تحلیل کافی نیست — هیچ فرضیه‌ای ساخته نشد؛ فیلدهای خالی را تکمیل کنید.");
      } else {
        toast.success(`${res?.proposals?.length ?? 0} تحلیل فرآصتی ساخته شد و در تاریخچه ثبت شد`);
      }
    } catch (error) {
      setRadarStatus("error");
      setRadarMessage(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  // Wave #52 (audit §5) — REAL web research for the selected idea: four
  // intents over the optional search provider, deduped with freshness
  // labels. Wave #58 — a successful run is persisted as a history row
  // (researchRunId); the hits themselves stay advisory. Hidden entirely when
  // the search service is unconfigured (decision #45).
  const runResearch = async () => {
    if (!radarIdeaId) {
      toast.error("ابتدا یک ایده انتخاب کنید.");
      return;
    }
    setResearchStatus("loading");
    setResearchMessage("");
    try {
      const res = await api<{
        status: string;
        hits?: ResearchHit[];
        stats?: ResearchStats;
        message?: string;
        researchRunId?: string | null;
      }>("/api/opportunities/radar/research", {
        method: "POST",
        body: JSON.stringify({ ideaId: radarIdeaId }),
      });
      if (res?.status === "ok") {
        setResearchHits(Array.isArray(res.hits) ? res.hits : []);
        setResearchStats(res.stats && typeof res.stats === "object" ? res.stats : null);
        setResearchStatus("ok");
        setResearchHistory([]); // refetch on next history open (wave #58)
        toast.success(`${formatFa(res.stats?.hitsAfterDedupe ?? 0)} نتیجهٔ واقعی پس از حذف تکراری`);
      } else {
        setResearchStatus("error");
        setResearchMessage(
          typeof res?.message === "string" && res.message
            ? res.message
            : "پژوهش وب پاسخ معتبر نداد — بعداً دوباره تلاش کنید."
        );
      }
    } catch (error) {
      setResearchStatus("error");
      setResearchMessage(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  // AI proposals NEVER auto-persist — prefill opens the review form with the
  // honest provenance (sourceType AI, credibility UNKNOWN) already set.
  const prefillFromProposal = (p: AiRadarProposal) => {
    setEditingId(null);
    setForm({
      ...emptyForm,
      title: p.title.slice(0, 200),
      description: `مدل درآمدی: ${p.revenueModel} — ${p.description}`.slice(0, 4000),
      sourceType: "AI",
      credibility: "UNKNOWN",
      prosInput: p.pros.join("، "),
      consInput: p.cons.join("، "),
      suggestedAction: p.suggestedAction,
      // Decision #46 — the #44 geography survives into the saved record: a
      // GLOBAL/BOTH path must not silently flatten to an unlabeled record.
      notes: `از تحلیل هوشمند رادار — جغرافیا: ${RADAR_GEOGRAPHY_LABELS[p.geography] ?? "داخل ایران"} — افق: ${RADAR_HORIZON_LABELS[p.horizon] ?? p.horizon} — شواهد لازم: ${p.evidenceNeed}`.slice(0, 4000),
    });
    setFormOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="رادار فرصت‌های درآمدی"
        voiceClip="opportunities"
        description="روی ایده‌های خودتان تحلیل هوشمند فرصت‌های درآمدی بگیرید، وب را جست‌وجو کنید و فرصت‌هایی که خودتان می‌بینید را با منبع و سطح اعتماد ثبت کنید؛ سیستم هرگز فرصت یا منبع جعلی نمی‌سازد."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              به‌روزرسانی
            </Button>
            <Button onClick={openCreate} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              فرصت جدید
            </Button>
          </div>
        }
      />

      {/* Decision #37: the AI radar card — the always-on professional core.
          It works without any web-search secret: the analysis runs on the
          user's OWN recorded idea through the shared honest AI chain. */}
      <Card className="py-0">
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <Sparkles className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <h2 className="truncate font-semibold">تحلیل هوشمند فرصت‌های درآمدی</h2>
                <p className="text-xs leading-5 text-muted-foreground">
                  روی ایدهٔ ثبت‌شدهٔ خودتان فرضیه‌های درآمدی مشورتی می‌سازد — بدون منبع جعلی، با شواهدِ لازم برای هر فرضیه.
                </p>
              </div>
            </div>
            <div className="flex w-full shrink-0 gap-2 sm:w-auto">
              <Select
                value={radarIdeaId}
                onValueChange={setRadarIdeaId}
                disabled={ideas.length === 0 || radarStatus === "loading"}
              >
                <SelectTrigger
                  className="w-full sm:w-56"
                  aria-label="ایدهٔ هدف تحلیل"
                >
                  <SelectValue placeholder={ideas.length ? "انتخاب ایده" : "ایده‌ای ثبت نشده"} />
                </SelectTrigger>
                <SelectContent>
                  {ideas.map((i) => (
                    <SelectItem key={i.id} value={i.id}>
                      {i.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                onClick={() => void runRadar()}
                disabled={ideas.length === 0 || !radarIdeaId || radarStatus === "loading"}
                className="h-11 shrink-0"
              >
                <Sparkles className="size-4" aria-hidden="true" />
                {radarStatus === "loading" ? "در حال تحلیل…" : "تحلیل"}
              </Button>
            </div>
          </div>
          {ideas.length === 0 ? (
            <p className="text-xs leading-6 text-muted-foreground">
              برای تحلیل هوشمند، ابتدا در بخش «ایده‌ها» یک ایده ثبت کنید؛ رادار فقط روی دادهٔ واقعی خودتان تحلیل می‌سازد.
            </p>
          ) : null}
          {radarStatus === "ok" ? (
            <div className="space-y-3">
              <p className="text-sm leading-6">{radarSummary}</p>
              {/* Wave 0.29.0 (P0-8) — deterministic evidence basis, computed
                  server-side from the provenance ledger + profile (never
                  model-invented) — and the honest zero-proposal panel when
                  the idea is too thin to ground any analysis. */}
              {radarEvidenceNote ? (
                <p className="rounded-md border bg-muted/30 px-2.5 py-2 text-[11px] leading-5 text-muted-foreground">{radarEvidenceNote}</p>
              ) : null}
              {/* P1 wave 0.31.0 — the §7.1 profile gaps: profile facts whose
                  absence materially changes the recommendation, shown verbatim
                  (never invented around). Rendered whenever the radar ran. */}
              {radarProfileGaps.length ? (
                <div className="rounded-md border border-amber-500/30 bg-amber-500/5 px-2.5 py-2 text-[11px] leading-5">
                  <p className="font-medium">خلأهای پروفایل درآمدی — از تنظیمات تکمیل کنید تا پیشنهادها واقعی‌تر شوند:</p>
                  <ul className="mt-1 list-disc space-y-0.5 ps-5 text-muted-foreground">
                    {radarProfileGaps.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {radarInsufficient ? (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
                  <p className="text-xs font-semibold">هیچ فرضیه‌ای ساخته نشد — تحلیل بدون پایهٔ داده، عمداً انجام نمی‌شود.</p>
                  {radarGaps.length ? (
                    <ul className="mt-1.5 list-disc space-y-1 pr-4">
                      {radarGaps.map((g, i) => (
                        <li key={`gap-${i}`} className="text-[11px] leading-5">{g}</li>
                      ))}
                    </ul>
                  ) : null}
                  <p className="mt-1.5 text-[11px] leading-5 text-muted-foreground">فیلدها را در بخش «ایده‌ها» تکمیل کنید و دوباره «تحلیل» بزنید — هیچ تحلیلی در تاریخچه ثبت نشده است.</p>
                </div>
              ) : null}
              {!radarInsufficient ? (
              <>
              <ul className="space-y-2">
                {radarProposals.map((p, i) => (
                  <li key={`${p.title}-${i}`} className="space-y-2 rounded-md border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">{formatFa(i + 1)}. {p.title}</h3>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">{RADAR_HORIZON_LABELS[p.horizon]}</Badge>
                        <Badge
                          variant={p.basis === "OWN_DATA" ? "default" : "secondary"}
                          title={p.basis === "OWN_DATA" ? "این فرضیه مستقیم از فیلدهای ایدهٔ شما ساخته شده" : "این فرضیه از شناخت کلی دستهٔ محصول/خدمت استنتاج شده"}
                        >
                          {RADAR_BASIS_LABELS[p.basis] ?? "استنتاج دسته‌بندی"}
                        </Badge>
                        {/* Decision #44 — honest geography badge on every proposal. */}
                        <Badge
                          variant={p.geography === "IRAN" ? "outline" : "default"}
                          className="gap-1"
                          title={p.geography === "IRAN" ? "این مسیر درآمدی داخل ایران است" : "این مسیر درآمدی خارج از ایران یا ترکیبی است"}
                        >
                          <Globe className="size-3" aria-hidden="true" />
                          {RADAR_GEOGRAPHY_LABELS[p.geography] ?? "داخل ایران"}
                        </Badge>
                      </div>
                    </div>
                    <p className="text-xs leading-6 text-muted-foreground">{p.description}</p>
                    <p className="text-xs leading-6">
                      <span className="font-medium">مدل درآمدی:</span> {p.revenueModel}
                    </p>
                    {p.pros.length ? (
                      <p className="text-xs leading-6 text-primary">امتیازها: {p.pros.join("، ")}</p>
                    ) : null}
                    {p.cons.length ? (
                      <p className="text-xs leading-6 text-destructive">محدودیت‌ها: {p.cons.join("، ")}</p>
                    ) : null}
                    <p className="text-xs leading-6">
                      <span className="font-medium">اقدام پیشنهادی:</span> {p.suggestedAction}
                    </p>
                    <p className="text-xs leading-6">
                      <span className="font-medium">شواهد لازم:</span> {p.evidenceNeed}
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] text-muted-foreground">مشورتی — اعتبار نامشخص</p>
                      <Button variant="outline" size="sm" onClick={() => prefillFromProposal(p)}>
                        پیش‌ثبت
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] leading-6 text-muted-foreground">
                فرضیه‌های بالا مشورتی‌اند و هرگز مدرک بازار محسوب نمی‌شوند؛ با «پیش‌ثبت» وارد فرم شوید، بازبینی کنید و خودتان ذخیره کنید — سطح اعتماد «نامشخص» می‌ماند.
              </p>
              {radarMarket ? (
                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-xs font-semibold">ساختار بازار (مشورتی)</p>
                  <div className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-2">
                    <div className="rounded-md border bg-background p-2.5">
                      <p className="text-[11px] font-semibold">بخش‌بندی بازار</p>
                      <ul className="mt-1.5 space-y-1.5">
                        {radarMarket.segments.map((s, i) => (
                          <li key={`seg-${i}`} className="text-[11px] leading-5">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium">{s.title}</span>
                              <Badge
                                variant={s.basis === "OWN_DATA" ? "default" : "secondary"}
                                title={s.basis === "OWN_DATA" ? "بر فیلدهای ایدهٔ شما" : "استنتاج از شناخت کلی دسته"}
                              >
                                {RADAR_BASIS_LABELS[s.basis] ?? "استنتاج دسته‌بندی"}
                              </Badge>
                            </span>
                            <span className="block text-muted-foreground">{s.description}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-md border bg-background p-2.5">
                      <p className="text-[11px] font-semibold">
                        گزینه‌های قیمت‌گذاری <span className="font-normal text-muted-foreground">(مدل و دلیل — بدون عدد)</span>
                      </p>
                      <ul className="mt-1.5 space-y-1.5">
                        {radarMarket.pricingOptions.map((s, i) => (
                          <li key={`price-${i}`} className="text-[11px] leading-5">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium">{s.title}</span>
                              <Badge
                                variant={s.basis === "OWN_DATA" ? "default" : "secondary"}
                                title={s.basis === "OWN_DATA" ? "بر فیلدهای ایدهٔ شما" : "استنتاج از شناخت کلی دسته"}
                              >
                                {RADAR_BASIS_LABELS[s.basis] ?? "استنتاج دسته‌بندی"}
                              </Badge>
                            </span>
                            <span className="block text-muted-foreground">{s.description}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-md border bg-background p-2.5">
                      <p className="text-[11px] font-semibold">الگوهای رقبا <span className="font-normal text-muted-foreground">(نوع، نه نام جعلی)</span></p>
                      <ul className="mt-1.5 space-y-1.5">
                        {radarMarket.competitorTypes.map((c, i) => (
                          <li key={`comp-${i}`} className="text-[11px] leading-5">
                            <span className="font-medium">{c.pattern}</span>
                            <span className="block text-muted-foreground">{c.whyRelevant}</span>
                            <span className="block text-primary/80">وارسی لازم: {c.verifyNeed}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-md border bg-background p-2.5">
                      <p className="text-[11px] font-semibold">
                        کانال‌های جذب مشتری <span className="font-normal text-muted-foreground">(مشتری کجا پیدا می‌شود و چطور اولین تماس برقرار می‌شود — جدا از مدل درآمدی و مارکت‌پلیس)</span>
                      </p>
                      <ul className="mt-1.5 space-y-1.5">
                        {radarMarket.channels.map((s, i) => (
                          <li key={`chan-${i}`} className="text-[11px] leading-5">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium">{s.title}</span>
                              <Badge
                                variant={s.basis === "OWN_DATA" ? "default" : "secondary"}
                                title={s.basis === "OWN_DATA" ? "بر فیلدهای ایدهٔ شما" : "استنتاج از شناخت کلی دسته"}
                              >
                                {RADAR_BASIS_LABELS[s.basis] ?? "استنتاج دسته‌بندی"}
                              </Badge>
                            </span>
                            <span className="block text-muted-foreground">{s.description}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <p className="mt-2 text-[10.5px] leading-5 text-muted-foreground">
                    بخش بازار مشورتی است؛ مدل هرگز نام شرکت، نام محصول یا عدد قیمت نمی‌سازد — فقط الگو و «چه چیزی باید وارسی شود». نام‌ها و اعداد واقعی را با «پژوهش وب بازار» و شواهد خودتان پیدا کنید.
                  </p>
                </div>
              ) : (
                <p className="text-[11px] leading-5 text-muted-foreground">
                  ساختار بازار در این تحلیل موجود نیست — تحلیل دوباره بگیرید؛ سیستم عمداً هیچ بخش جعلی نمی‌سازد.
                </p>
              )}
              </>
              ) : null}

              {/* Wave 0.29.0 (P0-7) — the three concepts stay visually and
                  verbally separate: REVENUE MODEL (per-proposal «مدل درآمدی»),
                  ACQUISITION CHANNELS (the market structure block above), and
                  MARKETPLACES (this static curated directory). The market
                  structure block above is hidden on the insufficient path —
                  nothing advisory renders when nothing was analyzed. */}
              {radarMarkets.length > 0 ? (
                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-xs font-semibold">مارکت‌پلیس‌های فروش — محلِ لیست‌شدن محصول/خدمت (ایران و جهان)</p>
                  <p className="mt-0.5 text-[10.5px] leading-5 text-muted-foreground">این فهرست فقط «محل فروش» است — از «مدل درآمدی» فرضیه‌ها و «کانال‌های جذب مشتری» جدا است؛ فقط پلتفرم‌های مرتبط با دستهٔ ایده می‌آیند.</p>
                  <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {radarMarkets.map((m) => (
                      <li key={m.name} className="rounded-md border bg-background p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <a
                            href={m.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1 text-sm font-medium hover:underline"
                          >
                            {m.name}
                            <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                          </a>
                          {/* Decision #44 — explicit IRAN/GLOBAL badge per platform. */}
                          <Badge
                            variant={m.region === "GLOBAL" ? "default" : "outline"}
                            className="gap-1 shrink-0"
                            title={m.region === "GLOBAL" ? "پلتفرم جهانی — مشتری خارج از ایران" : "پلتفرم داخلی — مشتری در ایران"}
                          >
                            <Globe className="size-3" aria-hidden="true" />
                            {m.region === "GLOBAL" ? "جهانی" : "ایران"}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-5 text-muted-foreground">{m.bestFor}</p>
                        {/* Decision #44 — registration + customer-acquisition guidance
                            (disclosed on demand, advisory common knowledge). */}
                        <details className="mt-1.5 group">
                          <summary className="flex cursor-pointer select-none items-center gap-1 text-[11px] font-medium text-primary transition-colors hover:underline">
                            <ChevronDown className="size-3 transition-transform group-open:rotate-180" aria-hidden="true" />
                            راهنمای ثبت‌نام و مشتری‌گیری
                          </summary>
                          <div className="mt-1.5 space-y-1.5">
                            <div>
                              <p className="text-[11px] font-semibold">ثبت‌نام:</p>
                              <ol className="mt-0.5 list-decimal space-y-0.5 pr-4 text-[11px] leading-5 text-muted-foreground">
                                {m.signup.map((s) => (
                                  <li key={s}>{s}</li>
                                ))}
                              </ol>
                            </div>
                            <div>
                              <p className="text-[11px] font-semibold">مشتری‌گیری:</p>
                              <ul className="mt-0.5 list-disc space-y-0.5 pr-4 text-[11px] leading-5 text-muted-foreground">
                                {m.customers.map((c) => (
                                  <li key={c}>{c}</li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        </details>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[10.5px] leading-5 text-muted-foreground">{MARKETPLACE_DISCLAIMER}</p>
                </div>
              ) : (
                <p className="text-[11px] leading-5 text-muted-foreground">{MARKETPLACE_NO_MATCH_NOTE}</p>
              )}
            </div>
          ) : null}
          {radarStatus === "error" && radarMessage ? (
            <p className="text-xs leading-6 text-destructive">{radarMessage}</p>
          ) : null}

          {/* Wave #52 (audit §5) — REAL web market research for the selected
              idea: four intents, deterministic dedupe, freshness labels with
              their basis. Wave #58 — every successful run is persisted as a
              research-run history row; the hits themselves stay advisory.
              Hidden entirely when the search service is unconfigured
              (decision #45 — no developer-facing unconfigured copy in the
              user UI). */}
          {searchConfigured === true ? (
            <div className="border-t pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold">پژوهش واقعی وب برای همین ایده</p>
                  <p className="text-[11px] leading-5 text-muted-foreground">
                    چهار پرسش واقعی (رقبا، قیمت‌گذاری، اندازهٔ بازار، کانال فروش) روی ایدهٔ انتخاب‌شدهٔ بالا جست‌وجو می‌شود؛ نتایج با حذف تکراری و برچسب تازگیِ منبع می‌آیند، هر رانِ موفق در «تاریخچهٔ پژوهش» ذخیره می‌شود ولی هیچ نتیجه‌ای خودکار به فرصت تبدیل نمی‌شود.
                  </p>
                </div>
                <Button
                  variant="outline"
                  onClick={() => void runResearch()}
                  disabled={!radarIdeaId || researchStatus === "loading"}
                  className="h-9 shrink-0"
                >
                  <Search className="size-4" aria-hidden="true" />
                  {researchStatus === "loading" ? "در حال پژوهش…" : "پژوهش وب بازار"}
                </Button>
              </div>
              {researchStatus === "ok" ? (
                <div className="mt-2 space-y-2">
                  {researchStats ? (
                    <p className="text-[11px] leading-5 text-muted-foreground">
                      {formatFa(researchStats.queriesRun)} پرسش واقعی · {formatFa(researchStats.rawHits)} نتیجهٔ خام · {formatFa(researchStats.hitsAfterDedupe)} پس از حذف {formatFa(researchStats.duplicatesDropped)} تکراری
                      {researchStats.byFreshness.STALE > 0
                        ? ` · ${formatFa(researchStats.byFreshness.STALE)} نتیجهٔ کهنه (بیش از ۲۴ ماه)`
                        : ""}
                      {researchStats.byFreshness.UNKNOWN > 0
                        ? ` · ${formatFa(researchStats.byFreshness.UNKNOWN)} بی‌تاریخ`
                        : ""}
                    </p>
                  ) : null}
                  <ul className="space-y-2">
                    {RESEARCH_INTENTS.map((intent) => {
                      const group = researchHits.filter((h) => h.intent === intent);
                      if (group.length === 0) return null;
                      return (
                        <li key={intent} className="rounded-md border p-2.5">
                          <p className="text-[11px] font-semibold">
                            {RESEARCH_INTENT_LABELS[intent]}{" "}
                            <span className="font-normal text-muted-foreground">({formatFa(group.length)} نتیجهٔ واقعی)</span>
                          </p>
                          <ul className="mt-1.5 space-y-1.5">
                            {group.map((hit, i) => researchHitRow(hit, i))}
                          </ul>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="text-[10.5px] leading-5 text-muted-foreground">
                    نتایج از جست‌وجوی واقعی وب می‌آیند و مشورتی‌اند؛ خودِ ران برای مرور بعدی در تاریخچه ذخیره می‌شود ولی هیچ نتیجه‌ای خودکار ثبت نمی‌شود — درستیِ هر مورد را خودتان بسنجید و در صورت لزوم با «ثبت فرصت» وارد کنید.
                  </p>
                </div>
              ) : null}
              {researchStatus === "error" && researchMessage ? (
                <p className="mt-2 text-xs leading-6 text-destructive">{researchMessage}</p>
              ) : null}

              {/* Wave #58 — research-run history: every successful run is
                  persisted (exact queries + honest stats + real hits with
                  their freshness labels) and re-readable like the AI-radar
                  history. Corrupt rows degrade honestly; unconfigured/error
                  states were never rows. Results remain advisory either way. */}
              <div className="border-t pt-2">
                <button
                  type="button"
                  onClick={() => setResearchHistoryOpen((v) => !v)}
                  className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                  aria-expanded={researchHistoryOpen}
                >
                  <History className="size-3.5" aria-hidden="true" />
                  {researchHistoryOpen ? "بستن تاریخچهٔ پژوهش" : "تاریخچهٔ پژوهش"}
                  <ChevronDown className={cn("size-3.5 transition-transform", researchHistoryOpen && "rotate-180")} aria-hidden="true" />
                </button>
                {researchHistoryOpen ? (
                  researchHistory.length === 0 ? (
                    <p className="mt-2 text-xs leading-6 text-muted-foreground">
                      تاریخچه در حال بارگذاری است یا هنوز پژوهشی ثبت نشده؛ با هر پژوهشِ موفق یک رکورد اینجا ذخیره می‌شود.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {researchHistory.map((h) => (
                        <li key={h.id} className="rounded-md border p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-medium">ایده: {h.ideaTitle}</p>
                            <span className="text-[11px] text-muted-foreground">
                              {formatDateTimeFa(h.createdAt, "Asia/Tehran")}
                            </span>
                          </div>
                          {h.stats ? (
                            <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                              {formatFa(h.stats.queriesRun)} پرسش · {formatFa(h.stats.queriesFailed)} ناموفق · {formatFa(h.stats.rawHits)} نتیجهٔ خام · {formatFa(h.stats.hitsAfterDedupe)} پس از حذف {formatFa(h.stats.duplicatesDropped)} تکراری
                              {h.stats.byFreshness && h.stats.byFreshness.UNKNOWN > 0
                                ? ` · ${formatFa(h.stats.byFreshness.UNKNOWN)} بی‌تاریخ`
                                : ""}
                            </p>
                          ) : (
                            <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                              آمار این ران خوانده نشد (ردیف خراب) — عمداً بازسازی نمی‌شود.
                            </p>
                          )}
                          {h.queries.length > 0 || h.hits.length > 0 ? (
                            <details className="mt-1.5 group">
                              <summary className="flex cursor-pointer select-none items-center gap-1 text-[11px] font-medium text-primary transition-colors hover:underline">
                                <ChevronDown className="size-3 transition-transform group-open:rotate-180" aria-hidden="true" />
                                نمایش {formatFa(h.queries.length)} پرسش و {formatFa(h.hits.length)} نتیجهٔ ذخیره‌شده
                              </summary>
                              {h.queries.length > 0 ? (
                                <ul className="mt-2 space-y-1">
                                  {h.queries.map((q, i) => (
                                    <li key={`${q.intent}-${i}`} className="text-[11px] leading-5 text-muted-foreground">
                                      <span className="font-medium text-foreground">
                                        {RESEARCH_INTENT_LABELS[q.intent as keyof typeof RESEARCH_INTENT_LABELS] ?? q.intent}:
                                      </span>{" "}
                                      <span dir="ltr">{q.query}</span>
                                    </li>
                                  ))}
                                </ul>
                              ) : null}
                              {h.hits.length > 0 ? (
                                <ul className="mt-2 space-y-1.5">
                                  {h.hits.map((hit, i) => researchHitRow(hit, i))}
                                </ul>
                              ) : (
                                <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
                                  نتایج این ران خوانده نشد (ردیف خراب) — هرگز بازسازی نمی‌شوند.
                                </p>
                              )}
                              <p className="mt-1.5 text-[10.5px] leading-5 text-muted-foreground">
                                نتایج ذخیره‌شده عکسِ همان ران‌اند و مشورتی‌اند؛ ثبت واقعی فقط با «ثبت فرصت» انجام می‌شود.
                              </p>
                            </details>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Decision #40 — analysis history (persisted on every successful run). */}
          <div className="border-t pt-2">
            <button
              type="button"
              onClick={() => setHistoryOpen((v) => !v)}
              className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              aria-expanded={historyOpen}
            >
              <History className="size-3.5" aria-hidden="true" />
              {historyOpen ? "بستن تاریخچهٔ تحلیل" : "تاریخچهٔ تحلیل"}
              <ChevronDown className={cn("size-3.5 transition-transform", historyOpen && "rotate-180")} aria-hidden="true" />
            </button>
            {historyOpen ? (
              radarHistory.length === 0 ? (
                <p className="mt-2 text-xs leading-6 text-muted-foreground">
                  تاریخچه در حال بارگذاری است یا هنوز تحلیلی ثبت نشده؛ با هر تحلیلِ موفق یک رکورد اینجا ذخیره می‌شود.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {radarHistory.map((h) => (
                    <li key={h.id} className="rounded-md border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-medium">ایده: {h.ideaTitle}</p>
                        <span className="text-[11px] text-muted-foreground">
                          {formatDateTimeFa(h.createdAt, "Asia/Tehran")} · {formatFa(h.proposals.length)} تحلیل
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-6 text-muted-foreground">{h.summary}</p>
                      {/* Wave #52 — the persisted market structure, summarized
                          honestly; pre-#52 rows (null) show nothing instead of
                          a fabricated structure. */}
                      {h.market ? (
                        <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                          ساختار بازار ذخیره‌شده: {formatFa(h.market.segments?.length ?? 0)} بخش‌بندی · {formatFa(h.market.pricingOptions?.length ?? 0)} قیمت‌گذاری · {formatFa(h.market.competitorTypes?.length ?? 0)} الگوی رقیب · {formatFa(h.market.channels?.length ?? 0)} کانال
                        </p>
                      ) : null}
                      {/* Decision #46 — the history is readable again: each
                          persisted analysis re-renders its hypotheses (title,
                          geography + horizon badges, revenue model) from the
                          already-stored proposals JSON — no new data, no new
                          API. Pre-#44 records without a geography field
                          degrade honestly to the internal label. */}
                      {h.proposals.length > 0 ? (
                        <details className="mt-1.5 group">
                          <summary className="flex cursor-pointer select-none items-center gap-1 text-[11px] font-medium text-primary transition-colors hover:underline">
                            <ChevronDown className="size-3 transition-transform group-open:rotate-180" aria-hidden="true" />
                            نمایش {formatFa(h.proposals.length)} فرضیهٔ این تحلیل
                          </summary>
                          <ul className="mt-2 space-y-1.5">
                            {h.proposals.map((p, i) => (
                              <li key={`${p.title}-${i}`} className="rounded-md border bg-muted/30 px-2.5 py-2">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <p className="text-[11px] font-semibold">{formatFa(i + 1)}. {p.title}</p>
                                  <span className="flex shrink-0 gap-1">
                                    <Badge
                                      variant={p.geography === "IRAN" ? "outline" : "default"}
                                      className="gap-1"
                                      title={p.geography === "IRAN" ? "این مسیر درآمدی داخل ایران است" : "این مسیر درآمدی خارج از ایران یا ترکیبی است"}
                                    >
                                      <Globe className="size-3" aria-hidden="true" />
                                      {RADAR_GEOGRAPHY_LABELS[p.geography] ?? "داخل ایران"}
                                    </Badge>
                                    <Badge variant="outline">{RADAR_HORIZON_LABELS[p.horizon] ?? p.horizon}</Badge>
                                  </span>
                                </div>
                                <p className="mt-0.5 text-[11px] leading-5 text-muted-foreground">مدل درآمدی: {p.revenueModel}</p>
                              </li>
                            ))}
                          </ul>
                          <p className="mt-1.5 text-[10.5px] leading-5 text-muted-foreground">
                            فرضیه‌های ذخیره‌شده مشورتی‌اند و مدرک بازار نیستند؛ برای ثبت، «پیش‌ثبت» در تحلیل تازه یا فرم عادی را ببینید.
                          </p>
                        </details>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )
            ) : null}
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-48" aria-label="فیلتر وضعیت">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه</SelectItem>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {searchConfigured ? (
          <form onSubmit={runSearch} className="flex w-full gap-2 sm:flex-1">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جست‌وجوی واقعی وب برای فرصت‌ها…"
              maxLength={200}
              className="h-11"
              dir="auto"
              aria-label="عبارت جست‌وجو"
            />
            <Button type="submit" variant="outline" disabled={searchStatus === "loading"} className="h-11 shrink-0">
              <Search className="size-4" aria-hidden="true" />
              {searchStatus === "loading" ? "در حال جست‌وجو…" : "جست‌وجو"}
            </Button>
          </form>
        ) : null /* Decision #45 — the unconfigured copy is removed from the UI
                    entirely; without secrets the search control simply does not
                    render (honest silence, no developer-facing noise). */}
      </div>

      {searchStatus === "ok" && searchResults.length > 0 ? (
        <Card className="py-0">
          <CardContent className="space-y-3 p-4">
            <p className="text-xs leading-6 text-muted-foreground">
              نتایج واقعی سرویس جست‌وجو هستند؛ هیچ نتیجه‌ای خودکار ذخیره نمی‌شود — با «پیش‌ثبت» وارد فرم شوید و خودتان تأیید کنید. اعتبار هر منبع را خودتان بسنجید.
            </p>
            <ul className="space-y-2">
              {searchResults.map((r, i) => (
                <li
                  key={`${r.url}-${i}`}
                  className="flex items-start justify-between gap-3 rounded-md border p-3"
                >
                  <div className="min-w-0 space-y-1">
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate text-sm font-medium hover:underline"
                      dir="auto"
                    >
                      {r.title}
                    </a>
                    {r.snippet ? (
                      <p className="line-clamp-2 text-xs text-muted-foreground" dir="auto">
                        {r.snippet}
                      </p>
                    ) : null}
                    <p className="text-[11px] text-muted-foreground" dir="ltr">
                      {safeHost(r.url)}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    onClick={() => prefillFromResult(r)}
                  >
                    پیش‌ثبت
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      {searchStatus === "error" && searchMessage ? (
        <p className="text-xs leading-6 text-destructive">{searchMessage}</p>
      ) : null}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Radar}
          title="هنوز فرصتی ثبت نشده است"
          hint="فرصت‌هایی که در وب، اخبار یا گفت‌وگوها می‌بینید را با منبع و سطح اعتماد ثبت کنید تا در هوشمندی ایده‌ها استفاده شوند."
          action={
            <Button onClick={openCreate} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              ثبت اولین فرصت
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {items.map((o) => {
            const pros = parseList(o.pros);
            const cons = parseList(o.cons);
            const linked = ideaTitle(o.relatedIdeaId);
            // P1 0.30.0 — narrow the per-opportunity verification state once
            const verification = verifications[o.id];
            // P1 0.31.0 — narrow the per-opportunity roadmap state once
            const roadmap = roadmaps[o.id];
            return (
              <li key={o.id}>
                <Card
                  className="cursor-pointer py-0 transition-shadow hover:shadow-md"
                  onClick={() => openEdit(o)}
                >
                  <CardContent className="space-y-2.5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <h2 className="truncate font-semibold">{o.title}</h2>
                        <Badge variant="outline">{SOURCE_TYPE_LABELS[o.sourceType] ?? o.sourceType}</Badge>
                        <Badge variant={CREDIBILITY_TONE[o.credibility] ?? "outline"}>
                          {CREDIBILITY_LABELS[o.credibility] ?? o.credibility}
                        </Badge>
                        <Badge variant="secondary">{STATUS_LABELS[o.status] ?? o.status}</Badge>
                      </div>
                      <div className="flex shrink-0 gap-1" onClick={(e) => e.stopPropagation()}>
                        {o.sourceUrl ? (
                          <a
                            href={o.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex size-9 items-center justify-center rounded-md hover:bg-accent/10"
                            aria-label="مشاهده منبع"
                          >
                            <ExternalLink className="size-4" aria-hidden="true" />
                          </a>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          onClick={() => setDeleteTarget(o)}
                          aria-label={`حذف ${o.title}`}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                    {o.description ? (
                      <p className="line-clamp-2 text-sm text-muted-foreground">{o.description}</p>
                    ) : null}
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
                      {pros.length ? <span className="text-primary">امتیازها: {pros.join("، ")}</span> : null}
                      {cons.length ? <span className="text-destructive">محدودیت‌ها: {cons.join("، ")}</span> : null}
                    </div>
                    {o.suggestedAction ? (
                      <p className="text-xs text-muted-foreground">اقدام پیشنهادی: {o.suggestedAction}</p>
                    ) : null}
                    <p className="text-[11px] text-muted-foreground">
                      {formatDateTimeFa(o.updatedAt, "Asia/Tehran")}
                      {linked ? ` — مرتبط با ایده: ${linked}` : ""}
                    </p>
                    {/* P1 wave 0.30.0 — on-demand verification level; honest
                        zero-state: nothing recorded yet means L1, shown as-is. */}
                    <div className="flex flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-fit"
                        onClick={() => void loadVerification(o.id)}
                        disabled={verification === "loading"}
                      >
                        <ShieldCheck className="size-4" aria-hidden="true" />
                        سطح اثبات درآمد (L1–L6)
                      </Button>
                      {verification && verification !== "loading" ? (
                        verification === "error" ? (
                          <p className="text-xs text-destructive">
                            محاسبهٔ سطح اثبات ناموفق بود — دوباره تلاش کنید.
                          </p>
                        ) : (
                          <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs leading-6">
                            <p className="font-medium">{verification.verification.label}</p>
                            {verification.verification.missing.length ? (
                              <ul className="mt-1 list-disc space-y-0.5 ps-5 text-muted-foreground">
                                {verification.verification.missing.map((m) => (
                                  <li key={m}>{m}</li>
                                ))}
                              </ul>
                            ) : null}
                            {verification.verification.predictionNote ? (
                              <p className="mt-1 text-amber-600 dark:text-amber-400">
                                {verification.verification.predictionNote}
                              </p>
                            ) : null}
                          </div>
                        )
                      ) : null}
                    </div>
                    {/* P1 wave 0.31.0 — the First Customer Roadmap (§7.5):
                        ten derived steps from the §7.4 plan + real ledger rows;
                        predictions never complete a step, the next action is
                        always exactly one move. */}
                    <div className="flex flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-fit"
                        onClick={() => void loadRoadmap(o.id)}
                        disabled={roadmap === "loading"}
                      >
                        <Flag className="size-4" aria-hidden="true" />
                        نقشه راه اولین مشتری
                      </Button>
                      {roadmap && roadmap !== "loading" ? (
                        roadmap === "error" ? (
                          <p className="text-xs text-destructive">
                            دریافت نقشه راه ناموفق بود — دوباره تلاش کنید.
                          </p>
                        ) : (
                          <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs leading-6">
                            <p className="font-medium">{roadmap.roadmap.summary}</p>
                            {roadmap.roadmap.nextAction ? (
                              <p className="mt-1 font-medium">گام بعدی: {roadmap.roadmap.nextAction}</p>
                            ) : (
                              <p className="mt-1 text-emerald-600 dark:text-emerald-400">همهٔ گام‌ها با رکورد واقعی تکمیل شده‌اند.</p>
                            )}
                            {roadmap.planGaps.length ? (
                              <details className="mt-1">
                                <summary className="cursor-pointer text-muted-foreground">
                                  خلأهای برنامه جذب ({roadmap.planGaps.length}) — در ویرایش فرصت تکمیل کنید
                                </summary>
                                <ul className="mt-1 list-disc space-y-0.5 ps-5 text-muted-foreground">
                                  {roadmap.planGaps.map((g) => (
                                    <li key={g}>{g}</li>
                                  ))}
                                </ul>
                              </details>
                            ) : (
                              <p className="mt-1 text-muted-foreground">برنامه جذب کامل است — همهٔ فیلدهای اصلی نوشته شده‌اند.</p>
                            )}
                            <details className="mt-1">
                              <summary className="cursor-pointer text-muted-foreground">ده گام نقشه راه</summary>
                              <ul className="mt-1 space-y-1">
                                {roadmap.roadmap.steps.map((s) => (
                                  <li key={s.key} className="flex flex-wrap items-baseline gap-x-2">
                                    <span className={ROADMAP_STATUS_TONE[s.status] ?? ""}>
                                      {ROADMAP_STATUS_LABELS[s.status] ?? s.status}
                                    </span>
                                    <span className="font-medium">{s.title}</span>
                                    {s.missing ? <span className="text-muted-foreground">— {s.missing}</span> : null}
                                  </li>
                                ))}
                              </ul>
                            </details>
                            {/* P1-W4 wave 0.33.0 — the offer-pilot step's own door:
                                a template dialog pre-filled from the §7.4 plan,
                                submitting through POST /api/experiments with the
                                attribution locked. Shown only while the step is
                                not DONE — the step that earned this dialog is
                                the one still missing a pilot record. */}
                            {roadmap.roadmap.steps.find((s) => s.key === "offer-pilot")?.status !== "DONE" ? (
                              <Button
                                variant="outline"
                                size="sm"
                                className="mt-2 w-fit"
                                onClick={() => openPilotDialog(o, roadmap)}
                              >
                                <FlaskConical className="size-4" aria-hidden="true" />
                                قالب آزمایش پایلوت
                              </Button>
                            ) : null}
                            {/* P1-W3 wave 0.32.0 — the roadmap's surfaces are one
                                click away: the customers desk (with the structured
                                feedback loop), the revenue-signal evidence, and the
                                attributed pilot experiments. Text alone never was
                                the desk — these are the real records the ladder reads. */}
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              <Link
                                href="/finance?tab=customers"
                                className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-[11px] font-medium transition-colors hover:bg-muted"
                              >
                                دفتر مشتریان
                                <ExternalLink className="size-3" aria-hidden="true" />
                              </Link>
                              <Link
                                href="/risks?tab=evidence"
                                className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-[11px] font-medium transition-colors hover:bg-muted"
                              >
                                ثبت شواهد درآمدی
                                <ExternalLink className="size-3" aria-hidden="true" />
                              </Link>
                              <Link
                                href="/ideas?tab=experiments"
                                className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-[11px] font-medium transition-colors hover:bg-muted"
                              >
                                آزمایش‌های اعتبارسنجی
                                <ExternalLink className="size-3" aria-hidden="true" />
                              </Link>
                            </div>
                          </div>
                        )
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {pagerInfo ? <Pager info={pagerInfo} onPage={setPage} disabled={loading} /> : null}

      {/* Create / edit dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              {editingId ? "ویرایش فرصت" : "ثبت فرصت جدید"}
              <VoiceGuide clip="opportunities-form" compact />
            </DialogTitle>
            <DialogDescription>
              اگر منبع اینترنتی دارید آدرس را بنویسید؛ بدون منبع هم می‌توانید ثبت کنید (سطح اعتماد «نامشخص»).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="space-y-4">
            {/* Wave #67 — the shared «دریافت هوشمند» (decision #40) reaches the
                opportunity form: a REAL-context draft (the user's own project
                + idea), fully editable, never auto-saved. An empty AI field
                never wipes what the user already typed. */}
            <SmartFillButton
              kind="opportunity"
              formHint={form.title}
              onApply={(fields) =>
                setForm((p) => {
                  const asList = (v: unknown): string[] =>
                    Array.isArray(v)
                      ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "")
                      : [];
                  const pros = asList(fields.pros);
                  const cons = asList(fields.cons);
                  const str = (v: unknown): string => (typeof v === "string" && v.trim() ? v : "");
                  return {
                    ...p,
                    title: str(fields.title) || p.title,
                    description: str(fields.description) || p.description,
                    prosInput: pros.length > 0 ? pros.join("، ") : p.prosInput,
                    consInput: cons.length > 0 ? cons.join("، ") : p.consInput,
                    suggestedAction: str(fields.suggestedAction) || p.suggestedAction,
                    notes: str(fields.notes) || p.notes,
                    // The AI draft keeps its honest provenance: when saving a
                    // fresh draft the source type is AI + credibility UNKNOWN
                    // until the user verifies it themselves.
                    sourceType: p.sourceType === "MANUAL" ? "AI" : p.sourceType,
                  };
                })
              }
            />
            <div className="space-y-2">
              <Label htmlFor="opp-title">عنوان</Label>
              <Input
                id="opp-title"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                maxLength={200}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="opp-description">توضیح</Label>
              <Textarea
                id="opp-description"
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                rows={3}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="opp-url">آدرس منبع (اختیاری)</Label>
                <Input
                  id="opp-url"
                  value={form.sourceUrl}
                  onChange={(e) => setForm((p) => ({ ...p, sourceUrl: e.target.value }))}
                  placeholder="https://"
                  dir="ltr"
                  maxLength={2048}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="opp-type">نوع منبع</Label>
                <Select
                  value={form.sourceType}
                  onValueChange={(v) => setForm((p) => ({ ...p, sourceType: v }))}
                >
                  <SelectTrigger id="opp-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(SOURCE_TYPE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="opp-cred">قابلیت اعتماد</Label>
                <Select
                  value={form.credibility}
                  onValueChange={(v) => setForm((p) => ({ ...p, credibility: v }))}
                >
                  <SelectTrigger id="opp-cred">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CREDIBILITY_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {editingId ? (
                <div className="space-y-2">
                  <Label htmlFor="opp-status">وضعیت</Label>
                  <Select value={form.status} onValueChange={(v) => setForm((p) => ({ ...p, status: v }))}>
                    <SelectTrigger id="opp-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(STATUS_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              <div className="space-y-2">
                <Label htmlFor="opp-idea">مرتبط با ایده (اختیاری)</Label>
                <Select
                  value={form.relatedIdeaId}
                  onValueChange={(v) => setForm((p) => ({ ...p, relatedIdeaId: v }))}
                >
                  <SelectTrigger id="opp-idea">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">بدون اتصال</SelectItem>
                    {ideas.map((i) => (
                      <SelectItem key={i.id} value={i.id}>
                        {i.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="opp-pros">امتیازها (با ، جدا کنید)</Label>
                <Textarea
                  id="opp-pros"
                  value={form.prosInput}
                  onChange={(e) => setForm((p) => ({ ...p, prosInput: e.target.value }))}
                  rows={2}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="opp-cons">محدودیت‌ها (با ، جدا کنید)</Label>
                <Textarea
                  id="opp-cons"
                  value={form.consInput}
                  onChange={(e) => setForm((p) => ({ ...p, consInput: e.target.value }))}
                  rows={2}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="opp-action">اقدام پیشنهادی</Label>
              <Input
                id="opp-action"
                value={form.suggestedAction}
                onChange={(e) => setForm((p) => ({ ...p, suggestedAction: e.target.value }))}
                maxLength={1000}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="opp-notes">یادداشت</Label>
              <Textarea
                id="opp-notes"
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                rows={2}
              />
            </div>
            {/* P1 wave 0.31.0 — the §7.4 acquisition plan editor. Edit-mode
                only: a brand-new opportunity has not earned a plan yet; after
                saving, every field feeds the deterministic roadmap gaps. */}
            {editingId ? (
              <details className="rounded-md border px-3 py-2">
                <summary className="cursor-pointer text-sm font-medium">
                  برنامه جذب مشتری — دقیقاً به کدام مشتری و با چه پیشنهادی نزدیک می‌شوید؟
                </summary>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  همهٔ فیلدها اختیاری‌اند؛ هر فیلد خالی در نقشه راه به‌عنوان خلأ صریح نشان داده می‌شود — هیچ فیلدی از سمت هوش مصنوعی پر نمی‌شود.
                </p>
                <div className="mt-2 space-y-3">
                  {ACQUISITION_PLAN_FIELDS.map((f) => (
                    <div key={f.key} className="space-y-1">
                      <Label htmlFor={`opp-plan-${f.key}`}>{f.label}</Label>
                      <Textarea
                        id={`opp-plan-${f.key}`}
                        value={form.plan[f.key] ?? ""}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, plan: { ...p.plan, [f.key]: e.target.value } }))
                        }
                        placeholder={f.hint}
                        maxLength={f.max}
                        rows={2}
                        dir="auto"
                      />
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
            <DialogFooter>
              <Button type="submit" disabled={saving} className="h-11">
                ذخیره
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="حذف فرصت"
        description={`«${deleteTarget?.title ?? ""}» حذف شود؟ این عمل بازگشت‌پذیر نیست.`}
        confirmLabel="حذف"
        onConfirm={confirmDelete}
      />

      {/* P1-W4 wave 0.33.0 — the pilot-template dialog. The draft is advice
          (every filled line quotes the user's own §7.4 plan), the user edits
          before anything is recorded, and the attribution to this opportunity
          is shown, not editable — it cannot be smuggled. The honest invariant
          lives in the dialog itself: PLANNED never completes the roadmap step. */}
      <Dialog open={pilotDialogOpen} onOpenChange={setPilotDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FlaskConical className="size-4" aria-hidden="true" />
              تعریف آزمایش پایلوت
            </DialogTitle>
            <DialogDescription>
              پیش‌نویس از برنامهٔ جذب همین فرصت ساخته شده است — هر خط را ویرایش کن و بعد ثبت کن. هیچ چیزی از سمت هوش مصنوعی یا حدس پر نمی‌شود.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitPilot();
            }}
            className="space-y-3"
          >
            {pilotOpportunity ? (
              <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs">
                <span className="text-muted-foreground">منتسب به فرصت: </span>
                <span className="font-medium">{pilotOpportunity.title}</span>
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="pilot-title">عنوان آزمایش</Label>
              <Input
                id="pilot-title"
                value={pilotForm.title}
                onChange={(e) => setPilotForm((p) => ({ ...p, title: e.target.value }))}
                maxLength={200}
                dir="auto"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pilot-hypothesis">فرضیه</Label>
              <Textarea
                id="pilot-hypothesis"
                value={pilotForm.hypothesis}
                onChange={(e) => setPilotForm((p) => ({ ...p, hypothesis: e.target.value }))}
                rows={3}
                maxLength={2000}
                placeholder="اگر … ارائه کنیم، حداقل یک پایلوت واقعی می‌پذیرند."
                dir="auto"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pilot-method">روش اجرا</Label>
              <Textarea
                id="pilot-method"
                value={pilotForm.method}
                onChange={(e) => setPilotForm((p) => ({ ...p, method: e.target.value }))}
                rows={3}
                maxLength={2000}
                dir="auto"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pilot-metric">معیار موفقیت</Label>
              <Input
                id="pilot-metric"
                value={pilotForm.metricTarget}
                onChange={(e) => setPilotForm((p) => ({ ...p, metricTarget: e.target.value }))}
                maxLength={500}
                placeholder={PILOT_METRIC_HINT}
                dir="auto"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pilot-cost">یادداشت هزینه</Label>
              <Input
                id="pilot-cost"
                value={pilotForm.costNotes}
                onChange={(e) => setPilotForm((p) => ({ ...p, costNotes: e.target.value }))}
                maxLength={1000}
                dir="auto"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pilot-status">وضعیت ثبت</Label>
              <Select
                value={pilotForm.status}
                onValueChange={(v) => setPilotForm((p) => ({ ...p, status: v }))}
              >
                <SelectTrigger id="pilot-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PLANNED">برنامه‌ریزی‌شده — هنوز شروع نشده</SelectItem>
                  <SelectItem value="RUNNING">در حال اجرا — واقعاً شروع کرده‌ای</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                ثبت «برنامه‌ریزی‌شده» گام پایلوت را در نقشه راه کامل نمی‌کند — فقط آزمایشِ در حال اجرا یا تمام‌شده، یا تعهد مالی واقعی (COMMITTED/INVOICED) در دفتر، آن گام را کامل می‌کند.
              </p>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={pilotSaving} className="h-11">
                ثبت آزمایش پایلوت
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
