"use client";

import { useEffect, useState } from "react";
import type { SimilarRepliesResponse } from "@/server/offers/similar";
import { api } from "./api";
import { INTENT, listNames } from "./replyPlan";

/**
 * Practice replies like this one, and how each was read. Closed at first, so it never moves the answer box
 * while the manager is typing. It is only a help: when the search is off or fails, nothing shows.
 */
export function SimilarReplies({ interpretationId }: { interpretationId: string }) {
  const [found, setFound] = useState<SimilarRepliesResponse | null>(null);

  useEffect(() => {
    let live = true;
    api<SimilarRepliesResponse>(`/api/interpretations/${interpretationId}/similar`).then((r) => { if (live) setFound(r); }, () => {});
    return () => { live = false; };
  }, [interpretationId]);

  if (!found || found.source === "none" || !found.examples.length) return null;
  return (
    <details className="similar">
      <summary>Similar past replies ({Math.min(found.examples.length, 3)})</summary>
      <p className="soft">From our practice replies, not from real creators.</p>
      <ul>
        {found.examples.slice(0, 3).map((e) => (
          <li key={e.id}>
            <q>{e.message}</q>
            <span className="soft">Read as: {listNames(e.intents.map((x) => INTENT[x]))}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
