"use client";

import type { BrandTeamView, BrandView } from "@/contracts";
import { formatCents } from "@/lib/money";
import { PLATFORM, shortDate } from "./format";
import { usePolled } from "./usePolled";
import { Waiting } from "./Waiting";

/** What the brand gets: the last version the manager approved, and nothing newer. */
export function BrandScreen({ id }: { id: string }) {
  const { data: view, problem } = usePolled<BrandView | null>(`/api/campaigns/${id}/export`);
  if (view === undefined) return <Waiting problem={problem} what="the brand's page" />;
  if (view === null) return <BrandPreview id={id} />;
  return (
    <div className="wrap page">
      {view.stale && <p className="outdated" role="status"><b>Out of date.</b> Something changed after this was shared. Please wait for the new version.</p>}
      <div className="page-head">
        <div>
          <h1 className="title">{view.campaignName}</h1>
          <p className="lead">This is the page the brand sees. Shared {new Date(view.generatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}.</p>
        </div>
        <dl className="money num"><div><dt>Total price</dt><dd>{formatCents(view.totalPrice.amountCents)}</dd></div></dl>
      </div>
      <h2>{view.stale ? "Creators in this version" : "Your creators"}</h2>
      <ul className="cast">
        {view.creators.map((c) => (
          <li key={c.handle}>
            <div>
              <h3>{c.name}</h3>
              <p className="soft">{c.handle} on {PLATFORM[c.platform]}</p>
            </div>
            <p>{c.bio}</p>
            <dl className="rows">
              <div><dt>Video</dt><dd>{c.deliverable}</dd></div>
              <div><dt>Posts on</dt><dd>{shortDate(c.postDate)}</dd></div>
              <div><dt>Reuse</dt><dd>{c.rights}</dd></div>
            </dl>
          </li>
        ))}
      </ul>
      {problem && <div className="notice"><p className="alert" role="alert">{problem}</p></div>}
    </div>
  );
}

/**
 * Before anything is shared: what still has to happen, and a greyed preview of the page so far.
 * Built from the brand team's view, which never holds a creator's fee or message.
 */
function BrandPreview({ id }: { id: string }) {
  const { data: team } = usePolled<BrandTeamView>(`/api/campaigns/${id}/brand-team`);
  const booked = team?.booked ?? [];
  const total = team?.slotsTotal ?? 0;
  const allBooked = !!team && team.slotsFilled >= total && total > 0;
  return (
    <div className="wrap page">
      <h1 className="title">Nothing shared with the brand yet</h1>
      <p className="lead">The brand sees this page once you share the plan with them.</p>
      {team && (
        <>
          <ol className="to-share">
            <li className={allBooked ? "done" : "now"}>Book every creator <span className="soft">{team.slotsFilled} of {total} booked</span></li>
            <li className={allBooked ? "now" : ""}>Share the plan with the brand from the creator team page</li>
          </ol>
          <section className="brand-preview" aria-labelledby="preview">
            <div className="between">
              <h2 id="preview">Preview so far</h2>
              <span className="soft">Total price {formatCents(team.totalCents)}</span>
            </div>
            <ul className="cast">
              {booked.map((c) => (
                <li key={c.name}>
                  <div><h3>{c.name}</h3></div>
                  <dl className="rows">
                    <div><dt>Video</dt><dd>{c.deliverable}</dd></div>
                    <div><dt>Posts on</dt><dd>{shortDate(c.postDate)}</dd></div>
                  </dl>
                </li>
              ))}
              {Array.from({ length: Math.max(0, total - booked.length) }, (_, i) => (
                <li key={`open-${i}`} className="open-spot"><div><h3>Open spot</h3><p className="soft">Filled when a creator is booked</p></div></li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
