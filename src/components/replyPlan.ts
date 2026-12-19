import type { CampaignView, Intent, LineItem, OfferView, ReviewItem, SaveOption, TermEdit, Terms } from "@/contracts";
import { FINAL_CHOICE_NOTICE } from "@/contracts";
import { findAmounts, formatCents } from "@/lib/money";
import { termRows } from "./creatorMessages";

type Change = Pick<TermEdit, "field" | "value">;

const WORDS = ["no", "one", "two", "three", "four", "five", "six"];
export const numberWord = (n: number) => WORDS[n] ?? String(n);
export const listNames = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
export const offerNumber = (version: number) => String(version).padStart(2, "0");

/** What Slate read in a reply, in the manager's words. */
export const INTENT: Record<Intent, string> = {
  interested: "interested",
  counter: "wants different terms",
  question: "has a question",
  rights_limit: "limits reuse or ads",
  ambiguous: "not clear if it's a yes or a no",
  decline: "said no",
  opt_out: "asked for no more contact",
  withdrawal: "is dropping out",
};

/** The newest offer a creator was really sent, or their unsent first invite. Offers come oldest first. */
export function currentOffer(campaign: CampaignView, creatorId: string): OfferView | null {
  const all = campaign.offers.filter((o) => o.creatorId === creatorId);
  return all.filter((o) => o.status !== "draft").at(-1) ?? all.at(-1) ?? null;
}

export type ReviewGroup = {
  offer: OfferView;
  /** Every open message from this creator, oldest first. */
  items: ReviewItem[];
  latest: ReviewItem;
};

/** One card per creator, however many messages they sent. */
export function reviewGroups(campaign: CampaignView): ReviewGroup[] {
  const byCreator = new Map<string, ReviewItem[]>();
  for (const item of campaign.reviewItems) {
    const creatorId = campaign.offers.find((o) => o.id === item.offerId)?.creatorId;
    if (creatorId) byCreator.set(creatorId, [...(byCreator.get(creatorId) ?? []), item]);
  }
  return [...byCreator].map(([creatorId, items]) => ({ offer: currentOffer(campaign, creatorId)!, items, latest: items.at(-1)! }));
}

export const hasCounter = (i: ReviewItem) => i.intents.some((x) => x === "counter" || x === "rights_limit");
/** A booked creator's offer is never replaced from here, and someone who left has nothing to accept. */
export const canAnswer = (o: OfferView) => !["booked", "withdrawn", "declined", "expired"].includes(o.status);

/** The new offer: the old one with only the changes the manager picked. */
export function nextOffer(offer: OfferView, changes: Change[]): { terms: Terms; feeCents: number; lineItems: LineItem[] } {
  const t = structuredClone(offer.terms);
  let feeCents = offer.feeCents;
  for (const { field, value } of changes) {
    if (field === "feeCents") feeCents = Number(value);
    else if (field === "revisions") t.revisions = Number(value);
    else if (field === "adsAllowed") t.adsAllowed = Boolean(value);
    else if (field === "reuseDays") t.reuse = t.reuse && { ...t.reuse, days: Number(value) };
    else if (field === "reuseChannels") t.reuse = t.reuse && { ...t.reuse, channels: value as string[] };
    else t[field] = String(value);
  }
  // Reuse keeps its agreed price, and goes away when there is no reuse. The rest pays for the post.
  const reuses = !!t.reuse?.channels.length && (t.reuse.days ?? 0) > 0;
  const before = offer.terms.lineItems.find((l) => l.label === "Reuse")?.amountCents ?? 0;
  const reuse = reuses ? Math.min(before, feeCents) : 0;
  t.lineItems = [{ label: "Post", amountCents: feeCents - reuse }, ...(reuse ? [{ label: "Reuse", amountCents: reuse }] : [])];
  return { terms: t, feeCents, lineItems: t.lineItems };
}

const ALWAYS = ["Post on", "Reuse", "Paid ads"];
/** Sent terms beside the new ones: the fee, the terms creators ask about most, and anything else that changes. */
export function compareTerms(offer: OfferView, next: { terms: Terms; feeCents: number }): Array<{ label: string; from: string; to: string; changed: boolean }> {
  const to = termRows(next.terms);
  const rows = termRows(offer.terms).map(([label, from], i) => ({ label, from, to: to[i][1], changed: from !== to[i][1] }));
  const fee = { label: "Fee", from: formatCents(offer.feeCents), to: formatCents(next.feeCents), changed: offer.feeCents !== next.feeCents };
  return [fee, ...rows.filter((r) => r.changed || ALWAYS.includes(r.label))];
}

/** The server adds this line and the link to every offer, so it isn't repeated in the text box. */
export const withoutNotice = (draft: string) => draft.replace(FINAL_CHOICE_NOTICE, "").trim();

/** "2 hours ago", for the time since the last invite went out. */
export function timeAgo(iso: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "just now";
  const [n, unit] = minutes < 60 ? [minutes, "minute"] : minutes < 1440 ? [Math.floor(minutes / 60), "hour"] : [Math.floor(minutes / 1440), "day"];
  return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}

/** What the empty review list says: who still has to answer, and since when. Null when nobody does. */
export function waitingLine(campaign: CampaignView, now: number): string | null {
  const ids = [...new Set(campaign.offers.map((o) => o.creatorId))];
  const open = ids.flatMap((id) => {
    const o = currentOffer(campaign, id);
    return o?.status === "sent" ? [o] : [];
  });
  if (open.length === 0) return null;
  const last = open.flatMap((o) => o.sentAt ?? []).sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1);
  const names = open.length > 6 ? `${open.length} creators` : listNames(open.map((o) => o.creatorName));
  return `Replies land here. Waiting to hear from ${names}${last ? `, last invited ${timeAgo(last, now)}` : ""}.`;
}

/** Amounts in the reply that are in neither the old offer nor the new one. */
export function strayAmounts(text: string, offer: OfferView, next: { feeCents: number; lineItems: LineItem[] }): string[] {
  const known = new Set([offer.feeCents, next.feeCents, ...next.lineItems.map((l) => l.amountCents)]);
  return [...new Set(findAmounts(text).filter((a) => !a.ok || !known.has(a.cents)).map((a) => a.quote))];
}

/** True when the reply names prices but leaves out the one on the offer. */
export function missesFee(text: string, feeCents: number): boolean {
  const amounts = findAmounts(text);
  return amounts.length > 0 && !amounts.some((a) => a.ok && a.cents === feeCents);
}

/** Can these creators be booked together? The server checks all of this again. */
export function bookingCheck(campaign: CampaignView, chosen: OfferView[]) {
  const { capCents, fixedCostsCents, setAsideCents } = campaign.money;
  const totalCents = chosen.reduce((sum, o) => sum + o.feeCents, setAsideCents + fixedCostsCents);
  const free = campaign.slots.filter((s) => !s.bookedOfferId);
  const platformOf = (o: OfferView) => campaign.slots.find((s) => s.id === o.slotId)?.platform;
  const crowded = [...new Set(free.map((s) => s.platform).concat(chosen.flatMap((o) => platformOf(o) ?? [])))].find(
    (p) => chosen.filter((o) => platformOf(o) === p).length > free.filter((s) => s.platform === p).length,
  );
  return {
    totalCents,
    leftCents: capCents === null ? null : capCents - totalCents,
    /** A platform with more people chosen than free spots. */
    crowded: crowded ?? null,
    openAfter: free.length - chosen.length,
    ok: chosen.length > 0 && !crowded && (capCents === null || totalCents <= capCents),
  };
}

export type BoardPick = {
  key: string;
  name: string;
  feeCents: number;
  booked: boolean;
  /** Platform and fit, such as "Instagram, fit 91". */
  about?: string;
  /** Where the offer stands right now. */
  state?: string;
};
export type Board = { picks: BoardPick[]; totalCents: number; capCents: number | null };

/** Redraws the lineup as it would look with one way of saving the deal. Booked creators never move. */
export function previewOption(board: Board, option: SaveOption | null): Board {
  if (!option) return board;
  const open = board.picks.filter((p) => !p.booked);
  const picks =
    option.kind === "fewer_videos"
      ? board.picks.filter((p) => p.booked)
      : board.picks.map((p) => (!p.booked && open.length === 1 && option.offerFeeCents !== null ? { ...p, feeCents: option.offerFeeCents } : p));
  return { picks, totalCents: option.newTotalCents, capCents: option.newCapCents ?? board.capCents };
}
