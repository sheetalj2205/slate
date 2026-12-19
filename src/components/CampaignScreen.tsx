"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { BrandView, CampaignView, LineupResponse, OfferView, SaveOptionsResponse } from "@/contracts";
import { formatCents } from "@/lib/money";
import { api, messageOf } from "./api";
import { CampaignBoard } from "./CampaignBoard";
import { planCampaign, type Person } from "./campaignPlan";
import { PLATFORM, shortDate } from "./format";
import { Count, Meter } from "./motion";
import { NoteCards } from "./NoteCards";
import { bookingCheck, listNames, numberWord, previewOption, reviewGroups, waitingLine, type Board } from "./replyPlan";
import { ReviewCard } from "./ReviewCard";
import { openOptions, SaveDeal } from "./SaveDeal";
import { REFRESH_MS } from "./usePolled";
import { Waiting } from "./Waiting";
import { WhatIf, type Trial } from "./WhatIf";
import { canTry, firstToTry, keepPlaces, phonePath } from "./whatIfPlan";

type Data = { campaign: CampaignView; lineup: LineupResponse; save: SaveOptionsResponse; /** The brand page the manager last approved. */ shared: BrandView | null };

const FACTOR = { audience: "Audience", relevant_work: "Past work", format: "Video style", preferences: "What they like" };
/** Where a creator on the board stands, in the same words as the lists below. */
const stateOf = (offer: OfferView | null | undefined) => (!offer || offer.status === "draft" ? "Not invited yet" : offer.statusLabel);
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function fetchData(id: string): Promise<Data & { at: number }> {
  const [campaign, lineup, save, shared] = await Promise.all([
    api<CampaignView>(`/api/campaigns/${id}`),
    api<LineupResponse>(`/api/campaigns/${id}/lineup`, "POST"),
    api<SaveOptionsResponse>(`/api/campaigns/${id}/save-options`),
    api<BrandView | null>(`/api/campaigns/${id}/export`),
  ]);
  return { campaign, lineup, save, shared, at: Date.now() };
}

export function CampaignScreen({ id }: { id: string }) {
  const [data, setData] = useState<(Data & { at: number }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState("");
  /** Who the manager wants to book. Null follows Slate's picks. */
  const [chosenIds, setChosenIds] = useState<string[] | null>(null);
  const [wayId, setWayId] = useState<string | null>(null);
  /** A price being tried in "What if?". Only ever on this screen. */
  const [trial, setTrial] = useState<Trial | null>(null);
  const working = useRef(false);
  const changes = useRef(0);

  const reload = useCallback(async () => setData(await fetchData(id)), [id]);

  useEffect(() => {
    fetchData(id).then(setData, (e) => setProblem(messageOf(e)));
  }, [id]);

  // Replies arrive while the manager is looking. A refresh that started before a change is thrown away.
  useEffect(() => {
    const timer = setInterval(() => {
      if (working.current || document.hidden) return;
      const before = changes.current;
      fetchData(id).then((d) => { if (changes.current === before) setData(d); }, () => {});
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [id]);

  // Long enough to read, then out of the way. Problems stay until the next try.
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(""), 8000);
    return () => clearTimeout(timer);
  }, [done]);

  /** Runs one change at a time, then always shows the server's latest state. */
  async function change(work: () => Promise<string>) {
    // A ref, because a fast double-click lands before the buttons are drawn as disabled.
    if (working.current) return;
    working.current = true;
    changes.current++;
    setBusy(true);
    setTrial(null);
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

  if (!data) return <Waiting problem={problem} what="the campaign" />;

  const { campaign, lineup, save, shared } = data;
  const { picks, backups, others, asked, toInvite } = planCampaign(campaign, lineup);
  const { capCents, capConfirmed, fixedCostsCents } = campaign.money;
  const shown = lineup.best ?? lineup.gap?.lineup ?? null;
  const booked = asked.filter((p) => p.offer!.status === "booked");
  const openSpots = campaign.slots.filter((s) => !s.bookedOfferId).length;
  const allBooked = campaign.slots.length > 0 && openSpots === 0;
  const groups = reviewGroups(campaign);
  const waitingFor = waitingLine(campaign, data.at);

  // Save the deal opens when a booked deal has a gap, or when nobody fits any more.
  const saving = !!save.situation && (booked.length > 0 || !lineup.best);
  const ways = saving ? openOptions(campaign, save) : [];
  const bookWay = ways.find((o) => o.needsYesFrom === null) ?? null;
  const way = ways.find((o) => o.id === wayId) ?? bookWay;

  // What if? is for a plan that is still open. Saving a deal has its own choices.
  const triable = saving || allBooked ? [] : [...new Set([...picks, ...backups, ...asked])].filter(canTry);
  const tried = triable.find((p) => p.id === trial?.creatorId) ?? firstToTry(triable, picks);
  const trialNow = trial && tried?.id === trial.creatorId ? trial : null;
  const answer = trialNow?.result?.best ?? trialNow?.result?.gap?.lineup;
  const onBoard = answer ? keepPlaces(shown, answer) : shown;

  const everyone = [...picks, ...backups, ...others];
  const plan: Board | null = onBoard && {
    picks: onBoard.picks.map((p) => ({
      key: p.creatorId,
      name: p.creatorName,
      feeCents: p.feeCents,
      booked: p.locked,
      about: `${PLATFORM[p.platform]}, fit ${Math.round(p.fit * 100)}`,
      state: stateOf(everyone.find((x) => x.id === p.creatorId)?.offer),
    })),
    totalCents: onBoard.totalCents,
    capCents,
  };
  const board = plan && previewOption(plan, way);
  const total = board?.totalCents ?? null;
  const budget = board?.capCents ?? capCents;
  // The totals roll when the people or the real plan change. Dragging the slider moves them straight away.
  const moment = [board?.picks.map((p) => p.key).join(), way?.id, shown?.totalCents, budget].join(":");
  const over = total !== null && budget !== null && total > budget;

  // Only a yes to the current offer can be booked.
  const ready = asked.filter((p) => p.offer!.status === "said_yes");
  const chosen = ready.filter((p) => (chosenIds ? chosenIds.includes(p.offer!.id) : picks.some((x) => x.id === p.id)));
  const check = bookingCheck(campaign, chosen.map((p) => p.offer!));
  const rest = others.filter((p) => !asked.includes(p));
  const missing = campaign.brief.missing;
  const invited = asked.length > 0;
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

  const book = (people: Person[]) =>
    change(async () => {
      const ids = people.map((p) => p.offer!.id).sort();
      await api(`/api/campaigns/${id}/book`, "POST", { offerIds: ids, eventKey: `book-${ids.join("-")}` });
      setChosenIds(null);
      setWayId(null);
      return `${listNames(people.map((p) => p.card.name))} ${people.length === 1 ? "is" : "are"} booked.`;
    });
  // Slate's own picks for the open spots, all of whom already said yes.
  const bookFromWay = () => book(picks.filter((p) => p.offer && p.offer.status !== "booked"));

  const toggle = (p: Person) => {
    const now = chosen.map((x) => x.offer!.id);
    setChosenIds(now.includes(p.offer!.id) ? now.filter((x) => x !== p.offer!.id) : [...now, p.offer!.id]);
  };

  const approveBrandPage = () =>
    change(async () => {
      await api(`/api/campaigns/${id}/export`, "POST");
      return "The brand's page is ready.";
    });

  const row = (p: Person) => {
    const sent = p.offer && p.offer.status !== "draft" ? p.offer : null;
    const isChosen = chosen.includes(p);
    const gone = sent && ["declined", "withdrawn", "expired"].includes(sent.status);
    const fit = Math.round(p.score.fit * 100);
    const phone = phonePath(campaign, p.offer?.id);
    return (
      <li key={p.id} className={gone ? "gone" : undefined}>
        <div className="person">
          <div>
            <h3>
              {p.card.name}
              {p.offer && <span className="tag label">{p.offer.statusLabel}</span>}
            </h3>
            <p className="label">{p.platform ? PLATFORM[p.platform] : "Other platform"}{sent && `, ${shortDate(sent.terms.postDate)}`}</p>
          </div>
          <div className="fit label">
            Fit {fit} of 100
            <Meter percent={fit} />
          </div>
          <p className="fee num">{sent ? formatCents(sent.feeCents) : p.feeCents == null ? "No rate" : formatCents(p.feeCents)}</p>
          <div className="acts">
            {sent?.status === "said_yes" && (
              <button className="small" aria-pressed={isChosen} aria-label={`Choose ${p.card.name}`} disabled={busy} onClick={() => toggle(p)}>
                {isChosen ? "Chosen" : "Choose"}
              </button>
            )}
            {(p.pinned || (!sent && p.score.eligibility.status !== "blocked" && p.feeCents !== null)) && (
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
        {sent && !gone && sent.status !== "booked" && p.feeCents !== null && p.feeCents !== sent.feeCents && (
          <p className="note num">{p.card.name} asked for {formatCents(p.feeCents)}. The offer still says {formatCents(sent.feeCents)}.</p>
        )}
        {!gone && p.score.eligibility.reasons.map((r) => <p className="alert note" key={r}>{r}</p>)}
        {p.score.warnings.map((w) => <p className="note" key={w}><b>Check:</b> {w}</p>)}
        <details>
          <summary>Why this score for {p.card.name}?</summary>
          <p>{p.card.bio}</p>
          {p.card.savedNotes.map((n) => <p key={n}><b>You saved:</b> {n}</p>)}
          {phone && <p><a href={phone} target="_blank" rel="noreferrer">Demo: open {p.card.name}&rsquo;s phone in a new tab</a></p>}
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
            {budget !== null && (
              <dl className="facts num">
                <div><dt className="label">{total === null ? "Budget" : trialNow?.result ? "What if" : allBooked ? "Booked" : way ? "New total" : "This lineup"}</dt><dd><Count cents={total ?? budget} moment={moment} /></dd></div>
                {total !== null && (
                  <div><dt className="label">{over ? "Over budget" : "Left"}</dt><dd className={over ? "alert" : undefined}><Count cents={Math.abs(budget - total)} moment={moment} from={budget} /></dd></div>
                )}
              </dl>
            )}
          </div>

          <CampaignBoard campaign={campaign} board={board} />
          <div className="under soft num">
            {total !== null && (
              <p>
                <span><i className="key creators" aria-hidden="true" />Creators {formatCents(total - fixedCostsCents)}</span>
                <span><i className="key" aria-hidden="true" />Other costs {formatCents(fixedCostsCents)}</span>
                {budget !== null && <span>Budget {formatCents(budget)}</span>}
              </p>
            )}
            <p>
              {campaign.money.setAsideCents === 0
                ? "This is a plan. No money is set aside until you book."
                : <span><Count cents={campaign.money.setAsideCents} moment={String(campaign.money.setAsideCents)} from={0} /> is set aside for {listNames(booked.map((p) => p.card.name))}.</span>}
            </p>
          </div>
          {!capConfirmed && <p className="alert">The budget is not confirmed yet.</p>}
          {lineup.gap && !saving && <p className="alert">{lineup.gap.explanation}</p>}
          {lineup.solverStatus === "no_result" && <p className="alert">No result found in time. Reload to try again.</p>}
          {missing.length > 0 && <p className="alert">Still missing from the deal: {missing.join(", ")}.</p>}
          {tried && <WhatIf campaign={campaign} real={lineup.best} people={triable} person={tried} trial={trialNow} onTry={setTrial} />}
          {saving && <SaveDeal campaign={campaign} save={save} chosen={way} onChoose={setWayId} onBook={bookFromWay} busy={busy} change={change} />}
        </div>
      </div>

      <div className="wrap below">
        {groups.length === 0 && waitingFor && (
          <section className="review" aria-labelledby="review">
            <h2 id="review">Nothing to review</h2>
            <p className="empty">{waitingFor}</p>
          </section>
        )}
        {groups.length > 0 && (
          <section className="review needed" aria-labelledby="review">
            <div className="heading">
              <h2 id="review">Needs review</h2>
              <p className="soft">{count(groups.length, "creator")} waiting for you</p>
            </div>
            <ul>{groups.map((g) => <ReviewCard key={g.offer.creatorId} campaign={campaign} group={g} askedCents={asked.find((p) => p.id === g.offer.creatorId)?.feeCents ?? null} busy={busy} change={change} />)}</ul>
          </section>
        )}
        <NoteCards notes={campaign.suggestedNotes} busy={busy} change={change} />
        <div className="desk">
          {invited ? (
            <div className="lists">
              {group("asked", "Everyone you invited", asked, allBooked ? undefined : "Only someone who said yes can be booked.")}
              {group("toinvite", "Not invited yet", toInvite)}
            </div>
          ) : picks.length + backups.length > 0 && (
            <div className="lists">
              {group("picks", `Best ${picks.length}`, picks)}
              {group("backups", "Backups", backups, "Invited too, in case someone says no.")}
            </div>
          )}

          <aside className="send">
            {invited && (
              <section aria-labelledby="book">
                <h2 id="book">{allBooked ? "All booked" : ready.length && !bookWay ? "Ready to book?" : "Booking"}</h2>
                <p className="label">{campaign.slots.length - openSpots} of {count(campaign.slots.length, "spot")} booked</p>
                {booked.length + chosen.length > 0 && (
                  <ul>
                    {[...booked, ...(bookWay ? [] : chosen)].map((p) => (
                      <li key={p.id}><span>{p.card.name}</span> <span className="num">{p.offer!.status === "booked" ? "Booked " : ""}{formatCents(p.offer!.feeCents)}</span></li>
                    ))}
                  </ul>
                )}
                {!bookWay && chosen.length > 0 && (
                  <>
                    <p className={`say num${check.ok ? "" : " alert"}`} role="status">
                      {check.crowded
                        ? `You chose more people than there are open ${PLATFORM[check.crowded]} spots.`
                        : check.leftCents === null
                          ? `${formatCents(check.totalCents)} with other costs.`
                          : `${formatCents(check.totalCents)} with other costs, ${formatCents(Math.abs(check.leftCents))} ${check.leftCents < 0 ? "over budget" : "left"}.`}
                    </p>
                    <button className="go" disabled={busy || !check.ok} onClick={() => book(chosen)}>
                      {busy ? "Working..." : chosen.length === 1 ? `Book ${chosen[0].card.name}` : `Book these ${numberWord(chosen.length)}`}
                    </button>
                    <p className="soft">
                      {check.openAfter > 0
                        ? `${count(check.openAfter, "spot")} will still be open.`
                        : "Money is set aside now, and everyone else is told they're on standby."}
                    </p>
                  </>
                )}
                {!allBooked && !bookWay && chosen.length === 0 && (
                  <p className="say">{ready.length ? "Choose who to book from the list." : saving ? "Save the deal first. Booking comes after that." : "Nobody can be booked yet. Waiting for a yes."}</p>
                )}
                {bookWay && <p className="say">{bookWay.summary}. The button is under Save the deal.</p>}
                {allBooked && <p className="say">Every spot is filled.</p>}
              </section>
            )}
            {(allBooked || shared) && (
              <section aria-labelledby="share">
                <h2 id="share">The brand&rsquo;s page</h2>
                <p className="say">
                  {!shared
                    ? "Show the brand the final creators, dates and one total price. It never shows fees or messages."
                    : shared.stale
                      ? `Out of date. ${allBooked ? "Approve it again to show the new plan." : "You can approve a new one when every spot is booked."}`
                      : "Approved. The brand sees one total price."}
                </p>
                {allBooked && (!shared || shared.stale) && (
                  <button className="go" disabled={busy} onClick={approveBrandPage}>{busy ? "Working..." : shared ? "Approve it again" : "Approve the brand's page"}</button>
                )}
                {shared && <p className="say"><Link href={`/campaigns/${id}/brand`}>Open the brand&rsquo;s page</Link></p>}
              </section>
            )}
            {(!invited || (toInvite.length > 0 && !allBooked)) && (
              <section aria-labelledby="send">
                <h2 id="send">{toInvite.length ? (invited ? "More to invite" : "Ready to invite?") : "Invites"}</h2>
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
                  <p>There is nobody to invite.</p>
                )}
              </section>
            )}
          </aside>

          {rest.length > 0 && <div className="lists">{group("others", "Not in this lineup", rest)}</div>}
        </div>

        <div className="notice">
          <p role="status">{done}</p>
          {problem && <p role="alert" className="alert">{problem}</p>}
        </div>
      </div>
    </>
  );
}
