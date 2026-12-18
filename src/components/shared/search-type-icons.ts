import type { LucideIcon } from "lucide-react";
import {
  FileText,
  FolderKanban,
  Lightbulb,
  ListChecks,
  PauseCircle,
  Route,
  Scale,
  ShieldAlert,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { SearchType } from "@/lib/search-contract";

/**
 * Wave #89 — extracted from the ⌘K palette so the dedicated results page
 * (the «در متن» chip's redirect target) renders the EXACT same one-real-
 * icon-per-family map. One map everywhere, testable via a source pin.
 */
export const SEARCH_TYPE_ICONS: Record<SearchType, LucideIcon> = {
  idea: Lightbulb,
  project: FolderKanban,
  task: ListChecks,
  risk: ShieldAlert,
  decision: Scale,
  evidence: FileText,
  attempt: Route,
  pause: PauseCircle,
  opportunity: TrendingUp,
  transaction: Wallet,
};
