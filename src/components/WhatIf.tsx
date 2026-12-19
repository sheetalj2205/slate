"use client";

import { useEffect, useRef, useState } from "react";
import type { CampaignView, Lineup, WhatIfResponse } from "@/contracts";
import { formatCents } from "@/lib/money";
import { api, messageOf } from "./api";
import type { Person } from "./campaignPlan";
import { priceRange, whatIfSummary } from "./whatIfPlan";

export type Trial = { creatorId: string; feeCents: number; result: WhatIfResponse | null };

/** Tries one creator at another price. The lists and budget redraw with the answer. Saves and sends nothing. */
export function WhatIf({ campaign, real, people, person, trial, onTry, onClose }: {
  campaign: CampaignView;
  real: Lineup | null;
  people: Person[];
  person: Person;
  trial: Trial | null;
  onTry: (update: Trial | null | ((now: Trial | null) => Trial | null)) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLElement>(null);
  // It opens at the top of the list, away from the button that was pressed.
  useEffect(() => {
    box.current?.querySelector("select")?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: "center" });
  }, []);
  const [problem, setProblem] = useState<string | null>(null);
  const { min, max, step } = priceRange(person);
  const feeCents = trial?.feeCents ?? person.feeCents!;
  const trying = trial !== null;

  // Asks again when the campaign refreshes too, so a new reply can't leave an old answer on the board.
  useEffect(() => {
    if (!trying) return;
    let live = true;
    const timer = setTimeout(() => {
      api<WhatIfResponse>(`/api/campaigns/${campaign.id}/what-if`, "POST", { creatorId: person.id, feeCents }).then(
        (result) => {
          if (!live) return;
          setProblem(null);
          onTry((now) => now && { ...now, result });
        },
        (e) => { if (live) setProblem(messageOf(e)); },
      );
    }, 120);
    return () => { live = false; clearTimeout(timer); };
  }, [campaign, person.id, feeCents, trying, onTry]);

  return (
    <section className="whatif" aria-labelledby="whatif" ref={box}>
      <div className="between">
        <h2 id="whatif">What if?</h2>
        <button onClick={onClose}>Back to the real plan</button>
      </div>
      <div className="try">
        <p className="select">
          <label htmlFor="try-who">Creator</label>
          <select id="try-who" value={person.id} onChange={(e) => {
            const next = people.find((p) => p.id === e.target.value)!;
            setProblem(null);
            onTry({ creatorId: next.id, feeCents: next.feeCents!, result: null });
          }}>
            {people.map((p) => <option key={p.id} value={p.id}>{p.card.name}</option>)}
          </select>
        </p>
        <div>
          <p className="between">
            <label htmlFor="try-fee">{person.card.name}&rsquo;s price</label>
            <output htmlFor="try-fee" className="num">{formatCents(feeCents)}</output>
          </p>
          <input id="try-fee" type="range" min={min} max={max} step={step} value={feeCents} aria-valuetext={formatCents(feeCents)}
            onChange={(e) => onTry({ creatorId: person.id, feeCents: Number(e.target.value), result: trial?.result ?? null })} />
          <p className="between soft num" aria-hidden="true"><span>{formatCents(min)}</span><span>{formatCents(max)}</span></p>
        </div>
      </div>
      <p role="status" className="num">
        {trial?.result ? whatIfSummary({ id: person.id, name: person.card.name }, real, trial.result, campaign.money.capCents) : "Move the slider to see who Slate would pick."}
      </p>
      {problem && <p className="alert" role="alert">{problem}</p>}
    </section>
  );
}
