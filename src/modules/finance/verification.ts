/**
 * Revenue verification levels (P1 wave 0.30.0) — the master-upgrade spec's
 * L1–L6 ladder, derived ONLY from records that really exist in the ledger.
 *
 *   L1  ASSUMPTION          — nothing beyond the recorded idea/AI output
 *   L2  MARKET_EVIDENCE     — user-recorded market evidence (revenueSignal=MARKET)
 *   L3  CUSTOMER_EVIDENCE   — recorded customer evidence OR a real customer row
 *   L4  COMMERCIAL_INTENT   — user-recorded commercial intent (revenueSignal=INTENT)
 *   L5  FINANCIAL_COMMITMENT— COMMITTED or INVOICED income attributed in the ledger
 *   L6  ACTUAL_REVENUE      — received (ACTUAL, COMPLETED) income attributed
 *
 * The invariants that make this honest:
 * - Deterministic and server-side: the same rows always produce the same
 *   level; nothing here is model-invented.
 * - A prediction never promotes a level. ESTIMATED/POTENTIAL money answers
 *   "what do we hope", never "what do we know" — when predictions exist but
 *   the level is below L5, the result carries an explicit predictionNote.
 * - Missing evidence is stated, not hidden: `missing` lists exactly what
 *   would move the level up, in ladder order.
 * - Evidence tags are user-set (never AI-assigned): the module trusts the
 *   ledger, and the ledger only contains what the user actually recorded.
 */

export type RevenueVerificationLevel = 1 | 2 | 3 | 4 | 5 | 6;

export const REVENUE_VERIFICATION_LABELS: Record<RevenueVerificationLevel, string> = {
  1: "L1 — فرض هوش مصنوعی؛ هیچ شواهد واقعی ثبت نشده است",
  2: "L2 — شواهد بازار ثبت شده است",
  3: "L3 — شواهد مشتری ثبت شده است",
  4: "L4 — قصد تجاری ثبت شده است",
  5: "L5 — تعهد مالی (قرارداد/فاکتور) در دفتر است",
  6: "L6 — درآمد واقعی؛ پول واقعاً دریافت شده است",
};

export interface RevenueVerificationInput {
  receivedRevenue: number; // INCOME kind=ACTUAL status=COMPLETED
  committedRevenue: number; // INCOME kind=COMMITTED
  invoicedRevenue: number; // INCOME kind=INVOICED
  estimatedOrPotentialRevenue: number; // INCOME kind=ESTIMATED|POTENTIAL
  marketEvidenceCount: number; // evidence revenueSignal=MARKET
  customerEvidenceCount: number; // evidence revenueSignal=CUSTOMER
  intentEvidenceCount: number; // evidence revenueSignal=INTENT
  customerCount: number; // attributed customer rows
}

export interface RevenueVerification {
  level: RevenueVerificationLevel;
  label: string;
  /**
   * Per-rung audit, in ladder order: every rung whose evidence is absent is
   * listed — even at L6. Skipping rungs (e.g. received money with no
   * documented customer evidence) is REAL but leaves a thinner trail, and
   * the audit says so instead of hiding it. A fully-fed ladder lists nothing.
   */
  missing: string[];
  /** Set when predictions exist in the ledger but the level is below L5. */
  predictionNote: string | null;
}

const ZERO_INPUT: RevenueVerificationInput = {
  receivedRevenue: 0,
  committedRevenue: 0,
  invoicedRevenue: 0,
  estimatedOrPotentialRevenue: 0,
  marketEvidenceCount: 0,
  customerEvidenceCount: 0,
  intentEvidenceCount: 0,
  customerCount: 0,
};

function assertCounted(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }
}

export function computeRevenueVerification(raw: Partial<RevenueVerificationInput>): RevenueVerification {
  const input: RevenueVerificationInput = { ...ZERO_INPUT, ...raw };
  assertCounted("receivedRevenue", input.receivedRevenue);
  assertCounted("committedRevenue", input.committedRevenue);
  assertCounted("invoicedRevenue", input.invoicedRevenue);
  assertCounted("estimatedOrPotentialRevenue", input.estimatedOrPotentialRevenue);
  assertCounted("marketEvidenceCount", input.marketEvidenceCount);
  assertCounted("customerEvidenceCount", input.customerEvidenceCount);
  assertCounted("intentEvidenceCount", input.intentEvidenceCount);
  assertCounted("customerCount", input.customerCount);

  let level: RevenueVerificationLevel = 1;
  const missing: string[] = [];

  if (input.marketEvidenceCount > 0) level = Math.max(level, 2) as RevenueVerificationLevel;
  else missing.push("شواهد بازار (revenueSignal=MARKET) ثبت نشده است");

  if (input.customerEvidenceCount > 0 || input.customerCount > 0)
    level = Math.max(level, 3) as RevenueVerificationLevel;
  else missing.push("شواهد مشتری یا یک مشتری واقعی در دفتر ثبت نشده است");

  if (input.intentEvidenceCount > 0) level = Math.max(level, 4) as RevenueVerificationLevel;
  else missing.push("قصد تجاری کتبی (revenueSignal=INTENT) ثبت نشده است");

  if (input.committedRevenue > 0 || input.invoicedRevenue > 0)
    level = Math.max(level, 5) as RevenueVerificationLevel;
  else missing.push("تعهد مالی واقعی (COMMITTED یا INVOICED) در دفتر نیست");

  if (input.receivedRevenue > 0) level = 6;
  else missing.push("هیچ پرداخت واقعی (ACTUAL COMPLETED) ثبت نشده است");

  const predictionNote =
    input.estimatedOrPotentialRevenue > 0 && level < 5
      ? "برآورد/پتانسیل درآمد در دفتر هست، اما هیچ‌کدام سطح اثبات را بالا نمی‌برند — درآمد واقعی فقط از تراکنش ACTUAL COMPLETED می‌آید."
      : null;

  return {
    level,
    label: REVENUE_VERIFICATION_LABELS[level],
    missing,
    predictionNote,
  };
}

// ── The single assembler: maps real rows → counters, in ONE tested place ──

export interface VerificationTxLite {
  type: string; // INCOME | EXPENSE
  status: string; // PENDING | COMPLETED
  kind?: string; // absent (legacy) = ACTUAL
  amount: number;
}

export interface VerificationEvidenceLite {
  revenueSignal?: string; // NONE | MARKET | CUSTOMER | INTENT (legacy/absent = NONE)
}

export interface VerificationCustomerLite {
  id?: string;
}

export function assembleRevenueVerificationInput(args: {
  transactions: VerificationTxLite[];
  evidences?: VerificationEvidenceLite[];
  customers?: VerificationCustomerLite[];
}): RevenueVerificationInput {
  let receivedRevenue = 0;
  let committedRevenue = 0;
  let invoicedRevenue = 0;
  let estimatedOrPotentialRevenue = 0;
  let marketEvidenceCount = 0;
  let customerEvidenceCount = 0;
  let intentEvidenceCount = 0;

  for (const t of args.transactions) {
    if (t.type !== "INCOME") continue;
    const kind = t.kind ?? "ACTUAL";
    if (kind === "ACTUAL") {
      if (t.status === "COMPLETED") receivedRevenue += t.amount;
    } else if (kind === "COMMITTED") committedRevenue += t.amount;
    else if (kind === "INVOICED") invoicedRevenue += t.amount;
    else if (kind === "ESTIMATED" || kind === "POTENTIAL") estimatedOrPotentialRevenue += t.amount;
  }
  for (const e of args.evidences ?? []) {
    if (e.revenueSignal === "MARKET") marketEvidenceCount += 1;
    else if (e.revenueSignal === "CUSTOMER") customerEvidenceCount += 1;
    else if (e.revenueSignal === "INTENT") intentEvidenceCount += 1;
  }
  const customerIds = new Set<string>();
  for (const c of args.customers ?? []) {
    if (c.id) customerIds.add(c.id);
  }

  return {
    receivedRevenue,
    committedRevenue,
    invoicedRevenue,
    estimatedOrPotentialRevenue,
    marketEvidenceCount,
    customerEvidenceCount,
    intentEvidenceCount,
    customerCount: customerIds.size,
  };
}
