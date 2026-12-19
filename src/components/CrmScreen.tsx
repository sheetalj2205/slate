"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { BrandTeamView, CrmResponse } from "@/contracts";
import { api, messageOf } from "./api";
import { budgetText, isFilled, spotsOf, stageMark } from "./dealPlan";
import { shortDate } from "./format";
import { Chevron, Tick } from "./Icons";

export function StageName({ deal }: { deal: { stage: string } }) {
  const mark = stageMark(deal);
  return <span className="stage">{mark === "finished" ? <Tick /> : <i className={`dot ${mark}`} aria-hidden="true" />}{deal.stage}</span>;
}

export function CrmScreen() {
  const [crm, setCrm] = useState<CrmResponse | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** Spots still open in deals that are already in Slate. Until this arrives, the list shows what the brand asked for. */
  const [open, setOpen] = useState<Record<string, number>>({});

  useEffect(() => {
    let live = true;
    api<CrmResponse>("/api/crm").then((r) => {
      if (!live) return;
      setCrm(r);
      for (const d of r.deals) {
        if (!d.importedCampaignId) continue;
        api<BrandTeamView>(`/api/campaigns/${d.importedCampaignId}/brand-team`).then(
          (v) => { if (live) setOpen((now) => ({ ...now, [d.id]: v.slotsTotal - v.slotsFilled })); },
          () => {},
        );
      }
    }, (e) => { if (live) setProblem(messageOf(e)); });
    return () => { live = false; };
  }, []);

  return (
    <div className="wrap page">
      <h1 className="title">All deals</h1>
      <p className="lead">Open a deal to see its details.</p>
      {problem && (
        <div className="empty">
          <p className="alert" role="alert">{problem}</p>
          <button onClick={() => window.location.reload()}>Try again</button>
        </div>
      )}
      {!crm && !problem && (
        <>
          <p className="hidden" role="status">Loading deals...</p>
          <div className="deals outline" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <div className="deal-row" key={i}><i className="line" /></div>)}</div>
        </>
      )}
      {crm?.deals.length === 0 && <p className="empty">No deals yet. New deals show up here.</p>}
      {crm && crm.deals.length > 0 && (
        <div className="deals">
          <div className="deal-head" aria-hidden="true"><span>Deal</span><span>Stage</span><span>Budget</span><span>Deadline</span><span>Spots to fill</span></div>
          <ul>
            {crm.deals.map((d) => {
              const spots = isFilled(d) ? 0 : open[d.id] ?? spotsOf(d).length;
              const budget = budgetText(d);
              return (
                <li key={d.id}>
                  <Link className="deal-row" href={`/deals/${encodeURIComponent(d.id)}`}>
                    <span className="deal-name"><b>{d.name}</b><span className="soft">{d.brand}</span></span>
                    <StageName deal={d} />
                    <span className="num"><span className="cell-name">Budget </span>{budget}</span>
                    <span><span className="cell-name">Deadline </span>{shortDate(d.deadline)}</span>
                    <span><span className="cell-name">Spots to fill </span>{spots === 0 ? "All filled" : spots}</span>
                    <Chevron />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
