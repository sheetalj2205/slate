"use client";

import type { BrandTeamView } from "@/contracts";
import { formatCents } from "@/lib/money";
import { shortDate } from "./format";
import { usePolled } from "./usePolled";
import { Waiting } from "./Waiting";

/** Reads only its own route, which never carries a creator's fee, message or note. */
export function BrandTeamScreen({ id }: { id: string }) {
  const { data: view, problem } = usePolled<BrandTeamView>(`/api/campaigns/${id}/brand-team`);
  if (!view) return <Waiting problem={problem} what="the brand team view" />;

  const open = view.slotsTotal - view.slotsFilled;
  const over = view.capCents !== null && view.totalCents > view.capCents;
  return (
    <>
      <div className="slate">
        <div className="wrap">
          <div className="headline">
            <div>
              <p className="label">{view.brand}</p>
              <h1 className="title">{view.campaign}</h1>
              <p className="lead" role="status">{view.status}</p>
            </div>
            <dl className="facts num">
              <div><dt className="label">{open === 0 ? "Total price" : "Current total"}</dt><dd className={over ? "alert" : undefined}>{formatCents(view.totalCents)}</dd></div>
              {view.capCents !== null && <div><dt className="label">Budget</dt><dd>{formatCents(view.capCents)}</dd></div>}
            </dl>
          </div>
          {/* Every spot has the same width here. On the creator team's board the width is the fee. */}
          <ul className="spots even" aria-label={`${view.slotsFilled} of ${view.slotsTotal} spots booked`}>
            {view.booked.map((b, i) => (
              <li className="filled" key={i}><b>{b.name}</b> {b.deliverable}<span className="label">Posts {shortDate(b.postDate)}</span></li>
            ))}
            {Array.from({ length: open }, (_, i) => <li className="open" key={`open-${i}`}><b>Open spot</b></li>)}
          </ul>
          <section className="asks" aria-labelledby="asks">
            <h2 id="asks">Waiting on {view.brand}</h2>
            {view.waitingOnBrand.length ? <ul className="num">{view.waitingOnBrand.map((w) => <li key={w}>{w}</li>)}</ul> : <p className="soft">Nothing right now.</p>}
          </section>
        </div>
      </div>
      <div className="wrap below">
        <div className="pair">
          <section aria-labelledby="changes">
            <h2 id="changes">What changed</h2>
            {view.changes.length ? <ul className="num">{view.changes.map((c, i) => <li key={i}>{c}</li>)}</ul> : <p className="soft">Nothing yet. Updates show here as creators reply.</p>}
          </section>
          <section aria-labelledby="risks">
            <h2 id="risks">Risks</h2>
            {view.risks.length ? <ul className="num">{view.risks.map((r) => <li key={r}>{r}</li>)}</ul> : <p className="soft">None right now.</p>}
          </section>
        </div>
        <p className="soft private">You see one total. Creator fees, messages and notes stay with the creator team.</p>
        {problem && <div className="notice"><p className="alert" role="alert">{problem}</p></div>}
      </div>
    </>
  );
}
