"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { CampaignView, CrmResponse } from "@/contracts";
import { formatCents } from "@/lib/money";
import { api, ApiProblem, messageOf } from "./api";
import { PLATFORM, shortDate } from "./format";
import { BoardOutline } from "./Waiting";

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

  const roster = crm?.creators.filter((c) => crm.deals.some((d) => d.creatorIds.includes(c.id))) ?? [];

  return (
    <>
      <div className="slate">
        <div className="wrap">
          <p className="pretend label">{crm?.notice ?? "Pretend CRM for the demo. Everything here is made up."}</p>
          <h1>Agreed deals</h1>
          <p className="lead">The brand has said yes. Now book the creators.</p>
          {problem && <p className="alert" role="alert">{problem}</p>}
          {!crm && !problem && <div className="deal"><p className="hidden" role="status">Loading deals...</p><BoardOutline /></div>}
          {!crm && problem && <div className="acts retry"><button onClick={() => window.location.reload()}>Try again</button></div>}
          {crm?.deals.length === 0 && <p className="empty">No agreed deals yet. A deal shows up here once the brand says yes.</p>}
          {crm?.deals.map((deal) => (
            <section className="deal" key={deal.id} aria-labelledby={deal.id}>
              <div className="headline">
                <div>
                  <p className="label">{deal.brand}, {deal.stage.toLowerCase()}</p>
                  <h2 className="title" id={deal.id}>{deal.name}</h2>
                </div>
                <dl className="facts">
                  <div><dt className="label">{deal.capConfirmed ? "Budget" : "Budget (estimate)"}</dt><dd>{deal.capCents == null ? "Not set" : formatCents(deal.capCents)}</dd></div>
                  <div><dt className="label">Deadline</dt><dd>{shortDate(deal.deadline)}</dd></div>
                </dl>
              </div>
              <ul className="spots" aria-label="Videos to book">
                {deal.deliverables.flatMap((d) =>
                  Array.from({ length: d.count }, (_, i) => (
                    <li className="open" key={`${d.platform}-${d.deliverable}-${i}`}><b>{PLATFORM[d.platform]}</b> <span className="label">Open spot</span></li>
                  )),
                )}
              </ul>
              <button className="go" disabled={busy !== null} onClick={() => optimize(deal.id)}>
                {busy === deal.id ? "Opening..." : deal.importedCampaignId ? "Open in Slate" : "Optimize with Slate"}
              </button>
            </section>
          ))}
        </div>
      </div>

      {(crm || problem) && (
        <div className="wrap below file">
          <div>
            {crm && (
              <>
                <h2 id="roster">Creators on file</h2>
                <p className="soft">{roster.length} people you already work with.</p>
              </>
            )}
            {(problem || crm?.deals.some((d) => d.importedCampaignId)) && (
              <>
                <button className="small" disabled={busy !== null} onClick={startOver}>{busy === "reset" ? "Starting over..." : "Start the demo over"}</button>
                <p className="soft">This clears every offer and reply in your demo.</p>
              </>
            )}
          </div>
          {crm && (
            <div>
              <table aria-labelledby="roster">
                <thead><tr className="label"><th scope="col">Name</th><th scope="col">Posts on</th><th scope="col">Rate</th></tr></thead>
                <tbody>
                  {roster.map((c) => (
                    <tr key={c.id}>
                      <th scope="row">{c.name}</th>
                      <td>{c.platforms.map((p) => PLATFORM[p]).join(", ")}</td>
                      <td className="num">{c.rateCents == null ? "No rate yet" : formatCents(c.rateCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </>
  );
}
