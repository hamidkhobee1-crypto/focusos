"use client"

/**
 * The collapsible shell of the help page (wave 0.37.0 — «راهنمای خلوت»).
 *
 * The help page content stays a server component: every section body is
 * rendered on the server and passed here as children — this small client
 * component only owns the open/closed state of the Radix accordion and the
 * «باز کردن همه / بستن همه» controls. Closed sections unmount their heavy
 * bodies (the 42-clip voice index, the scoring tables) so the first paint
 * of the page is a compact directory instead of a wall of cards.
 *
 * `defaultOpen` is passed by the server page so the newcomer's path
 * («شروع سریع») is the only section expanded on first paint.
 */

import * as React from "react"
import { Accordion } from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"

type HelpSectionsProps = {
  /** Every AccordionItem value rendered as children — the expand-all target. */
  values: readonly string[]
  /** Sections open on first paint (the server page decides). */
  defaultOpen?: readonly string[]
  /** Persian summary line shown next to the controls. */
  label: string
  children: React.ReactNode
}

export function HelpSections({
  values,
  defaultOpen = [],
  label,
  children,
}: HelpSectionsProps) {
  const [open, setOpen] = React.useState<string[]>([...defaultOpen])

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-muted-foreground"
            onClick={() => setOpen([...values])}
          >
            باز کردن همه
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-muted-foreground"
            onClick={() => setOpen([])}
          >
            بستن همه
          </Button>
        </div>
      </div>
      <Accordion
        type="multiple"
        value={open}
        onValueChange={setOpen}
        className="rounded-xl border bg-card px-4"
      >
        {children}
      </Accordion>
    </div>
  )
}
