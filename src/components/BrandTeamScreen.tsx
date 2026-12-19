"use client";

import type { BrandTeamView } from "@/contracts";
import { formatCents } from "@/lib/money";
import { shortDate } from "./format";
import { Avatar } from "./Icons";
import { usePolled } from "./usePolled";
import { Waiting } from "./Waiting";

/** Reads only its own route, which never carries a creator's fee, message or note. */
export function BrandTeamScreen({ id }: { id: string }) {
  const { data: view, problem } = usePolled<BrandTeamView>(`/api/campaigns/${id}/brand-team`);
  if (!view) return <Waiting problem={problem} what="the brand team's page" />;

  const open = view.slotsTotal - view.slotsFilled;
  const over = view.capCents !== null && view.totalCents > view.capCents;
  const asks = view.waitingOnBrand;
  const title = asks.length ? `Waiting on ${view.brand}` : open === 0 ? "All creators are booked" : view.slotsFilled ? "Filling the last spots" : "Choosing creators";
  return (
    <div className="wrap page">
      <div className="page-head">
        <div>
          <h1 className="title">{title}</h1>
          <p className="lead" role="status">{view.slotsFilled} of {view.slotsTotal} creators are booked.</p>
        </div>
        <dl className="money num">
          {view.capCents !== null && <div><dt>Budget</dt><dd>{formatCents(view.capCents)}</dd></div>}
          <div><dt>{open === 0 ? "Total price" : "Current total"}</dt><dd className={over ? "alert" : undefined}>{formatCents(view.totalCents)}</dd></div>
        </dl>
      </div>
      <section className="next" aria-labelledby="asks">
        <h2 id="asks">{asks.length ? `${view.brand} needs to answer` : `Nothing needed from ${view.brand}`}</h2>
        {asks.length
          ? <ul className="num">{asks.map((w) => <li key={w}>{w}</li>)}</ul>
          : <p>{open === 0 ? "Every video has a creator." : "The creator team is working on it. This page updates by itself."}</p>}
      </section>
      <div className="pair">
        <section aria-labelledby="creators">
          <h2 id="creators">Videos and creators</h2>
          <ul className="spots">
            {view.booked.map((b, i) => (
              <li key={i}><Avatar name={b.name} /><span><b>{b.name}</b><span className="soft">{b.deliverable}, posts {shortDate(b.postDate)}</span></span></li>
            ))}
            {Array.from({ length: open }, (_, i) => <li key={`open-${i}`}><Avatar /><span><b>Open spot</b><span className="soft">The creator team is filling it</span></span></li>)}
          </ul>
        </section>
        <div>
          {view.risks.length > 0 && (
            <section aria-labelledby="risks">
              <h2 id="risks">Risks</h2>
              <ul className="lines num">{view.risks.map((r) => <li key={r}>{r}</li>)}</ul>
            </section>
          )}
          <section aria-labelledby="changes">
            <h2 id="changes">What changed</h2>
            {view.changes.length ? <ul className="lines num">{view.changes.map((c, i) => <li key={i}>{c}</li>)}</ul> : <p className="soft">Nothing yet. Updates show here as creators reply.</p>}
          </section>
          <p className="soft private">The brand team sees one total. Creator fees, messages and notes stay with the creator team.</p>
        </div>
      </div>
      {problem && <div className="notice"><p className="alert" role="alert">{problem}</p></div>}
    </div>
  );
}
