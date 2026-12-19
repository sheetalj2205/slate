import type { OfferView } from "@/contracts";
import { formatCents } from "@/lib/money";
import type { Person } from "./campaignPlan";
import { canAnswer, hasCounter, listNames, type ReviewGroup } from "./replyPlan";

export const STEPS = ["Pick", "Invite", "Reply", "Book"] as const;

/** Where a creator stands, in the same words on every screen. */
const STATUS: Record<OfferView["status"], string> = {
  draft: "Not invited yet",
  sent: "Invited",
  interested: "Interested",
  negotiating: "Asked for changes",
  said_yes: "Said yes",
  booked: "Booked",
  standby: "On standby",
  declined: "Said no",
  expired: "Invite expired",
  superseded: "Invite replaced",
  withdrawn: "Dropped out",
};
export const statusWords = (offer: OfferView | null | undefined) => STATUS[offer?.status ?? "draft"];

/** Messages only a person can deal with. Someone who dropped out is not waiting for an answer. */
export const needsReply = (g: ReviewGroup) => canAnswer(g.offer);

export type NextStep = {
  /** Index into STEPS. 4 means every step is done. */
  at: number;
  say: string;
  sub?: string;
  /** The one main button in the summary. Null when the button is somewhere better, or there is nothing to press. */
  main: "invite" | "book" | "share" | null;
  /** A quieter way forward, such as booking the two who said yes while waiting for the third. */
  also?: "book";
};

export type Facts = {
  /** Something about the deal itself stops the next step. */
  blocked: string | null;
  spots: number;
  open: number;
  invited: boolean;
  toInvite: Person[];
  /** Who Slate would book into the open spots right now, or who the manager chose. */
  wanted: Person[];
  /** The ones in `wanted` who said yes. */
  ready: Person[];
  /** True once the manager changed who to book. */
  chose: boolean;
  /** Why the chosen people can't be booked together, if they can't. */
  cannotBook: string | null;
  waitingFor: Person[];
  said_no: string[];
  groups: ReviewGroup[];
  askedCents: (creatorId: string) => number | null;
  saving: { leavers: string[]; waitingFor: string | null; bookName: string | null; hasOptions: boolean } | null;
  brand: string;
  shared: "no" | "stale" | "yes";
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const inviteLabel = (n: number) => `Send ${plural(n, "invite")}`;

function askLine(g: ReviewGroup, askedCents: number | null): string {
  const name = g.offer.creatorName;
  if (askedCents !== null && askedCents !== g.offer.feeCents) return `${name} wants ${formatCents(askedCents)} instead of ${formatCents(g.offer.feeCents)}.`;
  if (hasCounter(g.latest)) return `${name} wants different terms.`;
  if (g.latest.intents.includes("question")) return `${name} has a question.`;
  return `${name} wrote back, and Slate needs you to read it.`;
}

/** One sentence on what to do now, and the one button that does it. */
export function nextStep(f: Facts): NextStep {
  if (f.blocked) return { at: 0, say: f.blocked, main: null };
  const filled = f.spots - f.open;

  if (f.open === 0 && f.spots > 0) {
    const all = f.spots === 1 ? "The creator is booked." : `All ${f.spots} creators are booked.`;
    if (f.shared === "yes") return { at: 4, say: `${all} ${f.brand}'s page is up to date.`, sub: "There is nothing left to do here.", main: null };
    return {
      at: 4,
      say: f.shared === "stale" ? `${all} Update ${f.brand}'s page to show the new plan.` : `${all} Share the final plan with ${f.brand}.`,
      sub: "The page shows creators, dates and one total price. It never shows fees or messages.",
      main: "share",
    };
  }

  if (f.saving) {
    const { leavers, waitingFor, bookName, hasOptions } = f.saving;
    const why = leavers.length ? `${listNames(leavers)} dropped out.` : `${plural(f.open, "spot")} ${f.open === 1 ? "is" : "are"} still open.`;
    const sub = filled ? `Everyone already booked stays booked.` : undefined;
    if (bookName) return { at: 3, say: `${why} ${bookName} said yes. Book ${bookName} to save the deal.`, sub, main: null };
    if (waitingFor) return { at: 3, say: `Waiting for ${waitingFor} to say yes.`, sub, main: null };
    return { at: 3, say: hasOptions ? `${why} Pick a way to save the deal.` : `${why} Waiting for creators to answer.`, sub, main: null };
  }

  if (!f.invited) {
    if (!f.toInvite.length) return { at: 0, say: "There is nobody to invite yet.", main: null };
    return {
      at: 1,
      say: `Slate checked your roster and picked the best ${f.spots === 1 ? "creator" : `${f.spots} creators`} for this budget. Send the invites.`,
      main: "invite",
    };
  }

  const replies = f.groups.filter(needsReply);
  const wantedReply = replies.some((g) => f.wanted.some((p) => p.id === g.offer.creatorId));
  const everyoneReady = f.wanted.length > 0 && f.ready.length === f.wanted.length;
  const names = listNames(f.ready.map((p) => p.card.name));
  if (f.chose && f.ready.length) {
    const after = f.open - f.ready.length;
    if (f.cannotBook) return { at: 3, say: f.cannotBook, sub: "Change who you want to book below.", main: null };
    return { at: 3, say: `Book ${names}.`, sub: after > 0 ? `${plural(after, "spot")} will still be open.` : "This fills every open spot.", main: "book" };
  }
  if (everyoneReady && f.ready.length === f.open && !wantedReply && !f.cannotBook) {
    const all = f.ready.length > 2 ? "all " : f.ready.length === 2 ? "both " : "";
    return { at: 3, say: `${names} ${all}said yes. Book them to fill ${f.open === 1 ? "the open spot" : `all ${f.open} spots`}.`, sub: "Booking sets the money aside. Everyone else is told they're on standby.", main: "book" };
  }

  const swap = f.said_no.length && f.wanted.length ? `${listNames(f.said_no)} said no. Slate's picks are now ${listNames(f.wanted.map((p) => p.card.name))}.` : undefined;
  if (replies.length) {
    const g = replies[0];
    const more = replies.length - 1;
    return {
      at: 2,
      say: `${askLine(g, f.askedCents(g.offer.creatorId))} Answer ${g.offer.creatorName} in Messages.`,
      sub: more ? `${plural(more, "more creator")} ${more === 1 ? "needs" : "need"} a reply after that.` : swap,
      main: null,
    };
  }
  if (f.toInvite.length) {
    return { at: 1, say: `${plural(f.toInvite.length, "creator")} ${f.toInvite.length === 1 ? "has" : "have"} not been invited yet: ${listNames(f.toInvite.map((p) => p.card.name))}.`, sub: swap, main: "invite" };
  }
  // "I'm interested" is a reply, but not a yes: say so instead of still waiting for them to reply.
  const keen = f.waitingFor.filter((p) => p.offer?.status === "interested");
  const quiet = f.waitingFor.filter((p) => p.offer?.status !== "interested");
  const who = (ps: Person[]) => (ps.length > 3 ? `${ps.length} creators` : listNames(ps.map((p) => p.card.name)));
  const also = f.ready.length && !f.cannotBook ? ("book" as const) : undefined;
  const lines = [
    also ? `${names} said yes.` : keen.length ? "" : "Invites sent.",
    keen.length ? `${who(keen)} ${keen.length === 1 ? "is" : "are"} interested but ${keen.length === 1 ? "hasn't" : "haven't"} said yes yet.` : "",
    quiet.length ? `Waiting for ${who(quiet)} to reply.` : "",
  ];
  return {
    at: 2,
    say: f.waitingFor.length ? lines.filter(Boolean).join(" ") : "Waiting for creators to reply.",
    sub: also ? "You can wait, or book who you have now." : swap ?? "You don't need to do anything now. This page updates by itself.",
    main: null,
    also,
  };
}
