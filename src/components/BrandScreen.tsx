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
      <div className="slate">
        <div className="wrap">
          <h1>Nothing to show the brand yet</h1>
          <p className="lead">This page appears once every creator is booked and the manager approves it.</p>
        </div>
      </div>
    );
  }
  return (
    <>
      <div className="slate">
        <div className="wrap">
          {view.stale && (
            <p className="outdated" role="status"><b>Out of date</b> Something changed after this was approved. Please wait for the new version.</p>
          )}
          <div className="headline">
            <div>
              <p className="label">Approved {new Date(view.generatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</p>
              <h1 className="title">{view.campaignName}</h1>
            </div>
            <dl className="facts num">
              <div><dt className="label">Total price</dt><dd>{formatCents(view.totalPrice.amountCents)}</dd></div>
            </dl>
          </div>
        </div>
      </div>
      <div className="wrap below">
        <h2>{view.stale ? "Creators in this version" : "Your creators"}</h2>
        <ul className="cast">
          {view.creators.map((c) => (
            <li key={c.handle}>
              <div>
                <h3>{c.name}</h3>
                <p className="soft">{c.handle} on {PLATFORM[c.platform]}</p>
              </div>
              <p>{c.bio}</p>
              <dl>
                <div><dt className="soft">Video</dt><dd>{c.deliverable}</dd></div>
                <div><dt className="soft">Posts on</dt><dd>{shortDate(c.postDate)}</dd></div>
                <div><dt className="soft">Reuse</dt><dd>{c.rights}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
        {problem && <div className="notice"><p className="alert" role="alert">{problem}</p></div>}
      </div>
    </>
  );
}
