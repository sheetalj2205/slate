"use client";

import { useRef, useState } from "react";
import type { CampaignView, OfferView } from "@/contracts";
import { formatCents } from "@/lib/money";
import type { Person } from "./campaignPlan";
import { Avatar } from "./Icons";
import { needsReply, statusWords } from "./nextStep";
import { api } from "./api";
import { listNames, nextOffer, timeAgo, type ReviewGroup } from "./replyPlan";
import { ReviewCard } from "./ReviewCard";

type Props = {
  campaign: CampaignView;
  /** Everyone who was sent an offer. */
  asked: Person[];
  groups: ReviewGroup[];
  now: number;
  busy: boolean;
  change: (work: () => Promise<string>) => Promise<void>;
  children?: React.ReactNode;
};

/** What happened so far, when there is nothing to answer. */
function standing(p: Person, o: OfferView): string {
  const name = p.card.name;
  const fee = formatCents(o.feeCents);
  switch (o.status) {
    case "sent": return `Waiting for ${name} to reply.`;
    case "interested": return `${name} is interested, but hasn't said yes yet.`;
    case "negotiating": return `${name} hasn't said yes to ${fee} yet.`;
    case "said_yes": return `${name} said yes to ${fee}. Not booked yet.`;
    case "booked": return `${name} is booked at ${fee}.`;
    case "standby": return `${name} said yes to ${fee} and is on standby. They know they are not booked.`;
    case "declined": return `${name} said no, so this offer is closed.`;
    case "withdrawn": return `${name} dropped out and can't be booked for this deal any more.`;
    default: return `This invite is closed. ${name} can't accept it any more.`;
  }
}

/** Still deciding: the manager can write to them even when their last message needs no answer. */
const WRITABLE: OfferView["status"][] = ["sent", "interested", "negotiating"];

/**
 * Write to a creator who hasn't said yes, such as one who is interested but not ready.
 * A message reaches a creator only with an offer, so this sends the same offer again with the message.
 */
function WriteTo({ campaign, offer, busy, change }: { campaign: CampaignView; offer: OfferView; busy: boolean; change: Props["change"] }) {
  const name = offer.creatorName;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const draft = useRef<{ for: string; offer: OfferView } | null>(null);
  const send = () =>
    change(async () => {
      // A retry after a lost connection reuses the same draft, so it can't send two offers.
      if (draft.current?.for !== offer.id) {
        const same = nextOffer(offer, []);
        draft.current = {
          for: offer.id,
          offer: await api<OfferView>("/api/offers", "POST", {
            campaignId: campaign.id, creatorId: offer.creatorId, slotId: offer.slotId, previousOfferId: offer.id, lineItems: same.lineItems, termOverrides: same.terms,
          }),
        };
      }
      const o = draft.current.offer;
      await api(`/api/offers/${o.id}/approve`, "POST", { eventKey: `write-${o.id}`, expectedVersion: o.version, message: text.trim() });
      setText("");
      setOpen(false);
      return `Message sent to ${name}.`;
    });
  if (!open) return <button className="link write-to" disabled={busy} onClick={() => setOpen(true)}>Write to {name}</button>;
  return (
    <div className="answer write-to-form">
      <label htmlFor={`write-${offer.id}`}>Your message to {name}</label>
      <textarea id={`write-${offer.id}`} rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={`For example: Happy to answer any questions before you decide.`} />
      <p className="soft">{name} gets the same offer, {formatCents(offer.feeCents)}, with your message. Nothing in it changes, and the old link stops working.</p>
      <button className="go" disabled={busy || !text.trim()} onClick={send}>{busy ? "Working..." : `Send to ${name}`}</button>
      <button className="link center" disabled={busy} onClick={() => { setOpen(false); setText(""); }}>Cancel</button>
    </div>
  );
}

export function Messages({ campaign, asked, groups, now, busy, change, children }: Props) {
  /** Null follows whoever needs a reply first. An empty string means the manager closed it. */
  const [picked, setPicked] = useState<string | null>(null);
  const groupOf = (id: string) => groups.find((g) => g.offer.creatorId === id);
  const open = groups.filter(needsReply);
  const rank = (p: Person) => {
    const g = groupOf(p.id);
    return !g ? groups.length + 1 : needsReply(g) ? groups.indexOf(g) : groups.length;
  };
  const people = [...asked].sort((a, b) => rank(a) - rank(b));
  const openId = picked ?? groups.find(needsReply)?.offer.creatorId ?? groups[0]?.offer.creatorId ?? "";
  const silent = asked.filter((p) => p.offer!.status === "sent");
  const nobodyYet = silent.length > 0 && silent.length === asked.length;
  const lastSent = silent.flatMap((p) => p.offer!.sentAt ?? []).sort().at(-1);

  return (
    <section aria-labelledby="messages">
      <div className="between messages-head">
        <h2 id="messages">Messages</h2>
        {open.length > 0 ? <span className="count" role="status">{open.length} {open.length === 1 ? "needs" : "need"} a reply</span> : asked.length > 0 && <span className="soft">None need a reply</span>}
      </div>
      {asked.length === 0 && <div className="empty"><b>No messages yet</b><p className="soft">Send the invites first. Creators&rsquo; replies will show up here.</p></div>}
      {nobodyYet && (
        <div className="empty">
          <b>No replies yet</b>
          <p className="soft">Waiting for {listNames(silent.map((p) => p.card.name))}.{lastSent && ` Last invited ${timeAgo(lastSent, now)}.`}</p>
        </div>
      )}
      <ul className="threads">
        {people.map((p) => {
          const g = groupOf(p.id);
          const shown = openId === p.id;
          const waiting = g && needsReply(g);
          const sent = campaign.offers.filter((o) => o.creatorId === p.id && o.sentAt);
          return (
            <li key={p.id} className={shown ? "open" : undefined}>
              <button className="thread" aria-expanded={shown} aria-controls={`thread-${p.id}`} onClick={() => setPicked(shown ? "" : p.id)}>
                <Avatar name={p.card.name} size="mini" />
                <b>{p.card.name}</b>
                <span className={waiting ? "alert" : "soft"}>{waiting ? "Needs a reply" : g && p.offer!.status === "booked" ? "New message" : statusWords(p.offer)}</span>
              </button>
              {/* Stays in the page while closed, so a half-written reply is never lost. */}
              <div className="talk" id={`thread-${p.id}`} hidden={!shown}>
                <ol className="sent-offers soft num">
                  {sent.map((o, i) => <li key={o.id}>{!i ? `You invited them at ${formatCents(o.feeCents)}` : o.feeCents === sent[i - 1].feeCents ? "You wrote to them" : `You sent a new offer at ${formatCents(o.feeCents)}`}, {timeAgo(o.sentAt!, now)}</li>)}
                </ol>
                {g ? <ReviewCard campaign={campaign} group={g} busy={busy} change={change} /> : (
                  <>
                    <p className="standing num">{standing(p, p.offer!)}</p>
                    {WRITABLE.includes(p.offer!.status) && <WriteTo key={p.offer!.id} campaign={campaign} offer={p.offer!} busy={busy} change={change} />}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {children}
    </section>
  );
}
