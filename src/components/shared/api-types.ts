/**
 * Shared API payload types (client-side mirrors of the final API contract).
 */

import type { ThemeValue } from "@/lib/theme";
import type { ActionResource } from "@/modules/execution/action-resources";

export type { ThemeValue };

export interface UserDto {
  id: string;
  email: string;
  name: string;
  /** Decision #39 — profile picture data-URL (null/absent = initial-letter avatar). */
  avatar?: string | null;
}

/* ---------------------------- Notifications --------------------------- */

export interface NotificationDto {
  id: string;
  type:
    | "IDEA_MERGED"
    | "IDEA_SCORED"
    | "OPPORTUNITY_SAVED"
    | "TASK_DUE_SOON"
    | "TASK_OVERDUE"
    | "PAUSE_STALE"
    | "ESCALATION_STALE"
    | "SYSTEM";
  title: string;
  body: string;
  linkUrl?: string | null;
  /** Entity this row belongs to (e.g. taskId for deadline reminders). */
  relatedId?: string | null;
  readAt?: string | null;
  createdAt: string;
}

export interface NotificationsPageDto {
  notifications: NotificationDto[];
  /** Honest unread total — a real count query, never a guess. */
  unreadCount: number;
  hasMore?: boolean;
  page?: number;
  pageSize?: number;
}

export interface SettingsDto {
  theme: ThemeValue;
  timezone: string;
  dailyCapacityMinutes: number;
  currency: string;
  // Wave #82 — adaptive persistence caps (backend-enforced ceilings; 0 = unbounded)
  persistenceAttemptsPerStrategy?: number;
  persistenceStrategies?: number;
  persistenceTotalAttempts?: number;
  persistenceTimeBudgetMinutes?: number;
  persistenceCostBudget?: number;
  // Wave #83 — stale-escalation reminder threshold (0 = reminder honestly off)
  escalationStaleHours?: number;
  // Personal Operating Profile (0/empty/UNKNOWN = not provided yet)
  skills?: string; // JSON string[]
  weeklyFreeHours?: number;
  budgetCap?: number;
  devices?: string;
  experienceLevel?: string;
  projectPreferences?: string;
  automationLevel?: string;
  constraints?: string;
  shortTermGoals?: string;
  longTermGoals?: string;
  // P1-W2 (0.31.0) — Revenue Profile completion (§7.1)
  languages?: string;
  marketRegion?: string;
  paymentConstraints?: string;
  availableResources?: string;
  profileCompletedAt?: string | null;
  // Focus timer preferences (wave #68) — focusDurations is the raw JSON
  // number[] string (like researchLinks); parse via src/lib/focus-prefs.ts.
  focusDefaultMinutes?: number;
  focusDurations?: string;
  focusDailyGoalMinutes?: number;
}

export interface MeDto {
  user: UserDto;
  settings: SettingsDto;
}

/* ------------------------------ Ideas ------------------------------ */

export interface ResearchLink {
  title: string;
  url: string;
}

export interface IdeaScoreBrief {
  finalScore: number;
}

export interface Idea {
  id: string;
  title: string;
  description: string;
  problem: string;
  targetCustomer: string;
  revenueModel: string;
  capitalNotes: string;
  difficultyNotes: string;
  riskNotes: string;
  // Stored as JSON in DB; API may return the raw string or a parsed value.
  researchLinks: string | ResearchLink[];
  // Wave 57 — the deep idea profile (JSON arrays; raw string or parsed).
  revenuePaths: string | Array<{ model: string; pricing: string; notes: string }>;
  features: string | Array<{ title: string; detail: string }>;
  competitors: string | Array<{ name: string; url: string; capabilities: string; pros: string; cons: string }>;
  // Wave 67 — the comprehensive registration profile (JSON arrays).
  strengths: string | Array<{ point: string; why: string }>;
  weaknesses: string | Array<{ point: string; fix: string }>;
  productionSteps: string | Array<{ stage: string; detail: string }>;
  advertisingChannels: string | Array<{ channel: string; tactic: string; notes: string }>;
  acquisitionChannels: string | Array<{ channel: string; approach: string; notes: string }>;
  category: string;
  tags: string | string[];
  status: "BACKLOG" | "ARCHIVED";
  intakeSource?: "MANUAL" | "AI_INTAKE";
  fieldSources?: string;
  createdAt: string;
  updatedAt: string;
  score?: IdeaScoreBrief | null;
  intelligence?: IdeaIntelligence;
}

// Wave 57 — entry shapes kept as named types for pages that need them.
export type IdeaRevenuePathEntry = { model: string; pricing: string; notes: string };
export type IdeaFeatureEntry = { title: string; detail: string };
export type IdeaCompetitorEntry = {
  name: string;
  url: string;
  capabilities: string;
  pros: string;
  cons: string;
};

// Wave 67 — the comprehensive registration profile entry types.
export type IdeaStrengthEntry = { point: string; why: string };
export type IdeaWeaknessEntry = { point: string; fix: string };
export type IdeaProductionStepEntry = { stage: string; detail: string };
export type IdeaAdvertisingChannelEntry = { channel: string; tactic: string; notes: string };
export type IdeaAcquisitionChannelEntry = { channel: string; approach: string; notes: string };

export type IdeaBucket =
  | "EXECUTE_FIRST"
  | "NEEDS_RESEARCH"
  | "MERGE_CANDIDATE"
  | "FUTURE_FIT"
  | "HIGH_RISK"
  | "ARCHIVED";

export interface IdeaIntelligence {
  bucket: IdeaBucket;
  reason: string;
  unknownCriteria: string[];
}

export interface SimilarIdea {
  id: string;
  title: string;
  similarity: number;
  sharedTokens?: string[];
}

/* ------------------------- merge plan (پیش‌نمایش ادغام) ------------------------- */

export interface MergePlanField {
  field: string;
  label: string;
}

export interface MergePlan {
  fieldsTaken: MergePlanField[];
  fieldsKept: MergePlanField[];
  tagsToAdd: string[];
  linksToAddCount: number;
  absorbHasScores: boolean;
  summary: string;
  notePreview: string;
}

export interface MergePreview {
  plan: MergePlan;
  primary: { id: string; title: string };
  absorb: { id: string; title: string };
}

export interface DuplicatePair {
  aId: string;
  aTitle: string;
  bId: string;
  bTitle: string;
  similarity: number;
  sharedTokens: string[];
}

export interface CreateIdeaResponse {
  idea: Idea;
  similarIdeas: SimilarIdea[];
}

export type CriterionKey =
  | "revenue"
  | "problemIntensity"
  | "technicalFeasibility"
  | "lowCapital"
  | "automation"
  | "customerReach"
  | "testSpeed"
  | "competitiveEdge";

export interface CriterionScores {
  revenue: number;
  problemIntensity: number;
  technicalFeasibility: number;
  lowCapital: number;
  automation: number;
  customerReach: number;
  testSpeed: number;
  competitiveEdge: number;
}

export interface ScoreBreakdownItem {
  key: CriterionKey;
  label: string;
  score: number;
  weight: number;
  contribution: number;
  unknown?: boolean;
}

export interface IndependentScores {
  attractiveness: number;
  profileFit: number;
  evidence: number;
}

/** The 9 review text fields stored on an IdeaScore row. */
export interface IdeaScoreTexts {
  strengths?: string;
  weaknesses?: string;
  costEstimate?: string;
  timeEstimate?: string;
  assumptions?: string;
  missingInfo?: string;
  risks?: string;
  nextResearchAction?: string;
  rationale?: string;
}

export interface IdeaScoreResponse extends IdeaScoreTexts {
  /** The persisted IdeaScore row (GET) or the recomputed upsert result (PUT).
   *  GET returns null when the idea has never been scored. The 9 texts live
   *  INSIDE this object — never at the top level (decision #24). */
  score: (CriterionScores & IdeaScoreTexts) | null;
  breakdown?: ScoreBreakdownItem[];
  finalScore?: number;
  independent?: IndependentScores;
  unknownCriteria?: string[];
}

/** Wave #56 — one row of the comparison board source (GET /api/ideas/compare).
 *  Every value is the STORED scoring-v2 number — nothing is recomputed on the
 *  wire; the pure builder (src/modules/ideas/comparison.ts) shapes the table.
 *  Wave #59 — deepProfile carries the stored deep rows (#57) defensively
 *  parsed on the wire: corrupt JSON degrades to empty arrays, never a guess. */
export interface IdeaDeepRevenuePathView {
  model: string;
  pricing: string;
  notes: string;
}
export interface IdeaDeepFeatureView {
  title: string;
  detail: string;
}
export interface IdeaDeepCompetitorView {
  name: string;
  url: string;
  capabilities: string;
  pros: string;
  cons: string;
}
// Wave 67 — the comprehensive registration profile views.
export interface IdeaDeepStrengthView {
  point: string;
  why: string;
}
export interface IdeaDeepWeaknessView {
  point: string;
  fix: string;
}
export interface IdeaDeepProductionStepView {
  stage: string;
  detail: string;
}
export interface IdeaDeepAdvertisingChannelView {
  channel: string;
  tactic: string;
  notes: string;
}
export interface IdeaDeepAcquisitionChannelView {
  channel: string;
  approach: string;
  notes: string;
}
export interface IdeaDeepProfileArrays {
  revenuePaths: IdeaDeepRevenuePathView[];
  features: IdeaDeepFeatureView[];
  competitors: IdeaDeepCompetitorView[];
  strengths: IdeaDeepStrengthView[];
  weaknesses: IdeaDeepWeaknessView[];
  productionSteps: IdeaDeepProductionStepView[];
  advertisingChannels: IdeaDeepAdvertisingChannelView[];
  acquisitionChannels: IdeaDeepAcquisitionChannelView[];
}

export interface IdeaCompareItem {
  id: string;
  title: string;
  scores: CriterionScores;
  unknownCriteria: string[];
  finalScore: number;
  attractiveness: number;
  profileFit: number;
  evidence: number;
  deepProfile: IdeaDeepProfileArrays;
}

export interface IdeaCompareResponse {
  ideas: IdeaCompareItem[];
}

/* ------------------------------ Projects ------------------------------ */

export type ProjectRole = "MAIN" | "RESEARCH";

export interface Project {
  id: string;
  title: string;
  description: string;
  role: ProjectRole;
  status: string;
  pauseReason?: string | null;
  continueCondition: string;
  reviseCondition: string;
  stopCondition: string;
  costCap: string;
  targetMetric: string;
  reviewDeadline: string | null;
  ideaId: string | null;
  activatedAt: string | null;
  /** Wave #65 — set when the project enters the post-launch phase. */
  launchedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { tasks: number };
  tasksDone?: number;
}

export interface Gatekeeper {
  primary: Project | null;
  research: Project | null;
}

export interface ProjectsListResponse {
  projects: Project[];
  gatekeeper: Gatekeeper;
}

export interface ProjectGoal {
  id: string;
  title: string;
  description: string;
  targetDate: string | null;
  done: boolean;
}

export interface ProjectMilestone {
  id: string;
  title: string;
  description: string;
  dueDate: string | null;
  status: "OPEN" | "DONE";
  completedAt: string | null;
}

export interface ProjectPhase {
  id: string;
  title: string;
  order: number;
  status: "OPEN" | "DONE";
}

export interface Deliverable {
  id: string;
  title: string;
  description: string;
  status: "PENDING" | "DELIVERED";
  taskId: string | null;
}

/* --------------------- Post-launch («بعد از ساخت», wave #65) --------------------- */

export type LaunchItemKind =
  | "SALES"
  | "MARKETING"
  | "ROADMAP"
  | "CRITIQUE"
  | "DEFENSE"
  | "IMPROVEMENT"
  | "COMPETITOR";

export type LaunchStance =
  | "STRENGTH"
  | "WEAKNESS"
  | "OPPORTUNITY"
  | "THREAT"
  | "WHY_CONTINUE"
  | "WHY_STOP"
  | "QUESTION";

export interface LaunchItem {
  id: string;
  projectId: string;
  kind: LaunchItemKind;
  stance: string;
  title: string;
  detail: string;
  action: string;
  status: "OPEN" | "DONE";
  sourceUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Ledger-only numbers for the defense-meeting agenda — never invented. */
export interface LaunchStats {
  tasksTotal: number;
  tasksDone: number;
  evidenceCount: number;
  openRisks: number;
  openCritiques: number;
  unanswered: number;
  receivedRevenue: number;
  pendingReceivables: number;
  estimatedRevenue: number;
  potentialRevenue: number;
  actualExpenses: number;
  netProfit: number;
  ideaScore: number | null;
  ideaTitle: string | null;
}

export interface LaunchOverview {
  items: LaunchItem[];
  stats: LaunchStats;
  // P1-W4 wave 0.33.0 — the structured customer feedback loop wired into the
  // defense session (derived server-side from the customers' real attribution
  // paths; an empty loop honestly reports zeros).
  customerFeedback: LaunchCustomerFeedback;
}

export interface LaunchCustomerFeedbackEntry {
  id: string;
  customerName: string;
  summary: string;
  changeProposal: string;
  occurredAt: string | null;
  createdAt: string;
  opportunityTitle: string | null;
}

export interface LaunchCustomerFeedback {
  total: number;
  withChangeProposal: number;
  recent: LaunchCustomerFeedbackEntry[];
}

export interface ProjectBundle {
  project: Project;
  goals: ProjectGoal[];
  milestones: ProjectMilestone[];
  phases: ProjectPhase[];
  deliverables: Deliverable[];
  tasks: Task[];
  evidence: EvidenceItem[];
  launchItems: LaunchItem[];
}

export interface ActivateResponse {
  project: Project;
  pausedProject?: Project | null;
  switched?: boolean;
}

export interface EvidenceItem {
  id: string;
  projectId: string | null;
  taskId: string | null;
  type: string;
  title: string;
  url: string | null;
  content: string;
  createdAt: string;
}

/* ------------------------------ Tasks ------------------------------ */

export type TaskPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type TaskStatus = "TODO" | "IN_PROGRESS" | "BLOCKED" | "REVIEW" | "DONE" | "CANCELLED";

export interface ChecklistItem {
  id: string;
  taskId: string;
  text: string;
  done: boolean;
  order: number;
}

export interface TaskDependencyDto {
  id: string;
  taskId: string;
  dependsOnTaskId: string;
  dependsOn?: { id: string; title: string; status: string } | null;
  dependsOnTask?: { id: string; title: string; status: string } | null;
}

export interface Task {
  id: string;
  projectId: string;
  milestoneId: string | null;
  title: string;
  description: string;
  priority: TaskPriority;
  estimatedMinutes: number;
  actualMinutes: number;
  startDate: string | null;
  dueDate: string | null;
  status: TaskStatus;
  acceptanceCriteria: string;
  completedAt: string | null;
  checklist: ChecklistItem[];
  milestoneTitle?: string | null;
  milestone?: { id: string; title: string } | null;
}

export interface CompleteTaskResponse {
  task: Task;
  evidenceCreated: boolean;
  alreadyDone: boolean;
}

/* ------------------------------ Planner ------------------------------ */

export interface PlanItem {
  id: string;
  planId: string;
  taskId: string | null;
  title: string;
  plannedMinutes: number;
  order: number;
  done: boolean;
  movedReason: string;
  // Decision #64 — honest «why» reasons (persisted at generation) plus the
  // read-time approach + possible-resource links (see action-resources.ts).
  reasons?: string[];
  approach?: string[];
  resources?: ActionResource[];
  // Wave #83 — real strategy-memory advisory chips; ABSENT when the task has
  // no closed ledger rows (honest "no history yet"). Advisory: never blocks.
  memory?: TaskMemoryAdvice;
  source: "SYSTEM" | "USER";
}

export interface DailyPlan {
  id: string;
  date: string;
  capacityMinutes: number;
  isRestDay: boolean;
  reflection: string;
  items: PlanItem[];
}

export interface GeneratePlanResponse {
  plan: DailyPlan;
  restDay: boolean;
  suggestions?: number;
}

/* ------------------------------ Focus ------------------------------ */

export interface FocusSessionDto {
  id: string;
  taskId: string;
  taskTitle: string;
  plannedMinutes: number;
  startedAt: string;
  elapsedSeconds: number;
  notes?: string;
  result?: string;
}

export interface FocusStatsDto {
  todayMinutes: number;
  weekMinutes: number;
  todayCompletedSessions: number;
  todayAbandonedSessions: number;
}

export interface FocusRecentSessionDto {
  id: string;
  taskTitle: string;
  plannedMinutes: number;
  status: string; // ACTIVE | COMPLETED | ABANDONED
  startedAt: string;
  endedAt: string | null;
  minutes: number | null;
  result: string | null;
}

export interface FocusStateDto {
  session: FocusSessionDto | null;
  stats?: FocusStatsDto;
  recent?: FocusRecentSessionDto[];
}

export interface StopFocusResponse {
  minutes: number;
  session: FocusSessionDto | null;
}

/* ------------------------------ Reports ------------------------------ */

export interface ReportMilestone {
  id: string;
  title: string;
  dueDate: string | null;
  overdue: boolean;
}

export interface ReportDecisionMemoryItem {
  id: string;
  title: string;
  kind: string;
  expectedOutcome: string;
  actualOutcome: string;
  evaluateAt: string | null;
}

export interface Report {
  generatedAt: string;
  timezone: string;
  today: string;
  weekStart?: string;
  execution: {
    primaryProject: { id: string; title: string; status: string } | null;
    openTasks: number;
    doneTasks: number;
    doneThisWeek: number;
    progressPercent: number;
    milestones: ReportMilestone[];
  };
  time: {
    focusMinutesToday: number;
    focusMinutesWeek: number;
    estimatedMinutes: number;
    actualMinutes: number;
  };
  validation: { status: string };
  finance: {
    potentialRevenue: number;
    receivedRevenue: number;
    pendingReceivables: number;
    actualExpenses: number;
    netProfit: number;
    hasTransactions: boolean;
  };
  ideas: { backlog: number; archived: number; scored: number };
  decisionMemory?: {
    openCount: number;
    latestEvaluated: ReportDecisionMemoryItem[];
  };
  /** Wave #80 — دفتر توقف‌ها: the Recovery engine's honest indicator block.
   * Ratios/averages without a real denominator arrive as null (never a
   * fabricated percentage). */
  recovery?: {
    openPauses: number;
    weekInterruptions: number;
    weekCompletedSessions: number;
    interruptionRate: number | null;
    avgRecoveryHours: number | null;
    recoverySampleSize: number;
    planAccuracyRatio: number | null;
  };
  /** Wave #81 — گزارش‌نامهٔ عملکرد (Performance Intelligence): weekly
   * consistency, plan completion, pause attribution and cross-period deltas
   * — all real arithmetic; planCompletionRate is null when no plan items
   * exist; deltas are absolute (never a growth % against zero). */
  performance?: {
    weeklyConsistency: {
      activeDays: number;
      daysElapsed: number;
      goalMetDays: number | null;
      dailyGoalMinutes: number;
    };
    planCompletionRate: number | null;
    planItems: { planned: number; done: number };
    pauseAttribution: {
      PERSONAL: number;
      TECHNICAL: number;
      RESOURCE_MISSING: number;
      NEW_PRIORITY: number;
      ENERGY: number;
      OTHER: number;
    };
    crossPeriod: {
      focusMinutes: { thisWeek: number; previousWeek: number; delta: number };
      tasksDone: { thisWeek: number; previousWeek: number; delta: number };
      interruptions: { thisWeek: number; previousWeek: number; delta: number };
    };
  };
  warnings: string[];
}

/* --------------------------- Weekly review --------------------------- */

export interface WeeklyReview {
  id: string;
  weekStart: string;
  builtWhat: string;
  evidenceSummary: string;
  hypothesesConfirmed: string;
  hypothesesRejected: string;
  timeSpentMinutes: number;
  costNotes: string;
  blockers: string;
  nextKeyAction: string;
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------ Backups ------------------------------ */

export interface BackupRecord {
  id: string;
  kind: string;
  sizeBytes: number;
  checksum: string;
  note: string;
  createdAt: string;
}

/* ------------------------------ Finance ------------------------------ */

export interface FinanceTx {
  id: string;
  projectId: string | null;
  evidenceId: string | null;
  // P1 wave 0.30.0 — revenue attribution (optional, user-owned)
  customerId: string | null;
  opportunityId: string | null;
  revenueModel: string;
  acquisitionChannel: string;
  type: "INCOME" | "EXPENSE";
  status: "PENDING" | "COMPLETED";
  kind?: "ACTUAL" | "ESTIMATED" | "POTENTIAL" | "COMMITTED" | "INVOICED";
  amount: number;
  currency: string;
  category: string;
  description: string;
  occurredAt: string;
  createdAt: string;
}

export interface FinanceSummary {
  potentialRevenue: number;
  estimatedRevenue: number;
  // P1 wave 0.30.0 — the spec's five revenue states: the two middle rungs
  // (committed/invoiced) are REAL but never received money.
  committedRevenue: number;
  invoicedRevenue: number;
  receivedRevenue: number;
  pendingReceivables: number;
  actualExpenses: number;
  netProfit: number;
}

export interface FinanceListResponse {
  transactions: FinanceTx[];
  summary: FinanceSummary;
  /** Phase E: true when more transactions exist beyond the latest 200. */
  hasMore?: boolean;
  /** Phase F: present only when the request carried page/pageSize. */
  page?: number;
  pageSize?: number;
}

/* ------------------------------ Customers (P1 0.30.0) ------------------------------ */

export interface CustomerRow {
  id: string;
  displayName: string;
  contactNote: string;
  source: string;
  acquisitionChannel: string;
  status: "LEAD" | "ACTIVE" | "CHURNED";
  opportunityId: string | null;
  projectId: string | null;
  firstContactAt: string | null;
  notes: string;
  createdAt: string;
}

export interface CustomerRevenueMetrics {
  receivedRevenue: number;
  receivedCount: number;
  firstRevenueAt: string | null;
  repeatRevenue: number;
  timeToFirstRevenueMs: number | null;
}

export interface CustomersListResponse {
  customers: CustomerRow[];
  hasMore?: boolean;
  stats?: { total: number };
  metrics?: {
    perCustomer: Record<string, CustomerRevenueMetrics>;
    arpc: number;
    payingCustomers: number;
  };
}

// P1-W3 wave 0.32.0 — the structured post-sale feedback loop: one row is one
// recorded conversation (what the customer said + what the offer will change).
export interface CustomerFeedbackRow {
  id: string;
  customerId: string;
  summary: string;
  changeProposal: string;
  occurredAt: string | null;
  createdAt: string;
}

export interface CustomerFeedbackListResponse {
  feedbacks: CustomerFeedbackRow[];
  hasMore?: boolean;
}

/* ------------------------------ Risks ------------------------------ */

export interface Risk {
  id: string;
  projectId: string | null;
  title: string;
  description: string;
  probability: number;
  impact: number;
  mitigation: string;
  contingency: string;
  status: "OPEN" | "MONITORING" | "MITIGATED" | "CLOSED";
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------ Experiments ------------------------------ */

export interface Experiment {
  id: string;
  projectId: string | null;
  // P1 wave 0.30.0 — the revenue-chain link, surfaced in the desk UI since
  // P1-W3 wave 0.32.0 (before, the pilot step of the First Customer Roadmap
  // was unreachable from the product because nothing could attribute it).
  opportunityId: string | null;
  title: string;
  hypothesis: string;
  method: string;
  metricTarget: string;
  result: string;
  costNotes: string;
  status: "PLANNED" | "RUNNING" | "DONE" | "CANCELLED";
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------ Decisions ------------------------------ */

export interface Decision {
  id: string;
  projectId: string | null;
  kind: string;
  title: string;
  reason: string;
  evidence: string;
  rejectedOptions: string;
  expectedOutcome: string;
  actualOutcome: string;
  evaluateAt: string | null;
  status: "OPEN" | "EVALUATED";
  createdAt: string;
  updatedAt: string;
}

/* --------------------- Adaptive learning (wave #83) --------------------- */

/** One aggregated real-strategy memory entry (shared by memory + weekly). */
export interface StrategyMemoryEntry {
  key: string;
  sampleTitle: string;
  failed: number;
  succeeded: number;
  partial: number;
  unresolved: number;
  sampleCount: number;
  /** Honest sample-size signal — a low-sample experience never reads as a law. */
  sampleWeight: "LOW_SAMPLE" | "SUFFICIENT";
  lastOutcome: "SUCCEEDED" | "PARTIAL" | "UNRESOLVED" | "FAILED" | null;
  lastEndedAt?: string | null;
  taskTitles?: string[];
}

/** Per-task advisory memory chips on the daily plan (read-only, never blocks). */
export interface TaskMemoryAdvice {
  taskId: string;
  avoid: StrategyMemoryEntry[];
  prefer: StrategyMemoryEntry[];
  advisory: true;
}

export interface WeeklyLearningReport {
  weekStart: string;
  weekEnd: string;
  attemptsThisWeek: {
    total: number;
    /** Wave #84 — factual auto records of real IN_PROGRESS starts (subset of total). */
    autoOpened: number;
    byOutcome: Record<"SUCCEEDED" | "PARTIAL" | "UNRESOLVED" | "FAILED", number>;
    topFailureCategories: { category: string; count: number }[];
    spentMinutes: number;
    spentCost: number;
  };
  strategiesThisWeek: StrategyMemoryEntry[];
  decisionsThisWeek: {
    id: string;
    taskId: string;
    taskTitle: string;
    decision: "CONTINUE_NEW_ROUND" | "RESCOPE" | "PAUSE_FOR_RESOURCES" | "CONCLUDE_MANUALLY";
    reason: string;
    createdAt: string;
  }[];
  openEscalations: {
    taskId: string;
    taskTitle: string;
    escalateReason: "STRATEGIES" | "TOTAL_ATTEMPTS" | null;
    failedStrategyClusters: { sampleTitle: string; failed: number }[];
    totalAttemptsSinceDecision: number;
    staleForHours: number | null;
  }[];
  advisory: true;
}
