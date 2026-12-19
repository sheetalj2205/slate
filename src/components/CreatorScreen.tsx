"use client";

import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { CreatorOfferView, ProcessReplyResponse } from "@/contracts";
import { formatCents } from "@/lib/money";
import { api, ApiProblem, messageOf } from "./api";
import { ChangeForm } from "./ChangeForm";
import { changeRows, TAP, termRows } from "./creatorMessages";
import { shortDate } from "./format";
import { Check } from "./motion";
import { BoardOutline } from "./Waiting";

const VIEWS = ["offer", "review", "changes", "decline", "dropout"] as const;
type View = (typeof VIEWS)[number];
type Channel = "text" | "voice" | "tap";
type Reply = Pick<ProcessReplyResponse, "interpretation" | "status">;

const REFRESH_MS = 8000;

/** Works on plain http too, where crypto.randomUUID does not exist. */
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

/** The bubble appears under the button, which is often at the bottom of the screen. */
const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

/** How each change reads in "What changed". */
const SUBJECT: Record<string, string> = { "Total fee": "Your fee", "Post on": "The post date", Work: "The work" };

const Chevron = () => (
  <svg aria-hidden="true" width="8" height="12" viewBox="0 0 8 12"><path d="M6.5 1 1.5 6l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
);

export function CreatorScreen({ token }: { token: string }) {
  const path = `/api/creator/${encodeURIComponent(token)}`;
  const [data, setData] = useState<CreatorOfferView | null>(null);
  const [gone, setGone] = useState<{ status: number; message: string } | null>(null);
  const [view, setView] = useState<View>("offer");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  /** The message on its way, while Slate reads it. */
  const [sending, setSending] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  /** Bumped when "Say yes" hits an offer that was replaced, to shake the button. */
  const [refused, setRefused] = useState(0);
  const working = useRef(false);
  const latest = useRef(0);
  const unsent = useRef<{ text: string; key: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const shownView = useRef<View>("offer");

  const load = useCallback(async () => {
    // An older answer must never replace a newer one.
    const mine = ++latest.current;
    try {
      const next = await api<CreatorOfferView>(path);
      if (mine === latest.current) {
        setData(next);
        setGone(null);
      }
    } catch (e) {
      if (mine !== latest.current) return;
      const status = e instanceof ApiProblem ? e.status : 0;
      // A dropped connection keeps what is on screen. A dead link does not.
      setGone((old) => old ?? { status, message: messageOf(e) });
      if (status === 404 || status === 410) setData(null);
    }
  }, [path]);

  // The manager's answer shows up without a reload.
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden && !working.current) void load();
    };
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  // The phone's back button returns to the offer instead of leaving it.
  useEffect(() => {
    const back = () => {
      const name = window.location.hash.slice(1);
      setView(VIEWS.find((v) => v === name) ?? "offer");
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  useEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [view]);

  function open(next: View) {
    setProblem(null);
    setSent(null);
    window.history.pushState(null, "", `#${next}`);
    setView(next);
  }
  function showOffer() {
    setProblem(null);
    window.history.replaceState(null, "", window.location.pathname);
    setView("offer");
  }

  /** One action at a time, then the server's latest state. */
  async function act(work: () => Promise<void>) {
    // A ref, because a fast double-tap lands before the buttons are drawn as disabled.
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await work();
      await load();
      showOffer();
      window.scrollTo(0, 0);
    } catch (e) {
      setProblem(messageOf(e));
      await load();
    }
    setSending(null);
    setBusy(false);
    working.current = false;
  }

  const reply = (text: string, channel: Channel) =>
    act(async () => {
      setSending(text);
      // Trying the same message again reuses its key, so the manager never gets it twice.
      if (unsent.current?.text !== text) unsent.current = { text, key: newKey() };
      const r = await api<Reply>(`${path}/reply`, "POST", { text, channel, eventKey: unsent.current.key });
      unsent.current = null;
      setSent(text);
      setSending(null);
      setStopped(r.interpretation.intents.includes("opt_out"));
    });

  if (!data) {
    return (
      <main className="creator">
        <div className="slate">
          <div className="wrap">
            <p className="brand">Slate</p>
            {gone ? (
              <>
                <h1 className="title">{gone.status === 410 ? "This offer has expired" : gone.status === 404 ? "This link doesn't work" : "The offer didn't load"}</h1>
                <p className="lead">
                  {gone.status === 410
                    ? "Reply to the message that brought you here and ask for a new link."
                    : gone.status === 404
                      ? "Open it again from the message we sent you. Part of the link may be missing."
                      : gone.message}
                </p>
                {gone.status !== 410 && gone.status !== 404 && <button className="go" onClick={() => void load()}>Try again</button>}
              </>
            ) : (
              <><p className="hidden" role="status">Loading your offer...</p><BoardOutline /></>
            )}
          </div>
        </div>
      </main>
    );
  }

  const { offer, brandName, matchReason, notice, canConfirm, stale, managerMessage, lastMessage } = data;
  // The same offer sent again with a message is not a change: say nothing changed only when something did.
  const changedFrom = data.changedFrom?.changes.length ? data.changedFrom : null;
  const { terms, status } = offer;
  const fee = formatCents(offer.feeCents);
  const number = String(offer.version).padStart(2, "0");
  const firm = offer.kind === "firm";
  const answering = status === "sent" || status === "interested" || status === "negotiating";
  const committed = status === "said_yes" || status === "booked" || status === "standby";
  const closed = !answering && !committed && !stale;
  // The offer can change while a form is open. Never leave an old form on screen.
  const shown: View =
    (view === "review" && canConfirm) || (view === "changes" && (answering || committed)) || (view === "decline" && answering) || (view === "dropout" && committed)
      ? view
      : "offer";

  const confirm = () =>
    act(async () => {
      await api(`${path}/confirm`, "POST", { offerVersion: offer.version, eventKey: `confirm-${offer.id}` }).catch(async (e) => {
        // A newer offer replaced this one while it was open: shake the button, then show what changed.
        if (e instanceof ApiProblem && e.status === 409) {
          setRefused((n) => n + 1);
          await new Promise((done) => setTimeout(done, 300));
        }
        throw e;
      });
      setSent(null);
    });

  // Shown where the thumb just was: the message as a bubble while it is read, or what went wrong.
  const alert = problem ? (
    <p className="alert" role="alert">{problem}</p>
  ) : sending && (
    <div className="chat" role="status" ref={intoView}>
      <p className="bubble">{sending}</p>
      <p className="soft reading">Slate is reading...</p>
    </div>
  );
  const go = (label: string, onClick: () => void) => (
    <button key={refused} className={`go${refused ? " refused" : ""}`} disabled={busy} onClick={onClick}>{busy ? "Sending..." : label}</button>
  );
  const date = terms.postDate ? shortDate(terms.postDate) : "a date not agreed yet";

  const price = (
    <section aria-labelledby="fee">
      <h2 id="fee">Your fee</h2>
      <dl className="terms num">
        {terms.lineItems.map((l) => <div key={l.label}><dt>{l.label}</dt><dd>{formatCents(l.amountCents)}</dd></div>)}
        <div className="total"><dt>Total</dt><dd>{fee}</dd></div>
      </dl>
    </section>
  );
  const allTerms = (
    <section aria-labelledby="terms">
      <h2 id="terms">{committed ? "What you agreed to" : "What you'd agree to"}</h2>
      <dl className="terms">
        {termRows(terms).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </section>
  );

  if (shown !== "offer") {
    return (
      <main className="creator">
        <div className="wrap page">
          <button className="link back-link" disabled={busy} onClick={showOffer}><Chevron /> Back to the offer</button>
          <h1 className="title" ref={heading} tabIndex={-1}>
            {{ review: "Check, then say yes", changes: committed ? "Send a message" : "Ask for a change", decline: "Say no to this offer?", dropout: "Drop out?" }[shown]}
          </h1>
          <div className="body">
            {shown === "review" && (
              <>
                {price}
                {allTerms}
                <div className="dock">
                  {alert}
                  {go(`Say yes to ${fee}`, confirm)}
                  <p className="fine">You are booked only when you get a booking message.</p>
                </div>
              </>
            )}
            {shown === "changes" && <ChangeForm offer={offer} termsToo={answering} busy={busy} onSend={reply} alert={alert} />}
            {shown === "decline" && (
              <>
                <p>You don&apos;t need to give a reason. This closes the offer.</p>
                <section className="apart" aria-labelledby="stop">
                  <h2 id="stop">Don&apos;t want offers from us at all?</h2>
                  <p>This says no and asks us not to contact you again.</p>
                  <button disabled={busy} onClick={() => reply(TAP.stop, "tap")}>Decline and stop contact</button>
                </section>
                <div className="dock">
                  {alert}
                  {go("Decline this offer", () => reply(TAP.decline, "tap"))}
                </div>
              </>
            )}
            {shown === "dropout" && (
              <>
                <p>
                  {status === "booked"
                    ? "You're booked. If you drop out, the manager will look for someone else, and you can't undo it here."
                    : "The manager will take you off this campaign. You can't undo it here."}
                </p>
                <div className="dock">
                  {alert}
                  {go("Drop out", () => reply(TAP.dropOut, "tap"))}
                </div>
              </>
            )}
          </div>
        </div>
      </main>
    );
  }

  const title = stale
    ? "This offer was replaced"
    : status === "booked"
      ? "You're booked"
      : status === "standby"
        ? "You're on standby"
        : status === "said_yes"
          ? "You said yes"
          : closed
            ? status === "withdrawn" ? "You dropped out" : status === "declined" ? "You said no" : "This offer is closed"
            : terms.deliverable ?? "An offer for you";

  const kicker = stale
    ? `${brandName}, offer ${number}`
    : answering && changedFrom
      ? `${brandName} sent a new offer`
      : status === "sent"
        ? firm ? `${brandName} would like` : `${brandName} is asking if you're interested`
        : brandName;

  // One grey box under the fee: where things stand, in a sentence or two.
  let box: ReactNode = null;
  if (answering && lastMessage) {
    box = <><b>Your message was sent</b><p>&ldquo;{lastMessage.text}&rdquo;</p></>;
  } else if (answering && changedFrom) {
    box = (
      <>
        <b>What changed</b>
        <p>
          {changeRows(changedFrom.changes).map(([label, from, to]) => (
            <Fragment key={label}>{SUBJECT[label] ?? label} went from <s>{from}</s> to <b>{to}</b>.{" "}</Fragment>
          ))}
          Everything else is the same.
        </p>
      </>
    );
  } else if (answering) {
    box = <p>{notice}</p>;
  } else if (status === "booked") {
    box = <><b><Check /> Booked by the manager</b><p>Nothing else to do here for now.</p></>;
  } else if (status === "standby") {
    box = <><b>On standby</b><p>The manager has filled this campaign for now. We&apos;ll contact you first if a spot opens.</p></>;
  } else if (status === "said_yes") {
    box = <><b>Not booked yet</b><p>{notice}</p></>;
  }

  return (
    <main className="creator">
      <div className="wrap page">
        <p className="label">{kicker}</p>
        <h1 className="title" ref={heading} tabIndex={-1}>{title}</h1>
        {!closed && !stale && (
          <>
            <p className="price num">{fee}</p>
            <p className="lead">{committed ? `${terms.deliverable ?? "The work"}, post on ${date}` : `Post on ${date}.${terms.adsAllowed === false ? " No paid ads." : ""}`}</p>
          </>
        )}
        {box && <div key={`${status}-${!!lastMessage}`} className="box pop" role="status">{box}</div>}

        <div className="body">
          {answering && lastMessage && <p>You haven&apos;t accepted anything. The manager&apos;s answer will show up here.</p>}

          {committed && sent && (
            <section className="sent" role="status">
              <h2>Sent to the manager</h2>
              <div className="chat"><p className="bubble">{sent}</p></div>
            </section>
          )}

          {stale && (
            <>
              <p className={`replaced${refused ? " opened" : ""}`} role="alert">
                Offer {number} was replaced. You can&apos;t accept it any more.
              </p>
              <section aria-labelledby="changed">
                <h2 id="changed">What changed in offer {String(stale.currentVersion).padStart(2, "0")}</h2>
                {changeRows(stale.changes).map(([label, from, to]) => (
                  <dl className="terms" key={label}>
                    <div><dt>{label}</dt><dd><s>{from}</s> <b>{to}</b></dd></div>
                  </dl>
                ))}
                <p className="say">Open the link in our newest message to see offer {String(stale.currentVersion).padStart(2, "0")}.</p>
              </section>
            </>
          )}

          {closed && (
            <section>
              <p>
                {stopped
                  ? "We won't contact you again."
                  : status === "expired" ? "It can't be accepted any more." : "Thanks for telling us. You don't need to do anything else."}
              </p>
              {!stopped && status !== "expired" && (
                <div className="stack apart">
                  {alert}
                  <button disabled={busy} onClick={() => reply(TAP.stop, "tap")}>Don&apos;t contact me again</button>
                </div>
              )}
            </section>
          )}

          {answering && managerMessage && (
            <section aria-labelledby="from">
              <h2 id="from">Message from the manager</h2>
              <p>{managerMessage}</p>
            </section>
          )}
          {answering && !managerMessage && !lastMessage && (
            <section aria-labelledby="why">
              <h2 id="why">Why you</h2>
              <p>{matchReason}</p>
            </section>
          )}
          {(answering || committed) && price}
          {(answering || committed) && allTerms}
          {answering && status === "sent" && (
            <button disabled={busy} onClick={() => reply(TAP.interested, "tap")}>{firm ? "I'm interested, but not ready to say yes" : "I'm interested"}</button>
          )}
          {answering && firm && !canConfirm && <p className="alert">Some terms are not agreed yet, so you can&apos;t accept this offer. Ask the manager about them.</p>}
        </div>

        {answering && (
          <div className="dock">
            {alert}
            {canConfirm && status === "negotiating" ? (
              <button disabled={busy} onClick={() => open("review")}>Accept {fee} instead</button>
            ) : canConfirm && (
              <button className="go" disabled={busy} onClick={() => open("review")}>Review and accept</button>
            )}
            <div className="dock-pair">
              <button disabled={busy} onClick={() => open("changes")}>{status === "negotiating" ? "Write again" : "Ask for a change"}</button>
              <button disabled={busy} onClick={() => open("decline")}>Decline</button>
            </div>
          </div>
        )}
        {committed && (
          <div className="dock">
            {alert}
            <div className="dock-pair">
              <button disabled={busy} onClick={() => open("changes")}>Send a message</button>
              <button disabled={busy} onClick={() => open("dropout")}>Drop out</button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
