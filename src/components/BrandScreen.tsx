"use client";

import type { BrandView } from "@/contracts";
import { formatCents } from "@/lib/money";
import { PLATFORM, shortDate } from "./format";
import { usePolled } from "./usePolled";
import { Waiting } from "./Waiting";

/** What the brand gets: the last version the manager approved, and nothing newer. */
export function BrandScreen({ id }: { id: string }) {
  const { data: view, problem } = usePolled<BrandView | null>(`/api/campaigns/${id}/export`);
  if (view === undefined) return <Waiting problem={problem} what="the brand's page" />;
  if (view === null) {
    return (
      <div className="wrap page">
        <h1 className="title">Nothing to show the brand yet</h1>
        <p className="lead">This page fills in once every creator is booked and you share the plan with the brand.</p>
      </div>
    );
  }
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
