"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { BrandTeamView, CrmResponse } from "@/contracts";
import { api, messageOf } from "./api";
import { budgetText, isFilled, spotsOf, stageMark } from "./dealPlan";
import { shortDate } from "./format";
import { Chevron, Tick } from "./Icons";

export function StageName({ deal }: { deal: { stage: string } }) {
  const mark = stageMark(deal);
  return <span className="stage">{mark === "finished" ? <Tick /> : <i className={`dot ${mark}`} aria-hidden="true" />}{deal.stage}</span>;
}

type Deal = CrmResponse["deals"][number];
type Sort = "active" | "deadline" | "budget" | "spots" | "name";
const SORTS: Record<Sort, string> = { active: "Active deals first", deadline: "Deadline, soonest first", budget: "Budget, largest first", spots: "Spots to fill, most first", name: "Deal name, A to Z" };

export function CrmScreen() {
  const [crm, setCrm] = useState<CrmResponse | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** Spots still open in deals that are already in Slate. Until this arrives, the list shows what the brand asked for. */
  const [open, setOpen] = useState<Record<string, number>>({});
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  const [sort, setSort] = useState<Sort>("active");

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

  const spotsLeft = (d: Deal) => (isFilled(d) ? 0 : open[d.id] ?? spotsOf(d).length);
  const stages = useMemo(() => [...new Set(crm?.deals.map((d) => d.stage) ?? [])], [crm]);
  const q = query.trim().toLowerCase();
  const shown = (crm?.deals ?? [])
    .filter((d) => (!stage || d.stage === stage) && (!q || [d.name, d.brand, d.category ?? "", d.id].some((t) => t.toLowerCase().includes(q))))
    .sort((a, b) => {
      if (sort === "active") return 0; // the CRM's own order: work in progress first
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "budget") return (b.capCents ?? 0) - (a.capCents ?? 0);
      if (sort === "spots") return spotsLeft(b) - spotsLeft(a);
      return (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999");
    });
  const filtered = !!q || !!stage;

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
          <div className="deal-tools" role="search">
            <label className="deal-search">
              <span className="hidden">Search deals</span>
              <input type="search" placeholder="Search by deal, brand or category" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <label>
              <span className="soft">Stage</span>
              <select value={stage} onChange={(e) => setStage(e.target.value)}>
                <option value="">All stages</option>
                {stages.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label>
              <span className="soft">Sort</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                {(Object.keys(SORTS) as Sort[]).map((k) => <option key={k} value={k}>{SORTS[k]}</option>)}
              </select>
            </label>
          </div>
          <p className="deal-count soft" role="status">
            {filtered ? `${shown.length} of ${crm.deals.length} deals` : `${crm.deals.length} deals`}
            {filtered && <button className="link" onClick={() => { setQuery(""); setStage(""); }}>Clear</button>}
          </p>
          {shown.length > 0 && <div className="deal-head" aria-hidden="true"><span>Deal</span><span>Stage</span><span>Budget</span><span>Deadline</span><span>Spots to fill</span></div>}
          <ul>
            {shown.map((d) => {
              const spots = spotsLeft(d);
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
          {shown.length === 0 && (
            <div className="empty deal-none">
              <p>No deals match{q ? ` "${query.trim()}"` : ""}{stage ? ` in ${stage}` : ""}.</p>
              <button onClick={() => { setQuery(""); setStage(""); }}>Show all deals</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
