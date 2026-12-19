"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { BrandView, CampaignView, LineupResponse, OfferView, SaveOptionsResponse } from "@/contracts";
import { formatCents } from "@/lib/money";
import { api, messageOf } from "./api";
import { BudgetBar } from "./BudgetBar";
import { CommonReplies } from "./CommonReplies";
import { planCampaign, type Person } from "./campaignPlan";
import { CreatorDetails } from "./CreatorDetails";
import { CreatorRow, type ActionKind, type RowAction } from "./CreatorRow";
import { PLATFORM } from "./format";
import { Tick } from "./Icons";
import { Messages } from "./Messages";
import { Count, useSettle } from "./motion";
import { inviteLabel, needsReply, nextStep, type NextStep, statusWords, STEPS } from "./nextStep";
import { NoteCards } from "./NoteCards";
import { Activity } from "./Activity";
import { bookingCheck, listNames, previewOption, reviewGroups, type Board } from "./replyPlan";
import { openOptions, SaveDeal, waitingPlans } from "./SaveDeal";
import { REFRESH_MS } from "./usePolled";
import { Waiting } from "./Waiting";
import { WhatIf, type Trial } from "./WhatIf";
import { canTry, firstToTry, keepPlaces } from "./whatIfPlan";

type Data = { campaign: CampaignView; lineup: LineupResponse; save: SaveOptionsResponse; /** The brand page the manager last approved. */ shared: BrandView | null };

const GONE = ["declined", "withdrawn", "expired"];

async function fetchData(id: string): Promise<Data & { at: number }> {
  const [campaign, lineup, save, shared] = await Promise.all([
    api<CampaignView>(`/api/campaigns/${id}`),
    api<LineupResponse>(`/api/campaigns/${id}/lineup`, "POST"),
    api<SaveOptionsResponse>(`/api/campaigns/${id}/save-options`),
    api<BrandView | null>(`/api/campaigns/${id}/export`),
  ]);
  return { campaign, lineup, save, shared, at: Date.now() };
}

/** A list where newcomers settle in and the rest slide to their new places. */
function People({ children }: { children: React.ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  useSettle(list);
  return <ul className="people" ref={list}>{children}</ul>;
}

export function CampaignScreen({ id }: { id: string }) {
  const [data, setData] = useState<(Data & { at: number }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState("");
  /** Who the manager wants to book. Null follows Slate's picks. */
  const [chosenIds, setChosenIds] = useState<string[] | null>(null);
  const [wayId, setWayId] = useState<string | null>(null);
  /** "What if?" is open, and the price being tried. Only ever on this screen. */
  const [trying, setTrying] = useState(false);
  const [trial, setTrial] = useState<Trial | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  /** Which column a phone shows. Wider screens show both. */
  const [tab, setTab] = useState<"creators" | "messages">("creators");
  const working = useRef(false);
  const changes = useRef(0);

  const reload = useCallback(async () => setData(await fetchData(id)), [id]);

  useEffect(() => {
    fetchData(id).then(setData, (e) => setProblem(messageOf(e)));
  }, [id]);

  // Replies arrive while the manager is looking. A refresh that started before a change is thrown away.
  useEffect(() => {
    const refresh = () => {
      if (working.current || document.hidden) return;
      const before = changes.current;
      fetchData(id).then((d) => { if (changes.current === before) setData(d); }, () => {});
    };
    const timer = setInterval(refresh, REFRESH_MS);
    // Coming back from another window shows what happened there straight away.
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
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
    setTrying(false);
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

  if (!data) return <Waiting problem={problem} what="this deal" />;

  const { campaign, lineup, save, shared } = data;
  const { picks, backups, others, asked, toInvite } = planCampaign(campaign, lineup);
  const { capCents, capConfirmed, fixedCostsCents, setAsideCents } = campaign.money;
  const brand = campaign.brief.brand.value ?? "The brand";
  const everyone = [...picks, ...backups, ...others];
  const booked = asked.filter((p) => p.offer!.status === "booked");
  const open = campaign.slots.filter((s) => !s.bookedOfferId);
  const allBooked = campaign.slots.length > 0 && open.length === 0;
  const groups = reviewGroups(campaign);
  const missing = campaign.brief.missing;

  // Save the deal opens when a booked deal has a gap, or when nobody fits any more.
  const saving = !!save.situation && (booked.length > 0 || !lineup.best);
  const ways = saving ? openOptions(campaign, save) : [];
  const bookWay = ways.find((o) => o.needsYesFrom === null) ?? null;
  const way = ways.find((o) => o.id === wayId) ?? bookWay;

  // What if? is for a plan that is still open. Saving a deal has its own choices.
  const triable = saving || allBooked ? [] : [...new Set([...picks, ...backups, ...asked])].filter(canTry);
  const tried = triable.find((p) => p.id === trial?.creatorId) ?? firstToTry(triable, picks);
  const testing = trying && tried !== null;
  const result = testing && trial?.creatorId === tried.id ? trial.result : null;
  const answer = result ? result.best ?? result.gap?.lineup ?? null : null;

  // Only a yes to the current offer can be booked.
  const openPicks = picks.filter((p) => p.offer?.status !== "booked");
  const canBook = asked.filter((p) => p.offer!.status === "said_yes");
  const ready = canBook.filter((p) => (chosenIds ? chosenIds.includes(p.offer!.id) : picks.some((x) => x.id === p.id)));
  const chose = chosenIds !== null && ready.length > 0;
  const check = bookingCheck(campaign, ready.map((p) => p.offer!));
  const cannotBook = check.ok || !ready.length
    ? null
    : check.crowded
      ? `You chose more people than there are open ${PLATFORM[check.crowded]} spots.`
      : `${listNames(ready.map((p) => p.card.name))} would go ${formatCents(Math.abs(check.leftCents ?? 0))} over the budget.`;

  const waiting = waitingPlans(campaign);
  const real = nextStep({
    blocked: missing.length
      ? `This deal is missing some details: ${missing.join(", ")}.`
      : !capConfirmed
        ? "The budget is not confirmed yet."
        : lineup.solverStatus === "no_result"
          ? "No result found in time. Reload the page to try again."
          : lineup.gap && !saving && !allBooked
            ? `${lineup.gap.explanation}.`.replace(/\.\.$/, ".")
            : null,
    spots: campaign.slots.length,
    open: open.length,
    invited: asked.length > 0,
    toInvite,
    wanted: chose ? ready : openPicks,
    ready,
    chose,
    cannotBook,
    // Until the first reply it's everyone. After that, only the people the plan depends on.
    waitingFor: asked.every((p) => p.offer!.status === "sent") ? asked : openPicks.filter((p) => p.offer && ["sent", "interested", "negotiating"].includes(p.offer.status)),
    said_no: asked.filter((p) => p.offer!.status === "declined").map((p) => p.card.name),
    groups,
    askedCents: (creatorId) => asked.find((p) => p.id === creatorId)?.feeCents ?? null,
    saving: saving
      ? {
          leavers: asked.filter((p) => p.offer!.status === "withdrawn").map((p) => p.card.name),
          waitingFor: waiting.length ? (waiting[0].option.needsYesFrom === "brand" ? brand : waiting[0].option.creatorName) : null,
          bookName: bookWay?.creatorName ?? null,
          hasOptions: ways.some((o) => !waiting.some((p) => p.option.id === o.id)),
        }
      : null,
    brand,
    shared: !shared ? "no" : shared.stale ? "stale" : "yes",
  });
  // During a test, the sentence matches the numbers beside it, and there is nothing to send or book.
  const step: NextStep = result
    ? { at: real.at, say: `Trying ${tried!.card.name} at ${formatCents(trial!.feeCents)}.`, sub: "This is only a test. Nothing is saved or sent.", main: null }
    : real;

  // Who is listed first: the people being tried, the people booked, the people chosen to book, or Slate's picks.
  const booking = step.at === 3 && !saving;
  const planned = answer ? keepPlaces(lineup.best, answer).picks : null;
  const find = (creatorId: string) => everyone.find((p) => p.id === creatorId);
  const main = planned
    ? planned.flatMap((p) => find(p.creatorId) ?? [])
    : saving || allBooked
      ? booked
      : chose
        ? [...booked, ...ready]
        : picks;
  const isGone = (p: Person) => !!p.offer && GONE.includes(p.offer.status);
  const rest = everyone.filter(
    (p) => !main.includes(p) && !p.excluded && !isGone(p) && ((p.offer && p.offer.status !== "draft") || picks.includes(p) || backups.includes(p)),
  );
  const leftOut = everyone.filter((p) => p.excluded && !isGone(p));
  const feeOf = (p: Person) => planned?.find((x) => x.creatorId === p.id)?.feeCents ?? (result && p.id === tried?.id ? trial!.feeCents : p.offer?.status === "booked" ? p.offer.feeCents : p.feeCents);

  const plan: Board = {
    picks: main.map((p) => ({ key: p.id, name: p.card.name, feeCents: feeOf(p) ?? 0, booked: p.offer?.status === "booked" })),
    totalCents: planned ? answer!.totalCents : main.reduce((sum, p) => sum + (feeOf(p) ?? 0), fixedCostsCents),
    capCents,
  };
  // While a way to save the deal is chosen, the budget shows the deal as it would be.
  const joining = way && way.kind !== "fewer_videos" && way.creatorId ? find(way.creatorId) : null;
  const board = previewOption(
    joining ? { ...plan, picks: [...plan.picks, { key: joining.id, name: joining.card.name, feeCents: way!.offerFeeCents ?? 0, booked: false }] } : plan,
    way,
  );
  const total = board.totalCents;
  const budget = board.capCents;
  const left = budget === null ? null : budget - total;
  // The totals roll when the people or the real plan change. Dragging the slider moves them straight away.
  const moment = [board.picks.map((p) => p.key).join(), way?.id, lineup.best?.totalCents, budget, setAsideCents].join(":");
  const repriced = main.find((p) => p.offer && p.offer.status !== "draft" && p.offer.status !== "booked" && p.feeCents !== null && p.feeCents !== p.offer.feeCents);
  const barNotes = result ? [] : [
    ...(repriced ? [`Counts ${repriced.card.name} at ${formatCents(repriced.feeCents!)}`] : []),
    setAsideCents > 0 ? `${formatCents(setAsideCents)} is set aside for ${listNames(booked.map((p) => p.card.name))}` : booking ? "Booking sets this money aside" : "No money is set aside until you book",
  ];

  const patch = (people: { pinCreatorIds?: string[]; excludeCreatorIds?: string[] }, said: string) =>
    change(async () => {
      await api(`/api/campaigns/${id}`, "PATCH", people);
      return said;
    });
  const setPinned = (p: Person, pinned: boolean) =>
    patch(
      { pinCreatorIds: pinned ? [...campaign.pinnedCreatorIds, p.id] : campaign.pinnedCreatorIds.filter((x) => x !== p.id) },
      pinned ? `${p.card.name} is pinned. Slate keeps pinned creators in its picks.` : `${p.card.name} is no longer pinned.`,
    );
  const setExcluded = (p: Person, excluded: boolean) =>
    patch(
      {
        excludeCreatorIds: excluded ? [...campaign.excludedCreatorIds, p.id] : campaign.excludedCreatorIds.filter((x) => x !== p.id),
        pinCreatorIds: campaign.pinnedCreatorIds.filter((x) => x !== p.id),
      },
      excluded ? `${p.card.name} is left out.` : `${p.card.name} can be picked again.`,
    );

  const sendInvites = () =>
    change(async () => {
      let sent = 0;
      const said = () => `${sent} ${sent === 1 ? "invite" : "invites"} sent`;
      for (const p of toInvite) {
        try {
          // A draft is left behind if an earlier try stopped halfway. Send that one instead of making another.
          const offer = p.offer ?? (await api<OfferView>("/api/offers", "POST", { campaignId: id, creatorId: p.id, slotId: p.slotId }));
          await api(`/api/offers/${offer.id}/approve`, "POST", { eventKey: `invite-${offer.id}`, expectedVersion: offer.version });
          sent++;
        } catch (e) {
          throw new Error(`${said()}. ${p.card.name}'s was not: ${messageOf(e)}`);
        }
      }
      return `${said()}.`;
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
  // A way that names one creator who said yes books that creator, even when no full set fills every spot.
  const bookFromWay = () =>
    book(way?.creatorId && way.needsYesFrom === null ? asked.filter((p) => p.id === way.creatorId && p.offer?.status === "said_yes") : openPicks.filter((p) => p.offer));

  /** Adds or removes someone from the booking. Someone added takes the place of the lowest fit on a full platform. */
  const toggle = (p: Person) => {
    const now = ready.map((x) => x.offer!.id);
    if (now.includes(p.offer!.id)) return setChosenIds(now.filter((x) => x !== p.offer!.id));
    const same = ready.filter((x) => x.platform === p.platform).sort((a, b) => a.score.fit - b.score.fit);
    const full = same.length >= open.filter((s) => s.platform === p.platform).length;
    setChosenIds([...now.filter((x) => !full || x !== same[0]?.offer!.id), p.offer!.id]);
  };

  const share = () =>
    change(async () => {
      await api(`/api/campaigns/${id}/export`, "POST");
      return `${brand}'s page is ready.`;
    });

  const closeTrial = () => { setTrial(null); setTrying(false); };

  const planActions = (p: Person): RowAction[] => {
    const sent = p.offer && p.offer.status !== "draft";
    const blocked = p.score.eligibility.status === "blocked";
    const name = p.card.name;
    const acts: RowAction[] = [];
    if (p.offer?.status === "said_yes" && (booking || chose)) {
      const on = ready.includes(p);
      acts.push({ label: on ? "Don’t book" : "Book instead", name: on ? `Don't book ${name}` : `Book ${name} instead`, kind: "book" });
    }
    if (p.pinned || (!sent && !blocked && p.feeCents !== null)) acts.push({ label: p.pinned ? "Unpin" : "Pin", name: `${p.pinned ? "Unpin" : "Pin"} ${name}`, kind: "pin" });
    if (!sent && !blocked) acts.push({ label: "Leave out", name: `Leave out ${name}`, kind: "leaveOut" });
    return acts;
  };

  const act = (p: Person, kind: ActionKind) => {
    if (kind === "details") setDetailsId(p.id);
    else if (kind === "book") toggle(p);
    else if (kind === "pin") void setPinned(p, !p.pinned);
    else void setExcluded(p, true);
  };

  const row = (p: Person) => {
    const waitingForYou = groups.some((g) => g.offer.creatorId === p.id && needsReply(g));
    const status = p.offer?.status ?? "draft";
    const wasPick = picks.includes(p);
    const inPlan = main.includes(p);
    const fee = feeOf(p);
    const changed = p.offer && status !== "draft" && status !== "booked" && fee !== p.offer.feeCents;
    return (
      <CreatorRow
        key={p.id}
        person={p}
        feeCents={fee}
        wasCents={changed ? p.offer!.feeCents : null}
        status={waitingForYou ? "Needs a reply" : statusWords(p.offer)}
        tone={waitingForYou ? "alert" : status === "booked" ? "booked" : status === "said_yes" ? "yes" : "quiet"}
        tag={planned && inPlan !== wasPick ? (inPlan ? "Swapped in" : "Swapped out") : p.pinned ? "Pinned" : undefined}
        faded={!!planned && wasPick && !inPlan}
        busy={busy}
        actions={[{ label: "See full score", name: `See ${p.card.name}'s full score`, kind: "details" }, ...(testing ? [] : planActions(p))]}
        onAct={(kind) => act(p, kind)}
      />
    );
  };

  const replies = groups.filter(needsReply).length;
  const details = detailsId ? find(detailsId) : null;
  const n = ready.length;
  const bookLabel = n === 1 ? `Book ${ready[0].card.name}` : `Book these ${n} creators`;
  const working_ = "Working...";

  return (
    <>
      <div className="slate">
        <div className="wrap">
          <h1 className="hidden">{campaign.name}: creator team</h1>
          <ol className="steps" aria-label="Steps">
            {STEPS.map((name, i) => (
              <li key={name} className={i < step.at ? "done" : i === step.at ? "on" : undefined} aria-current={i === step.at ? "step" : undefined}>
                <i aria-hidden="true">{i < step.at ? <Tick /> : i + 1}</i>{name}{i < step.at && <span className="hidden"> (done)</span>}
              </li>
            ))}
          </ol>
          <div className="now">
            <div>
              <p className="big num" role="status">{step.say}</p>
              {step.sub && <p className="soft">{step.sub}</p>}
              {step.main === "invite" && <button className="go" disabled={busy || missing.length > 0 || !capConfirmed} onClick={sendInvites}>{busy ? working_ : inviteLabel(toInvite.length)}</button>}
              {step.main === "book" && <button className="go" disabled={busy || !check.ok} onClick={() => book(ready)}>{busy ? working_ : bookLabel}</button>}
              {step.main === "share" && <button className="go" disabled={busy} onClick={share}>{busy ? working_ : shared ? `Update ${brand}'s page` : `Share with ${brand}`}</button>}
              {step.also === "book" && <button disabled={busy || !check.ok} onClick={() => book(ready)}>{n === 1 ? `Book ${ready[0].card.name} now` : `Book ${listNames(ready.map((p) => p.card.name))} now`}</button>}
              {step.at === 4 && shared && !shared.stale && <p><Link href={`/campaigns/${id}/brand`}>See {brand}&rsquo;s page</Link></p>}
              {chose && <p><button className="link" onClick={() => setChosenIds(null)}>Go back to Slate&rsquo;s picks</button></p>}
              {step.at === 2 && !result && replies > 0 && tab === "creators" && <button className="go narrow" onClick={() => setTab("messages")}>Open Messages</button>}
            </div>
            <dl className="money num">
              {budget !== null && <div><dt>Budget</dt><dd><Count cents={budget} moment={moment} /></dd></div>}
              <div><dt>{result ? "Total if you did this" : way ? "New total" : saving ? "Total now" : "Total"}</dt><dd><Count cents={total} moment={moment} /></dd></div>
              {left !== null && <div><dt>{left < 0 ? "Over budget" : "Left"}</dt><dd className={left < 0 ? "alert" : undefined}><Count cents={Math.abs(left)} moment={moment} /></dd></div>}
            </dl>
          </div>
          <BudgetBar campaign={campaign} board={board} notes={barNotes} />
          {step.main === "invite" && <CommonReplies />}
          {saving && <SaveDeal campaign={campaign} save={save} chosen={way} onChoose={setWayId} onBook={bookFromWay} busy={busy} change={change} />}
        </div>
      </div>

      <div className="tabs">
        <button aria-pressed={tab === "creators"} onClick={() => setTab("creators")}>Creators</button>
        <button aria-pressed={tab === "messages"} onClick={() => setTab("messages")}>Messages {replies > 0 && <span className="count">{replies}<span className="hidden"> {replies === 1 ? "needs" : "need"} a reply</span></span>}</button>
      </div>

      <div className={`wrap columns show-${tab}`}>
        <div className="left-column">
          {testing && <WhatIf campaign={campaign} real={lineup.best} people={triable} person={tried} trial={trial} onTry={setTrial} onClose={closeTrial} />}
          <section aria-labelledby="picked">
            <div className="heading">
              <h2 id="picked">{planned ? "Who Slate would pick" : saving || allBooked ? "Booked" : chose ? "Creators you chose" : "Creators Slate picked"}</h2>
              {(saving || allBooked) && <span className="soft">{campaign.slots.length - open.length} of {campaign.slots.length} spots</span>}
            </div>
            {main.length ? <People>{main.map(row)}</People> : <p className="empty">{saving ? "Nobody is booked yet." : "Slate couldn't find a full set of creators for this budget."}</p>}
          </section>
          {rest.length > 0 && (
            <section aria-labelledby="backups">
              <div className="heading">
                <h2 id="backups">Backups</h2>
                <span className="soft">{!asked.length ? "Invited too, in case someone says no" : booking ? "They go on standby when you book" : ""}</span>
              </div>
              <People>{rest.map(row)}</People>
            </section>
          )}
          {/* A spot can open after the first round, so late invites need their own button when the main one is busy elsewhere. */}
          {asked.length > 0 && toInvite.length > 0 && step.main !== "invite" && !allBooked && !testing && (
            <p className="aside"><span>{listNames(toInvite.map((p) => p.card.name))} {toInvite.length === 1 ? "has" : "have"} not been invited yet.</span> <button disabled={busy} onClick={sendInvites}>{inviteLabel(toInvite.length)}</button></p>
          )}
          {leftOut.map((p) => (
            <p className="aside soft" key={p.id}><span>You left out {p.card.name}.</span> <button className="link" aria-label={`Put ${p.card.name} back`} disabled={busy} onClick={() => setExcluded(p, false)}>Undo</button></p>
          ))}
          {!testing && tried && (
            <section className="try-it" aria-labelledby="try-it">
              <div><h2 id="try-it">What if?</h2><p className="soft">Try a different price for a creator. Nothing is saved or sent.</p></div>
              <button disabled={busy} onClick={() => setTrying(true)}>Try a price</button>
            </section>
          )}
        </div>
        <div className="right-column">
          <Messages campaign={campaign} asked={asked} groups={groups} now={data.at} busy={busy} change={change}>
            <NoteCards notes={campaign.suggestedNotes} busy={busy} change={change} />
          </Messages>
          <Activity id={id} stamp={data.at} />
        </div>
      </div>

      {details && <CreatorDetails key={details.id} person={details} brand={brand} busy={busy} actions={testing ? [] : planActions(details)} onAct={(kind) => act(details, kind)} onClose={() => setDetailsId(null)} />}
      <div className="notice">
        <p role="status">{done && <><Tick /> {done}</>}</p>
        {problem && <p role="alert" className="alert">{problem} <button className="link" onClick={() => setProblem(null)}>Close</button></p>}
      </div>
    </>
  );
}
