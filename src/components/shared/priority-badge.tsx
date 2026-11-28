import { Badge } from "@/components/ui/badge";
import { PRIORITY_LABELS, priorityTone } from "./format";
import { cn } from "@/lib/utils";

interface PriorityBadgeProps {
  priority: string;
  className?: string;
}

export function PriorityBadge({ priority, className }: PriorityBadgeProps) {
  const tone = priorityTone(priority);
  return (
    <Badge variant={tone.variant} className={cn(tone.className, className)}>
      {PRIORITY_LABELS[priority] ?? priority}
    </Badge>
  );
}
