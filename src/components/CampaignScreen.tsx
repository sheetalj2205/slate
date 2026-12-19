"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CampaignView, LineupResponse, OfferView } from "@/contracts";
import { formatCents } from "@/lib/money";
import { api, messageOf } from "./api";
import { planCampaign, type Person } from "./campaignPlan";
import { PLATFORM, shortDate } from "./format";

type Data = { campaign: CampaignView; lineup: LineupResponse };

const FACTOR = { audience: "Audience", relevant_work: "Past work", format: "Video style", preferences: "What they like" };
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function fetchData(id: string): Promise<Data> {
  const [campaign, lineup] = await Promise.all([
    api<CampaignView>(`/api/campaigns/${id}`),
    api<LineupResponse>(`/api/campaigns/${id}/lineup`, "POST"),
  ]);
  return { campaign, lineup };
}

export function CampaignScreen({ id }: { id: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const working = useRef(false);

  const reload = useCallback(async () => setData(await fetchData(id)), [id]);

  useEffect(() => {
    fetchData(id).then(setData, (e) => setProblem(messageOf(e)));
  }, [id]);

  /** Runs one change at a time, then always shows the server's latest state. */
  async function change(work: () => Promise<string>) {
    // A ref, because a fast double-click lands before the buttons are drawn as disabled.
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setProblem(null);
    setDone("");
    let failed: string | null = null;
    try {
      setDone(await work());
    } catch (e) {
      failed = messageOf(e);
    }
    try {
      await reload();
    } catch (e) {
      failed ??= messageOf(e);
    }
    setProblem(failed);
    setBusy(false);
    working.current = false;
  }

  if (!data) {
    return problem ? (
      <div className="card">
        <p className="alert" role="alert">{problem}</p>
        <p><Link href="/">Back to all deals</Link></p>
      </div>
    ) : (
      <p>Loading the campaign...</p>
    );
  }

  const { campaign, lineup } = data;
  const { picks, backups, others, toInvite } = planCampaign(campaign, lineup);
  const { capCents, capConfirmed, fixedCostsCents } = campaign.money;
  const shown = lineup.best ?? lineup.gap?.lineup ?? null;
  const total = shown?.totalCents ?? null;
  const over = total !== null && capCents !== null && total > capCents;
  const missing = campaign.brief.missing;
  const invited = campaign.offers.some((o) => o.status !== "draft");
  const canSend = !!lineup.best && missing.length === 0 && capConfirmed;

  const setPinned = (p: Person, pinned: boolean) =>
    change(async () => {
      await api(`/api/campaigns/${id}`, "PATCH", {
        pinCreatorIds: pinned ? [...campaign.pinnedCreatorIds, p.id] : campaign.pinnedCreatorIds.filter((x) => x !== p.id),
      });
      return pinned ? `${p.card.name} is pinned. Slate keeps pinned creators in the lineup.` : `${p.card.name} is no longer pinned.`;
    });

  const setExcluded = (p: Person, excluded: boolean) =>
    change(async () => {
      await api(`/api/campaigns/${id}`, "PATCH", {
        excludeCreatorIds: excluded ? [...campaign.excludedCreatorIds, p.id] : campaign.excludedCreatorIds.filter((x) => x !== p.id),
        pinCreatorIds: campaign.pinnedCreatorIds.filter((x) => x !== p.id),
      });
      return excluded ? `${p.card.name} is left out.` : `${p.card.name} can be picked again.`;
    });

  const sendInvites = () =>
    change(async () => {
      let sent = 0;
      for (const p of toInvite) {
        try {
          // A draft is left behind if an earlier try stopped halfway. Send that one instead of making another.
          const offer = p.offer ?? (await api<OfferView>("/api/offers", "POST", { campaignId: id, creatorId: p.id, slotId: p.slotId }));
          await api(`/api/offers/${offer.id}/approve`, "POST", { eventKey: `invite-${offer.id}`, expectedVersion: offer.version });
          sent++;
        } catch (e) {
          throw new Error(`${count(sent, "invite")} sent. ${p.card.name}'s was not: ${messageOf(e)}`);
        }
      }
      return `${count(sent, "invite")} sent.`;
    });

  const row = (p: Person) => (
    <li key={p.id}>
      <div className="person">
        <h3>
          {p.card.name}
          {p.offer && <span className="tag">{p.offer.statusLabel}</span>}
          {p.pinned && <span className="tag">Pinned</span>}
        </h3>
        <b>{p.feeCents == null ? "No rate yet" : formatCents(p.feeCents)}</b>
      </div>
      <p className="soft">{p.platform ? PLATFORM[p.platform] : "Other platform"}. Fit score {Math.round(p.score.fit * 100)} out of 100.</p>
      {p.score.eligibility.reasons.map((r) => <p className="alert" key={r}>{r}</p>)}
      {p.score.warnings.map((w) => <p key={w}><b>Check:</b> {w}</p>)}
      <details>
        <summary>Why this score for {p.card.name}?</summary>
        <p>{p.card.bio}</p>
        <ul>
          {p.score.reasons.map((r) => (
            <li key={r.factor}><b>{FACTOR[r.factor]}, {Math.round(r.score * 100)} out of 100:</b> {r.reason}</li>
          ))}
        </ul>
      </details>
      <div className="acts">
        {((p.score.eligibility.status !== "blocked" && p.feeCents !== null) || p.pinned) && (
          <button className="small" aria-pressed={p.pinned} aria-label={`Pin ${p.card.name}`} disabled={busy} onClick={() => setPinned(p, !p.pinned)}>
            {p.pinned ? "Pinned" : "Pin"}
          </button>
        )}
        {p.excluded ? (
          <button className="small" aria-label={`Put ${p.card.name} back`} disabled={busy} onClick={() => setExcluded(p, false)}>Put back</button>
        ) : (
          (!p.offer || p.offer.status === "draft") && p.score.eligibility.status !== "blocked" && (
            <button className="small" aria-label={`Leave out ${p.card.name}`} disabled={busy} onClick={() => setExcluded(p, true)}>Leave out</button>
          )
        )}
      </div>
    </li>
  );

  return (
    <>
      <p className="soft">{campaign.brief.brand.value}. Due {shortDate(campaign.brief.deadline.value)}.</p>
      <h1>{campaign.name}</h1>
      <p className="lead">
        {toInvite.length > 0 && !invited
          ? `Invite ${count(toInvite.length, "creator")} for ${count(campaign.slots.length, "spot")}. The extra people are backups.`
          : `${count(campaign.slots.length, "spot")} to fill.`}
      </p>

      <section className="card" aria-labelledby="budget">
        <h2 id="budget">Budget</h2>
        {capCents !== null && total !== null && (
          <>
            <div className={`bar${over ? " over" : ""}`} aria-hidden="true"><i style={{ width: `${Math.min(100, (total / capCents) * 100)}%` }} /></div>
            <p><b>{formatCents(total)} of {formatCents(capCents)}</b>{" "}
              <span className={over ? "alert" : "ok"}>{over ? `${formatCents(total - capCents)} over` : `${formatCents(capCents - total)} left`}</span>
            </p>
            <p className="soft">Creators {formatCents(total - fixedCostsCents)}, other costs {formatCents(fixedCostsCents)}.</p>
          </>
        )}
        {campaign.money.setAsideCents === 0 && <p className="soft">This is a plan. No money is set aside until you book.</p>}
        {!capConfirmed && <p className="alert">The budget is not confirmed yet.</p>}
        {lineup.gap && <p className="alert">{lineup.gap.explanation}</p>}
        {lineup.solverStatus === "no_result" && <p className="alert">No result found in time. Reload to try again.</p>}
        {missing.length > 0 && <p className="alert">Still missing from the deal: {missing.join(", ")}.</p>}
      </section>

      {picks.length > 0 && (
        <section className="card" aria-labelledby="picks">
          <h2 id="picks">Best {picks.length}</h2>
          <ul className="people">{picks.map(row)}</ul>
        </section>
      )}
      {backups.length > 0 && (
        <section className="card" aria-labelledby="backups">
          <h2 id="backups">Backups</h2>
          <p className="soft">Invited too, in case someone says no.</p>
          <ul className="people">{backups.map(row)}</ul>
        </section>
      )}

      <section className="card" aria-labelledby="send">
        <h2 id="send">{toInvite.length ? "Ready to invite?" : "Invites"}</h2>
        {toInvite.length > 0 ? (
          <>
            <p>{toInvite.map((p) => p.card.name).join(", ")}</p>
            <p className="say">Every invite says: &ldquo;The manager makes the final choice. You are booked only when you get a booking message.&rdquo;</p>
            <button className="go wide" disabled={busy || !canSend} onClick={sendInvites}>
              {busy ? "Working..." : `Send ${count(toInvite.length, "invite")}`}
            </button>
            <p className="soft">Nothing goes out until you press send. In this demo, messages stay inside Slate.</p>
          </>
        ) : (
          <p>{invited ? "Everyone on this list has an offer. Waiting for replies." : "There is nobody to invite."}</p>
        )}
      </section>

      {others.length > 0 && (
        <section className="card" aria-labelledby="others">
          <h2 id="others">Not in this lineup</h2>
          <ul className="people">{others.map(row)}</ul>
        </section>
      )}

      <div className="notice">
        <p role="status" className="ok">{done}</p>
        {problem && <p role="alert" className="alert">{problem}</p>}
      </div>
    </>
  );
}
