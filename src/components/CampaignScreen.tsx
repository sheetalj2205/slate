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
    return (
      <div className="slate">
        <div className="wrap">
          {problem ? (
            <>
              <p className="alert" role="alert">{problem}</p>
              <p><Link href="/">Back to all deals</Link></p>
            </>
          ) : (
            <p>Loading the campaign...</p>
          )}
        </div>
      </div>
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

  const row = (p: Person) => {
    const fit = Math.round(p.score.fit * 100);
    return (
      <li key={p.id}>
        <div className="person">
          <div>
            <h3>
              {p.card.name}
              {p.offer && <span className="tag label">{p.offer.statusLabel}</span>}
            </h3>
            <p className="label">{p.platform ? PLATFORM[p.platform] : "Other platform"}</p>
          </div>
          <div className="fit label">
            Fit {fit} of 100
            <span className="meter" aria-hidden="true"><i style={{ width: `${fit}%` }} /></span>
          </div>
          <p className="fee num">{p.feeCents == null ? "No rate" : formatCents(p.feeCents)}</p>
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
        </div>
        {p.score.eligibility.reasons.map((r) => <p className="alert note" key={r}>{r}</p>)}
        {p.score.warnings.map((w) => <p className="note" key={w}><b>Check:</b> {w}</p>)}
        <details>
          <summary>Why this score for {p.card.name}?</summary>
          <p>{p.card.bio}</p>
          <dl className="why">
            {p.score.reasons.map((r) => (
              <div key={r.factor}>
                <dt>{FACTOR[r.factor]}</dt>
                <dd className="num">{Math.round(r.score * 100)} of 100</dd>
                <dd>{r.reason}</dd>
              </div>
            ))}
          </dl>
        </details>
      </li>
    );
  };

  const group = (key: string, title: string, people: Person[], note?: string) =>
    people.length > 0 && (
      <section className="group" aria-labelledby={key}>
        <div className="heading">
          <h2 id={key}>{title}</h2>
          {note && <p className="soft">{note}</p>}
        </div>
        <ul className="people">{people.map(row)}</ul>
      </section>
    );

  return (
    <>
      <div className="slate">
        <div className="wrap">
          <div className="headline">
            <div>
              <p className="label">{campaign.brief.brand.value}, due {shortDate(campaign.brief.deadline.value)}</p>
              <h1 className="title">{campaign.name}</h1>
            </div>
            {capCents !== null && (
              <dl className="facts num">
                <div><dt className="label">{total === null ? "Budget" : "This lineup"}</dt><dd>{formatCents(total ?? capCents)}</dd></div>
                {total !== null && (
                  <div><dt className="label">{over ? "Over budget" : "Left"}</dt><dd className={over ? "alert" : undefined}>{formatCents(Math.abs(capCents - total))}</dd></div>
                )}
              </dl>
            )}
          </div>

          {/* One picture of the lineup and the budget: each creator is as wide as their fee. The text around it says the same. */}
          <ul className="spots" aria-hidden="true">
            {shown
              ? shown.picks.map((p) => (
                  <li className={`filled${over ? " over" : ""}`} key={p.slotId} style={{ flexGrow: p.feeCents }}>
                    <b>{p.creatorName}</b> {formatCents(p.feeCents)}
                  </li>
                ))
              : campaign.slots.map((s) => <li className="open" key={s.id}><b>{PLATFORM[s.platform]}</b> <span className="label">Open spot</span></li>)}
            {shown && fixedCostsCents > 0 && <li className="costs" style={{ flexGrow: fixedCostsCents }} />}
            {total !== null && capCents !== null && total < capCents && <li className="left" style={{ flexGrow: capCents - total }} />}
          </ul>
          <div className="under soft num">
            {total !== null && (
              <p>
                <span><i className="key creators" aria-hidden="true" />Creators {formatCents(total - fixedCostsCents)}</span>
                <span><i className="key" aria-hidden="true" />Other costs {formatCents(fixedCostsCents)}</span>
                {capCents !== null && <span>Budget {formatCents(capCents)}</span>}
              </p>
            )}
            {campaign.money.setAsideCents === 0 && <p>This is a plan. No money is set aside until you book.</p>}
          </div>
          {!capConfirmed && <p className="alert">The budget is not confirmed yet.</p>}
          {lineup.gap && <p className="alert">{lineup.gap.explanation}</p>}
          {lineup.solverStatus === "no_result" && <p className="alert">No result found in time. Reload to try again.</p>}
          {missing.length > 0 && <p className="alert">Still missing from the deal: {missing.join(", ")}.</p>}
        </div>
      </div>

      <div className="wrap below">
        <div className="desk">
          {picks.length + backups.length > 0 && (
            <div className="lists">
              {group("picks", `Best ${picks.length}`, picks)}
              {group("backups", "Backups", backups, "Invited too, in case someone says no.")}
            </div>
          )}

          <section className="send" aria-labelledby="send">
            <h2 id="send">{toInvite.length ? "Ready to invite?" : "Invites"}</h2>
            {toInvite.length > 0 ? (
              <>
                <p className="label">{count(toInvite.length, "creator")} for {count(campaign.slots.length, "spot")}</p>
                <ul>
                  {toInvite.map((p) => (
                    <li key={p.id}><span>{p.card.name}</span> <span className="num">{p.feeCents == null ? "No rate" : formatCents(p.feeCents)}</span></li>
                  ))}
                </ul>
                <p className="say">Every invite says: &ldquo;The manager makes the final choice. You are booked only when you get a booking message.&rdquo;</p>
                <button className="go" disabled={busy || !canSend} onClick={sendInvites}>
                  {busy ? "Working..." : `Send ${count(toInvite.length, "invite")}`}
                </button>
                <p className="soft">Nothing goes out until you press send. In this demo, messages stay inside Slate.</p>
              </>
            ) : (
              <p>{invited ? "Everyone on this list has an offer. Waiting for replies." : "There is nobody to invite."}</p>
            )}
          </section>

          {others.length > 0 && <div className="lists">{group("others", "Not in this lineup", others)}</div>}
        </div>

        <div className="notice">
          <p role="status">{done}</p>
          {problem && <p role="alert" className="alert">{problem}</p>}
        </div>
      </div>
    </>
  );
}
