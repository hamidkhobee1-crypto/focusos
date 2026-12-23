/**
 * Metric definition line (hardening wave) — every dashboard metric owes the
 * user its definition, formula and data source (the audit's requirement:
 * a number without a definition is an opinion). One muted line under the
 * metric title; never a tooltip hidden from touch users.
 */

import * as React from "react";
import { Info } from "lucide-react";

export function MetricDefinition({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-1 flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
      <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
