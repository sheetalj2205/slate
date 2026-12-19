"use client";

import type { NoteView } from "@/contracts";
import { api } from "./api";

/** Something a creator said that may matter later. Kept only if the manager says so. */
export function NoteCards({ notes, busy, change }: { notes: NoteView[]; busy: boolean; change: (work: () => Promise<string>) => void }) {
  if (notes.length === 0) return null;
  const decide = (n: NoteView, decision: "save" | "dismiss") =>
    change(async () => {
      await api(`/api/notes/${n.id}`, "POST", { decision });
      return decision === "save" ? `Saved for ${n.creatorName}.` : "Not saved.";
    });
  return (
    <section className="notes" aria-labelledby="notes">
      <div className="heading">
        <h2 id="notes">Remember this for next time?</h2>
        <p className="soft">Nothing is kept unless you save it.</p>
      </div>
      <ul>
        {notes.map((n) => (
          <li key={n.id}>
            <div>
              <h3>{n.creatorName}</h3>
              {n.quote && n.quote !== n.text && <p className="soft">Wrote: &ldquo;{n.quote}&rdquo;</p>}
            </div>
            <p className="quote">{n.text}</p>
            <div className="acts">
              <button disabled={busy} aria-label={`Save note about ${n.creatorName}`} onClick={() => decide(n, "save")}>Save note</button>
              <button disabled={busy} aria-label={`Don't save note about ${n.creatorName}`} onClick={() => decide(n, "dismiss")}>Don&rsquo;t save</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
