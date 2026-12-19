"use client";

import { useEffect, useState } from "react";
import type { ActivityView } from "@/contracts";
import { api } from "./api";

const FIRST = 6;
const key = (i: ActivityView["items"][number]) => i.at + i.text;

function when(iso: string): string {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** The deal's history, newest first. Refreshes whenever the screen's data does (`stamp`). */
export function Activity({ id, stamp }: { id: string; stamp: number }) {
  /** The history, and which lines arrived since the first load. Only those settle in. */
  const [state, setState] = useState<{ view: ActivityView; fresh: Set<string> } | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let live = true;
    api<ActivityView>(`/api/campaigns/${id}/activity`).then((v) => {
      if (!live) return;
      setState((old) => {
        if (!old) return { view: v, fresh: new Set() };
        const known = new Set(old.view.items.map(key));
        return { view: v, fresh: new Set([...old.fresh, ...v.items.map(key).filter((k) => !known.has(k))]) };
      });
    }, () => {});
    return () => { live = false; };
  }, [id, stamp]);

  if (!state) return null;
  const { view, fresh } = state;
  const items = all ? view.items : view.items.slice(0, FIRST);
  return (
    <section className="activity" aria-labelledby="activity">
      <div className="heading">
        <h2 id="activity">Activity</h2>
        <span className="soft">Only your team sees this</span>
      </div>
      <ol>
        {items.map((i) => (
          <li key={key(i)} className={`by-${i.actor}${fresh.has(key(i)) ? " fresh" : ""}`}>
            <time dateTime={i.at}>{when(i.at)}</time>
            <div>
              <p>{i.text}</p>
              {i.quote && <q>{i.quote}</q>}
            </div>
          </li>
        ))}
      </ol>
      {view.items.length > FIRST && (
        <button className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show less" : `Show all ${view.items.length}`}</button>
      )}
    </section>
  );
}
