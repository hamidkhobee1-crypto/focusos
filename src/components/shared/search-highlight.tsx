"use client";

import * as React from "react";
import { highlightParts } from "@/lib/search-contract";

/**
 * Wave #89 — extracted from the ⌘K palette so the dedicated results page
 * paints the EXACT same highlight: the REAL searched query occurrences
 * wrapped in <mark>. The splitting comes from the shared pure highlightParts
 * (the exact same matching semantics the server used to find these hits),
 * so a highlight only ever marks what was really searched — never a guess.
 */
export function Highlighted({ text, q }: { text: string; q: string }) {
  const parts = React.useMemo(() => highlightParts(text, q), [text, q]);
  return (
    <>
      {parts.map((part, i) =>
        part.match ? (
          <mark key={i} className="rounded-sm bg-primary/20 px-0.5 text-foreground">
            {part.text}
          </mark>
        ) : (
          <React.Fragment key={i}>{part.text}</React.Fragment>
        ),
      )}
    </>
  );
}
