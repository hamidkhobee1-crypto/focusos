/**
 * The upgrade log card (P2 wave 0.35.0 — «دفترچهٔ ارتقا»).
 *
 * Rendered at the end of the help page (راهنما → ارتقا). A pure server
 * component over `src/modules/changelog/entries.ts`: no client JS, no
 * fetching, no AI — the shipped history of the product, rendered from a
 * checked-in typed module whose honesty contract is enforced by unit
 * tests (newest entry === package.json version; strictly descending
 * versions; real, non-empty content per entry).
 */

import { Rocket, BadgeCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  CURRENT_APP_VERSION,
  UPGRADE_ENTRIES,
  type UpgradeEntry,
} from "@/modules/changelog/entries";

function formatFaDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium" }).format(
      new Date(`${iso}T00:00:00Z`),
    );
  } catch {
    return iso;
  }
}

function EntryHighlights({ entry }: { entry: UpgradeEntry }) {
  return (
    <ul className="space-y-1.5">
      {entry.highlights.map((h) => (
        <li
          key={h}
          className="flex items-start gap-2 text-sm leading-7 text-muted-foreground"
        >
          <span aria-hidden="true" className="mt-2.5 size-1 shrink-0 rounded-full bg-primary/70" />
          <span>{h}</span>
        </li>
      ))}
    </ul>
  );
}

export function UpgradeLogCard() {
  return (
    <Card id="upgrade-log">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Rocket className="size-4 text-primary" aria-hidden="true" />
          ارتقاها — چه چیزی واقعاً تغییر کرده
        </CardTitle>
        <CardDescription>
          تاریخچهٔ نسخه‌های منتشرشده، از جدید به قدیم. با هر انتشار، ورودی همان
          نسخه همین‌جا ثبت می‌شود — همان محتوایی که در کامیت و تگ رسمی ریلیز
          شده، نه تبلیغ.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {UPGRADE_ENTRIES.map((entry) => {
          const isCurrent = entry.version === CURRENT_APP_VERSION;
          return (
            <div
              key={entry.version}
              className="rounded-xl border bg-card p-4 transition-colors hover:border-primary/40"
              data-version={entry.version}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={isCurrent ? "default" : "secondary"} className="gap-1">
                  {isCurrent ? (
                    <BadgeCheck className="size-3.5" aria-hidden="true" />
                  ) : null}
                  نسخه {entry.version}
                </Badge>
                {isCurrent ? (
                  <Badge variant="outline" className="text-xs">
                    نسخهٔ فعال
                  </Badge>
                ) : null}
                <span className="text-xs text-muted-foreground" dir="ltr">
                  {formatFaDate(entry.releasedAt)}
                </span>
                <span className="text-xs text-muted-foreground">· {entry.phase}</span>
              </div>
              <p className="mt-2 font-medium">{entry.title}</p>
              <div className="mt-2">
                <EntryHighlights entry={entry} />
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
