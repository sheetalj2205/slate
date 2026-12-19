"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { CampaignView, CrmResponse } from "@/contracts";
import { formatCents } from "@/lib/money";
import { api, ApiProblem, messageOf } from "./api";
import { PLATFORM, shortDate } from "./format";

export function CrmScreen() {
  const router = useRouter();
  const [crm, setCrm] = useState<CrmResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    api<CrmResponse>("/api/crm").then(setCrm, (e) => setProblem(messageOf(e)));
  }, []);

  async function optimize(crmDealId: string) {
    setBusy(crmDealId);
    setProblem(null);
    const load = () => api<CampaignView>("/api/campaigns/import", "POST", { crmDealId });
    try {
      const campaign = await load().catch(async (e) => {
        // First visit: there is no demo session yet, so make one and try again.
        if (!(e instanceof ApiProblem) || e.status !== 401) throw e;
        await api("/api/session/reset", "POST", { start: "crm" });
        return load();
      });
      router.push(`/campaigns/${campaign.id}`);
    } catch (e) {
      setProblem(messageOf(e));
      setBusy(null);
    }
  }

  async function startOver() {
    setBusy("reset");
    setProblem(null);
    try {
      await api("/api/session/reset", "POST", { start: "crm" });
      setCrm(await api<CrmResponse>("/api/crm"));
    } catch (e) {
      setProblem(messageOf(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <p className="pretend">{crm?.notice ?? "Pretend CRM for the demo. Everything here is made up."}</p>
      <h1>Agreed deals</h1>
      <p className="lead">The brand has said yes. Now book the creators.</p>
      {problem && <p className="card alert" role="alert">{problem}</p>}
      {!crm && !problem && <p className="card">Loading deals...</p>}
      {crm?.deals.map((deal) => {
        const roster = crm.creators.filter((c) => deal.creatorIds.includes(c.id));
        return (
          <section className="card" key={deal.id} aria-labelledby={deal.id}>
            <p className="soft">{deal.stage}</p>
            <h2 id={deal.id}>{deal.name}</h2>
            <dl className="rows">
              <div><dt>Brand</dt><dd>{deal.brand}</dd></div>
              {deal.deliverables.map((d) => (
                <div key={d.platform + d.deliverable}><dt>{PLATFORM[d.platform]} videos</dt><dd>{d.count}</dd></div>
              ))}
              <div><dt>Budget</dt><dd>{deal.capCents == null ? "Not set" : formatCents(deal.capCents)}{deal.capConfirmed ? "" : " (estimate)"}</dd></div>
              <div><dt>Deadline</dt><dd>{shortDate(deal.deadline)}</dd></div>
            </dl>
            <details>
              <summary>{roster.length} creators on file</summary>
              <dl className="rows">
                {roster.map((c) => (
                  <div key={c.id}>
                    <dt>{c.name} <span className="soft">{c.platforms.map((p) => PLATFORM[p]).join(", ")}</span></dt>
                    <dd>{c.rateCents == null ? "No rate yet" : formatCents(c.rateCents)}</dd>
                  </div>
                ))}
              </dl>
            </details>
            <button className="go wide" disabled={busy !== null} onClick={() => optimize(deal.id)}>
              {busy === deal.id ? "Opening..." : deal.importedCampaignId ? "Open in Slate" : "Optimize with Slate"}
            </button>
          </section>
        );
      })}
      {(problem || crm?.deals.some((d) => d.importedCampaignId)) && (
        <div className="acts">
          <button className="small" disabled={busy !== null} onClick={startOver}>{busy === "reset" ? "Starting over..." : "Start the demo over"}</button>
          <p className="soft">This clears every offer and reply in your demo.</p>
        </div>
      )}
    </>
  );
}
