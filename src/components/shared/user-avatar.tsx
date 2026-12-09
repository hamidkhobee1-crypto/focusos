"use client";

/**
 * User avatar display (decision #39) — one honest component everywhere the
 * identity appears (sidebar, user menu, profile). No picture = the
 * initial-letter fallback; nothing is fabricated.
 */

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export function UserAvatar({
  name,
  avatar,
  className,
  fallbackClassName,
}: {
  name: string | null | undefined;
  avatar: string | null | undefined;
  className?: string;
  fallbackClassName?: string;
}) {
  const initial = (name ?? "؟").trim().charAt(0) || "؟";
  return (
    <Avatar className={cn(className)}>
      {avatar ? <AvatarImage src={avatar} alt={`عکس ${name ?? "کاربر"}`} /> : null}
      <AvatarFallback className={cn("bg-primary text-primary-foreground", fallbackClassName)}>
        {initial}
      </AvatarFallback>
    </Avatar>
  );
}
