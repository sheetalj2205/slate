"use client";

import { useState } from "react";
import type { CampaignView, OfferView } from "@/contracts";
import { formatCents } from "@/lib/money";
import type { Person } from "./campaignPlan";
import { Avatar } from "./Icons";
import { needsReply, statusWords } from "./nextStep";
import { listNames, timeAgo, type ReviewGroup } from "./replyPlan";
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
                  {sent.map((o, i) => <li key={o.id}>You {i ? "sent a new offer" : "invited them"} at {formatCents(o.feeCents)}, {timeAgo(o.sentAt!, now)}</li>)}
                </ol>
                {g ? <ReviewCard campaign={campaign} group={g} busy={busy} change={change} /> : <p className="standing num">{standing(p, p.offer!)}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {children}
    </section>
  );
}
