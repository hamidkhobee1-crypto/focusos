import { Badge } from "@/components/ui/badge";
import {
  PROJECT_STATUS_LABELS,
  TASK_STATUS_LABELS,
  statusTone,
} from "./format";
import { cn } from "@/lib/utils";

interface StatusBadgeProps {
  status: string;
  className?: string;
}

/** Renders a Persian label badge for project or task statuses. */
export function StatusBadge({ status, className }: StatusBadgeProps) {
  const label =
    PROJECT_STATUS_LABELS[status] ?? TASK_STATUS_LABELS[status] ?? status;
  const tone = statusTone(status);
  return (
    <Badge variant={tone.variant} className={cn(tone.className, className)}>
      {label}
    </Badge>
  );
}
