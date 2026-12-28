/**
 * The Completion Guardian (P2 wave 0.34.0 — master-upgrade phase P2).
 *
 * The product is an execution / completion / revenue OS. The revenue half
 * got its backbone in P1 (0.30.0–0.33.0); this module is the COMPLETION
 * half: one derived register of what is genuinely unfinished RIGHT NOW,
 * read from the real rows the user already created — never a new engine,
 * never stored state, never AI, never an automatic action.
 *
 * What belongs in the register (each mapped to a REAL chain that exists):
 *  - MONEY      — income stuck before settlement: an INVOICED or COMMITTED
 *                 row older than the in-flight grace window, or an
 *                 ACTUAL/PENDING receivable (same philosophy as calc.ts:
 *                 the deal advances by EDITING the same row's kind, so a
 *                 promised payment still sitting in COMMITTED/INVOICED is
 *                 by definition an open loop);
 *  - EXECUTION  — experiments planned-but-never-started or running without
 *                 a recorded result; project milestones past their due date;
 *                 tasks past their due date; adaptive escalations where the
 *                 bounded-persistence engine has STOPPED and waits for the
 *                 human's review decision (reused from adaptiveSummary —
 *                 the exact same derivation, not a parallel one);
 *  - MARKET     — leads nobody contacted (or contacted and then frozen),
 *                 active customers with zero received payments, and ACTED
 *                 opportunities whose verification ladder is stalled at
 *                 L1/L2 (reused from the real verification engine).
 *
 * Honesty invariants (each pinned by tests):
 *  - derived at request time from real rows; nothing persists, nothing
 *    drifts, nothing is deleted or completed by the guardian itself;
 *  - thresholds are fixed, named constants — the SAME input always yields
 *    the SAME register (deterministic sort: severity, then age, then id);
 *  - absent data is named as absent («بدون طرف حساب ثبت‌شده») — never
 *    replaced by a plausible counterparty;
 *  - an empty register is a real result: everything that exists is closed.
 */

export type GuardianSeverity = "HIGH" | "MEDIUM" | "LOW";

export type GuardianKind =
  | "RECEIVABLE_STALE"
  | "EXPERIMENT_PLANNED_STALE"
  | "EXPERIMENT_RUNNING_STALE"
  | "LEAD_NEVER_CONTACTED"
  | "LEAD_FROZEN"
  | "CUSTOMER_ACTIVE_UNPAID"
  | "LADDER_STALLED"
  | "MILESTONE_OVERDUE"
  | "TASK_OVERDUE"
  | "ESCALATED_DECISION";

export type GuardianChain = "MONEY" | "EXECUTION" | "MARKET";

/** In-flight grace window: a promise/invoice younger than this is just work
 * in motion, not rot. One constant for every receivable kind — simple to
 * state, simple to test, no per-kind tuning to defend. */
export const RECEIVABLE_STALE_DAYS = 7;
/** An experiment planned but never started for two weeks is a stalled loop. */
export const EXPERIMENT_PLANNED_STALE_DAYS = 14;
/** An experiment running three weeks without a recorded result builds no evidence. */
export const EXPERIMENT_RUNNING_STALE_DAYS = 21;
/** A lead untouched (or contacted but still frozen) for two weeks. */
export const LEAD_STALE_DAYS = 14;

export const DAY_MS = 86_400_000;

const SEVERITY_RANK: Record<GuardianSeverity, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

/** Fixed severity per kind — the ordering the whole register defends:
 * a stopped engine and a past-due invoice first, calendar rot next,
 * growth attention last. Not a magic score — a published order. */
const KIND_SEVERITY: Record<GuardianKind, GuardianSeverity> = {
  ESCALATED_DECISION: "HIGH",
  RECEIVABLE_STALE: "HIGH",
  MILESTONE_OVERDUE: "HIGH",
  TASK_OVERDUE: "MEDIUM",
  CUSTOMER_ACTIVE_UNPAID: "MEDIUM",
  EXPERIMENT_RUNNING_STALE: "MEDIUM",
  LEAD_NEVER_CONTACTED: "LOW",
  LEAD_FROZEN: "LOW",
  EXPERIMENT_PLANNED_STALE: "LOW",
  LADDER_STALLED: "LOW",
};

const KIND_TITLE: Record<GuardianKind, string> = {
  RECEIVABLE_STALE: "پولِ بازِ بی‌پاسخ",
  EXPERIMENT_PLANNED_STALE: "آزمایشِ برنامه‌ریزی‌شدهٔ خواب‌گرفته",
  EXPERIMENT_RUNNING_STALE: "آزمایشِ بی‌نتیجه در جریان",
  LEAD_NEVER_CONTACTED: "سرنخِ بی‌تماس",
  LEAD_FROZEN: "سرنخِ منجمد پس از تماس",
  CUSTOMER_ACTIVE_UNPAID: "مشتریِ فعالِ بی‌پرداخت",
  LADDER_STALLED: "پلهٔ اثباتِ ساکن",
  MILESTONE_OVERDUE: "نقطهٔ عطفِ گذشته‌ازموعد",
  TASK_OVERDUE: "وظیفهٔ گذشته‌ازموعد",
  ESCALATED_DECISION: "منتظر تصمیم شما",
};

export const GUARDIAN_KIND_LABELS: Record<GuardianKind, string> = KIND_TITLE;

export interface GuardianReceivable {
  id: string;
  /** absent/null = ACTUAL (the legacy contract in calc.ts). */
  kind?: "ACTUAL" | "ESTIMATED" | "POTENTIAL" | "COMMITTED" | "INVOICED" | null;
  status: "PENDING" | "COMPLETED";
  /** minor currency units (integer). */
  amount: number;
  currency: string;
  occurredAt: string | Date;
  description?: string | null;
  customerName?: string | null;
  opportunityTitle?: string | null;
}

export interface GuardianExperiment {
  id: string;
  title: string;
  status: "PLANNED" | "RUNNING";
  createdAt: string | Date;
  startedAt?: string | Date | null;
  /** true when a non-empty result is already recorded — never stale then. */
  hasResult: boolean;
}

export interface GuardianCustomer {
  id: string;
  displayName: string;
  status: "LEAD" | "ACTIVE" | "CHURNED";
  createdAt: string | Date;
  firstContactAt?: string | Date | null;
  /** count of COMPLETED ACTUAL income transactions attributed to this customer. */
  receivedCount: number;
}

export interface GuardianLadderOpportunity {
  id: string;
  title: string;
  level: number;
  levelLabel: string;
  /** the verification engine's per-rung audit — first entry feeds the item. */
  missing: string[];
}

export interface GuardianMilestone {
  id: string;
  title: string;
  projectId: string;
  projectName: string;
  dueDate: string | Date;
}

export interface GuardianTask {
  id: string;
  title: string;
  dueDate: string | Date;
}

export interface GuardianEscalatedTask {
  taskId: string;
  taskTitle: string;
  failedStrategyClusters: number;
}

export interface CompletionItem {
  /** stable id: `${kind}:${rowId}` */
  id: string;
  kind: GuardianKind;
  chain: GuardianChain;
  severity: GuardianSeverity;
  title: string;
  detail: string;
  /** whole days past the threshold / due date — absent when not day-based. */
  daysOver?: number;
  /** money items only — minor currency units of THIS row. */
  amountMinor?: number;
  currency?: string;
  /** a real route in this app — the item opens the place the loop lives. */
  href: string;
  /** the concrete completing act — text only; the guardian never acts. */
  nextAction: string;
}

export interface CompletionRegister {
  now: string;
  items: CompletionItem[];
  counts: {
    total: number;
    bySeverity: Record<GuardianSeverity, number>;
    byKind: Record<GuardianKind, number>;
  };
  /** sums of STALE receivables only (the register's own boundary — totals
   * stay in the finance summary), grouped by currency. */
  staleReceivablesMinorByCurrency: Record<string, number>;
}

export interface CompletionRegisterInput {
  now: string | Date;
  receivables?: GuardianReceivable[];
  experiments?: GuardianExperiment[];
  customers?: GuardianCustomer[];
  ladders?: GuardianLadderOpportunity[];
  milestones?: GuardianMilestone[];
  tasks?: GuardianTask[];
  escalatedTasks?: GuardianEscalatedTask[];
}

function asDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

function daysBetween(later: Date, earlier: Date): number {
  return Math.floor((later.getTime() - earlier.getTime()) / DAY_MS);
}

function isoDay(value: string | Date): string {
  return asDate(value).toISOString().slice(0, 10);
}

function truncatedQuote(text: string | null | undefined, fallback: string): string {
  const clean = (text ?? "").trim();
  if (!clean) return fallback;
  return clean.length > 40 ? `${clean.slice(0, 40)}…` : clean;
}

function receivableNextAction(kind: NonNullable<GuardianReceivable["kind"]>): string {
  if (kind === "INVOICED") {
    return "فاکتور را پیگیری کنید؛ پس از وصول واقعی، همین ردیف را به «واقعی» تغییر دهید — نه ردیف تکراری.";
  }
  if (kind === "COMMITTED") {
    return "قراردادِ امضاشده را فاکتور بزنید یا موعد را شفاف کنید؛ پس از وصول، همین ردیف را به «واقعی» تغییر دهید.";
  }
  return "وضعیت تسویه را وارسی کنید؛ پس از قطعی‌شدنِ پول، وضعیت ردیف را «تسویه‌شده» کنید.";
}

function buildReceivableItems(
  receivables: GuardianReceivable[],
  now: Date,
): { items: CompletionItem[]; sums: Record<string, number> } {
  const items: CompletionItem[] = [];
  const sums: Record<string, number> = {};
  for (const t of receivables) {
    const kind = t.kind ?? "ACTUAL";
    // Only these three shapes are open money. Predictions (ESTIMATED /
    // POTENTIAL) are never rot — they are explicitly unreal by design.
    const isOpen = kind === "COMMITTED" || kind === "INVOICED" || (kind === "ACTUAL" && t.status === "PENDING");
    if (!isOpen) continue;
    const occurred = asDate(t.occurredAt);
    const days = daysBetween(now, occurred);
    if (days < RECEIVABLE_STALE_DAYS) continue;
    const counterparty = t.customerName?.trim() || t.opportunityTitle?.trim() || "";
    const subject = truncatedQuote(counterparty || t.description, "بدون طرف حساب ثبت‌شده");
    items.push({
      id: `RECEIVABLE_STALE:${t.id}`,
      kind: "RECEIVABLE_STALE",
      chain: "MONEY",
      severity: KIND_SEVERITY.RECEIVABLE_STALE,
      title: KIND_TITLE.RECEIVABLE_STALE,
      detail: `«${subject}» — ${t.amount} واحد در انتظار وصول، ${days} روز بی‌پاسخ (${isoDay(t.occurredAt)}).`,
      daysOver: days - RECEIVABLE_STALE_DAYS + 1,
      amountMinor: t.amount,
      currency: t.currency,
      href: "/finance",
      nextAction: receivableNextAction(kind),
    });
    sums[t.currency] = (sums[t.currency] ?? 0) + t.amount;
  }
  return { items, sums };
}

function buildExperimentItems(experiments: GuardianExperiment[], now: Date): CompletionItem[] {
  const items: CompletionItem[] = [];
  for (const e of experiments) {
    if (e.status !== "PLANNED" && e.status !== "RUNNING") continue;
    if (e.hasResult) continue;
    if (e.status === "PLANNED") {
      const age = daysBetween(now, asDate(e.createdAt));
      if (age < EXPERIMENT_PLANNED_STALE_DAYS) continue;
      items.push({
        id: `EXPERIMENT_PLANNED_STALE:${e.id}`,
        kind: "EXPERIMENT_PLANNED_STALE",
        chain: "EXECUTION",
        severity: KIND_SEVERITY.EXPERIMENT_PLANNED_STALE,
        title: KIND_TITLE.EXPERIMENT_PLANNED_STALE,
        detail: `«${truncatedQuote(e.title, "آزمایش بی‌عنوان")}» — ${age} روز از ایجاد گذشته و هنوز شروع نشده.`,
        daysOver: age - EXPERIMENT_PLANNED_STALE_DAYS + 1,
        href: "/experiments",
        nextAction: "آزمایش را واقعاً شروع کنید یا صادقانه لغو کنید — برنامهٔ خواب‌گرفته ناتمام است، نه آرام.",
      });
    } else {
      const anchor = e.startedAt ?? e.createdAt;
      const age = daysBetween(now, asDate(anchor));
      if (age < EXPERIMENT_RUNNING_STALE_DAYS) continue;
      items.push({
        id: `EXPERIMENT_RUNNING_STALE:${e.id}`,
        kind: "EXPERIMENT_RUNNING_STALE",
        chain: "EXECUTION",
        severity: KIND_SEVERITY.EXPERIMENT_RUNNING_STALE,
        title: KIND_TITLE.EXPERIMENT_RUNNING_STALE,
        detail: `«${truncatedQuote(e.title, "آزمایش بی‌عنوان")}» — ${age} روز در جریان بدون نتیجهٔ ثبت‌شده.`,
        daysOver: age - EXPERIMENT_RUNNING_STALE_DAYS + 1,
        href: "/experiments",
        nextAction: "نتیجه را ثبت کنید و آزمایش را ببندید — آزمایشِ بی‌نتیجه شواهد نمی‌سازد.",
      });
    }
  }
  return items;
}

function buildCustomerItems(customers: GuardianCustomer[], now: Date): CompletionItem[] {
  const items: CompletionItem[] = [];
  for (const c of customers) {
    if (c.status === "LEAD") {
      if (!c.firstContactAt) {
        const age = daysBetween(now, asDate(c.createdAt));
        if (age < LEAD_STALE_DAYS) continue;
        items.push({
          id: `LEAD_NEVER_CONTACTED:${c.id}`,
          kind: "LEAD_NEVER_CONTACTED",
          chain: "MARKET",
          severity: KIND_SEVERITY.LEAD_NEVER_CONTACTED,
          title: KIND_TITLE.LEAD_NEVER_CONTACTED,
          detail: `«${truncatedQuote(c.displayName, "مشتری بی‌نام")}» — ${age} روز در دفتر است و هیچ تماسی ثبت نشده.`,
          daysOver: age - LEAD_STALE_DAYS + 1,
          href: "/finance?tab=customers",
          nextAction: "اولین تماس را بگیرید و تاریخش را ثبت کنید — یا وضعیت را صادقانه تغییر دهید.",
        });
      } else {
        const age = daysBetween(now, asDate(c.firstContactAt));
        if (age < LEAD_STALE_DAYS) continue;
        items.push({
          id: `LEAD_FROZEN:${c.id}`,
          kind: "LEAD_FROZEN",
          chain: "MARKET",
          severity: KIND_SEVERITY.LEAD_FROZEN,
          title: KIND_TITLE.LEAD_FROZEN,
          detail: `«${truncatedQuote(c.displayName, "مشتری بی‌نام")}» — ${age} روز از تماس اول گذشته و هنوز سرنخ است.`,
          daysOver: age - LEAD_STALE_DAYS + 1,
          href: "/finance?tab=customers",
          nextAction: "پیگیری دوم را ثبت کنید یا سرنخ را صادقانه ببندید — تماسِ تنها، مشتری نمی‌سازد.",
        });
      }
    } else if (c.status === "ACTIVE" && c.receivedCount === 0) {
      items.push({
        id: `CUSTOMER_ACTIVE_UNPAID:${c.id}`,
        kind: "CUSTOMER_ACTIVE_UNPAID",
        chain: "MARKET",
        severity: KIND_SEVERITY.CUSTOMER_ACTIVE_UNPAID,
        title: KIND_TITLE.CUSTOMER_ACTIVE_UNPAID,
        detail: `«${truncatedQuote(c.displayName, "مشتری بی‌نام")}» — فعال ثبت شده اما هیچ پرداخت واقعی‌ای به او منتسب نشده.`,
        href: "/finance?tab=customers",
        nextAction: "پیشنهاد را تا مرحلهٔ پرداخت ببرید؛ اولین پرداختِ واقعی همان پلهٔ L2 نردبان اثبات است.",
      });
    }
  }
  return items;
}

function buildLadderItems(ladders: GuardianLadderOpportunity[]): CompletionItem[] {
  const items: CompletionItem[] = [];
  for (const o of ladders) {
    // L1/L2 = the chain has evidence gaps and hasn't moved past its first
    // rungs; L3+ means the ladder is climbing — the guardian stays silent.
    if (o.level >= 3) continue;
    if (!o.missing.length) continue;
    items.push({
      id: `LADDER_STALLED:${o.id}`,
      kind: "LADDER_STALLED",
      chain: "MARKET",
      severity: KIND_SEVERITY.LADDER_STALLED,
      title: KIND_TITLE.LADDER_STALLED,
      detail: `فرصت «${truncatedQuote(o.title, "فرصت بی‌عنوان")}» در سطح ${o.levelLabel} ایستاده؛ گام بعدی: ${o.missing[0]}`,
      href: "/finance?tab=opportunities",
      nextAction: "شواهد بعدی را ثبت کنید تا نردبان واقعاً بالا بیاید — سطح هرگز از خودش نمی‌رود.",
    });
  }
  return items;
}

function buildMilestoneItems(milestones: GuardianMilestone[], now: Date): CompletionItem[] {
  const items: CompletionItem[] = [];
  for (const m of milestones) {
    const due = asDate(m.dueDate);
    if (!(due.getTime() < now.getTime())) continue;
    const days = daysBetween(now, due);
    items.push({
      id: `MILESTONE_OVERDUE:${m.id}`,
      kind: "MILESTONE_OVERDUE",
      chain: "EXECUTION",
      severity: KIND_SEVERITY.MILESTONE_OVERDUE,
      title: KIND_TITLE.MILESTONE_OVERDUE,
      detail: `«${truncatedQuote(m.title, "نقطهٔ عطف بی‌عنوان")}» در پروژهٔ ${truncatedQuote(m.projectName, "بی‌نام")} — ${days} روز از موعد گذشته.`,
      daysOver: days,
      href: `/projects/${m.projectId}`,
      nextAction: "نقطهٔ عطف را واقعاً ببندید یا موعدش را با یک دلیل نوشته‌شده جابه‌جا کنید.",
    });
  }
  return items;
}

function buildTaskItems(tasks: GuardianTask[], now: Date): CompletionItem[] {
  const items: CompletionItem[] = [];
  for (const t of tasks) {
    const due = asDate(t.dueDate);
    if (!(due.getTime() < now.getTime())) continue;
    const days = daysBetween(now, due);
    items.push({
      id: `TASK_OVERDUE:${t.id}`,
      kind: "TASK_OVERDUE",
      chain: "EXECUTION",
      severity: KIND_SEVERITY.TASK_OVERDUE,
      title: KIND_TITLE.TASK_OVERDUE,
      detail: `«${truncatedQuote(t.title, "وظیفهٔ بی‌عنوان")}» — ${days} روز از مهلت گذشته.`,
      daysOver: days,
      href: "/tasks",
      nextAction: "وظیفه را به یک نشست تمرکز بشکنید و تمام کنید — یا مهلت را واقعی کنید.",
    });
  }
  return items;
}

function buildEscalatedItems(escalated: GuardianEscalatedTask[]): CompletionItem[] {
  return escalated.map((e) => ({
    id: `ESCALATED_DECISION:${e.taskId}`,
    kind: "ESCALATED_DECISION" as const,
    chain: "EXECUTION" as const,
    severity: KIND_SEVERITY.ESCALATED_DECISION,
    title: KIND_TITLE.ESCALATED_DECISION,
    detail: `وظیفهٔ «${truncatedQuote(e.taskTitle, "وظیفهٔ بی‌عنوان")}» — ${e.failedStrategyClusters} خوشهٔ شکست؛ موتور توقف کرده و فقط یک تصمیمِ انسانی می‌تواند راه را باز کند.`,
    href: "/adaptive",
    nextAction: "در «اجرا و یادگیری» گزارش خوشه‌ها را ببینید و یکی از چهار تصمیم را با دلیل ثبت کنید.",
  }));
}

/**
 * The one pure builder. Deterministic: same input → same register, always —
 * sort order is (severity HIGH→MEDIUM→LOW, then daysOver descending with
 * day-less items last, then stable id) so the worst rot is always first
 * and the order never flickers between requests.
 */
export function buildCompletionRegister(input: CompletionRegisterInput): CompletionRegister {
  const now = asDate(input.now);
  const receivable = buildReceivableItems(input.receivables ?? [], now);
  const items: CompletionItem[] = [
    ...buildEscalatedItems(input.escalatedTasks ?? []),
    ...receivable.items,
    ...buildMilestoneItems(input.milestones ?? [], now),
    ...buildTaskItems(input.tasks ?? [], now),
    ...buildExperimentItems(input.experiments ?? [], now),
    ...buildCustomerItems(input.customers ?? [], now),
    ...buildLadderItems(input.ladders ?? []),
  ].sort((a, b) => {
    const bySeverity = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (bySeverity !== 0) return bySeverity;
    const aDays = a.daysOver ?? -1;
    const bDays = b.daysOver ?? -1;
    if (aDays !== bDays) return bDays - aDays;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const bySeverity: Record<GuardianSeverity, number> = { HIGH: 0, MEDIUM: 0, LOW: 0 };
  const byKind = Object.fromEntries(
    (Object.keys(KIND_SEVERITY) as GuardianKind[]).map((k) => [k, 0]),
  ) as Record<GuardianKind, number>;
  for (const item of items) {
    bySeverity[item.severity] += 1;
    byKind[item.kind] += 1;
  }

  return {
    now: now.toISOString(),
    items,
    counts: { total: items.length, bySeverity, byKind },
    staleReceivablesMinorByCurrency: receivable.sums,
  };
}
