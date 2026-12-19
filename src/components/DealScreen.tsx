"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { CampaignView, CrmResponse } from "@/contracts";
import { formatCents } from "@/lib/money";
import { api, ApiProblem, messageOf } from "./api";
import { StageName } from "./CrmScreen";
import { budgetText, isAgreed, isFilled, keyTerms, spotsOf, whyNot } from "./dealPlan";
import { shortDate } from "./format";
import { Avatar, BackArrow } from "./Icons";
import { numberWord } from "./replyPlan";
import { Waiting } from "./Waiting";

type Data = { deal: CrmResponse["deals"][number] | null; campaign: CampaignView | null };

async function fetchDeal(dealId: string): Promise<Data> {
  const crm = await api<CrmResponse>("/api/crm");
  const deal = crm.deals.find((d) => d.id === dealId) ?? null;
  return { deal, campaign: deal?.importedCampaignId ? await api<CampaignView>(`/api/campaigns/${deal.importedCampaignId}`) : null };
}

/** One deal in the CRM. Creators show here only once they are booked: picking them is Slate's job. */
export function DealScreen({ dealId }: { dealId: string }) {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(() => fetchDeal(dealId).then(setData, (e) => setProblem(messageOf(e))), [dealId]);
  useEffect(() => {
    void load();
    // Next keeps this page alive after you leave it, so coming back must not find the button still "Opening...".
    return () => setBusy(false);
  }, [load]);

  if (!data) return <Waiting problem={problem} what="the deal" />;
  const { deal, campaign } = data;
  const back = <Link className="back" href="/"><BackArrow /> All deals</Link>;
  if (!deal) {
    return (
      <div className="wrap page">
        {back}
        <h1 className="title">We can&rsquo;t find this deal</h1>
        <p className="lead">It may have been removed. Pick another one from the list.</p>
      </div>
    );
  }

  async function optimize() {
    setBusy(true);
    setProblem(null);
    const start = () => api<CampaignView>("/api/campaigns/import", "POST", { crmDealId: dealId });
    try {
      const started = await start().catch(async (e) => {
        // First visit: there is no session yet, so make one and try again.
        if (!(e instanceof ApiProblem) || e.status !== 401) throw e;
        await api("/api/session/reset", "POST", { start: "crm" });
        return start();
      });
      router.push(`/campaigns/${started.id}`);
    } catch (e) {
      setProblem(messageOf(e));
      setBusy(false);
    }
  }

  const spots = campaign
    ? campaign.slots.map((s) => {
        const offer = campaign.offers.find((o) => o.id === s.bookedOfferId);
        return { key: s.id, work: s.deliverable.replace(/^1 /, ""), postDate: offer?.terms.postDate ?? s.postDate, name: offer?.creatorName, feeCents: offer?.feeCents };
      })
    : spotsOf(deal).map((s) => ({ ...s, name: undefined, feeCents: undefined }));
  const open = isFilled(deal) ? 0 : spots.filter((s) => !s.name).length;
  const booked = spots.length - open;
  const reason = whyNot(deal);
  const creators = spots.length === 1 ? "creator" : `${spots.length} creators`;

  return (
    <div className="wrap page deal">
      {back}
      <p className="soft deal-brand">{deal.brand}</p>
      <h1 className="title">{deal.name}</h1>
      <dl className="facts num">
        <div><dt>Stage</dt><dd><StageName deal={deal} /></dd></div>
        <div><dt>{deal.capConfirmed || deal.capCents === null ? "Budget" : "Budget (estimate)"}</dt><dd>{campaign?.money.capCents != null ? formatCents(campaign.money.capCents) : budgetText(deal)}</dd></div>
        <div><dt>Deadline</dt><dd>{shortDate(deal.deadline)}</dd></div>
        <div><dt>Spots to fill</dt><dd>{open === 0 ? "All filled" : open}</dd></div>
      </dl>

      <div className="two">
        <div className="next">
          {isAgreed(deal) ? (
            <>
              <h2>{!campaign ? "Ready to pick creators" : open === 0 ? `${spots.length === 1 ? "The creator is" : `All ${spots.length} creators are`} booked` : booked ? `${booked} of ${spots.length} creators booked` : "Already in Slate"}</h2>
              <p>{!campaign ? `Slate checks your roster and picks the best ${creators} for this brief and budget.` : open === 0 ? "See their terms and messages in Slate." : "Pick up where you left off."}</p>
              <button className="go" disabled={busy} onClick={optimize}>{busy ? "Opening..." : campaign ? "Open in Slate" : "Optimize with Slate"}</button>
              {problem && <p className="alert" role="alert">{problem}</p>}
            </>
          ) : (
            <>
              <h2>{isFilled(deal) ? "Nothing left to do" : "Not ready to pick creators yet"}</h2>
              <p className="soft">{reason}</p>
            </>
          )}
        </div>
        <div className="about">
          <section aria-labelledby="brief">
            <h2 id="brief">Brief</h2>
            <p className="brief">{deal.notes || "No brief added yet."}</p>
          </section>
          <section aria-labelledby="videos">
            <h2 id="videos">Videos and creators</h2>
            <p className="soft">{open === 0 ? "Every spot is filled." : booked ? `${numberWord(booked)[0].toUpperCase()}${numberWord(booked).slice(1)} booked, ${numberWord(open)} open.` : campaign ? "Nobody is booked yet." : "No creators picked yet."}</p>
            <ul className="spots">
              {spots.map((s) => (
                <li key={s.key}>
                  <Avatar name={s.name} />
                  <span><b>{s.name ?? (open === 0 ? s.work : "Open spot")}</b><span className="soft">{s.name || open > 0 ? `${s.work}, ` : ""}{s.postDate ? `${s.name || open > 0 ? "post" : "Post"} on ${shortDate(s.postDate)}` : s.name || open > 0 ? "post date not set" : "Post date not set"}</span></span>
                  {s.feeCents !== undefined && <span className="num right"><b>{formatCents(s.feeCents)}</b><span className="soft">Booked</span></span>}
                </li>
              ))}
            </ul>
          </section>
        </div>
        <section className="key-terms" aria-labelledby="terms">
          <h2 id="terms">Key terms</h2>
          <dl className="rows">{keyTerms(deal).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </section>
      </div>
    </div>
  );
}
