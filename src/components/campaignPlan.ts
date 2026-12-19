import type { CampaignView, CreatorCard, LineupResponse, OfferStatus, OfferView, Platform, ScoredCreator } from "@/contracts";
import { currentOffer } from "./replyPlan";

export type Person = {
  id: string;
  card: CreatorCard;
  score: ScoredCreator;
  /** The creator's newest offer, if there is one. */
  offer: OfferView | null;
  platform: Platform | null;
  /** The spot an invite would be for. Backups share a spot on their platform. */
  slotId: string | null;
  feeCents: number | null;
  pinned: boolean;
  excluded: boolean;
};

export type Plan = {
  picks: Person[];
  backups: Person[];
  /** Blocked, left out, or needing a check first. */
  others: Person[];
  /** Everyone who was sent an offer: people still in first, then the best fit. */
  asked: Person[];
  /** Picks and backups who have not been sent anything yet. */
  toInvite: Person[];
};

const ORDER: OfferStatus[] = ["booked", "said_yes", "negotiating", "interested", "sent", "standby", "expired", "declined", "withdrawn"];

/** Puts each creator in one group for the campaign screen. Does no scoring of its own. */
export function planCampaign(campaign: CampaignView, lineup: LineupResponse): Plan {
  const person = (score: ScoredCreator): Person | null => {
    const card = campaign.creators.find((c) => c.id === score.creatorId);
    if (!card) return null;
    const pick = lineup.best?.picks.find((p) => p.creatorId === card.id);
    const invite = lineup.invite.find((i) => i.creatorId === card.id);
    const platform = pick?.platform ?? invite?.platform ?? card.platforms.find((p) => campaign.slots.some((s) => s.platform === p)) ?? null;
    const offer = currentOffer(campaign, card.id);
    return {
      id: card.id,
      card,
      score,
      offer,
      platform,
      slotId: pick?.slotId ?? campaign.slots.find((s) => s.platform === platform)?.id ?? null,
      feeCents: pick?.feeCents ?? offer?.feeCents ?? card.quoteCents,
      pinned: campaign.pinnedCreatorIds.includes(card.id),
      excluded: campaign.excludedCreatorIds.includes(card.id),
    };
  };
  const people = lineup.candidates.map(person).filter((p) => p !== null);
  const isPick = (p: Person) => !!lineup.best?.picks.some((x) => x.creatorId === p.id);
  const isBackup = (p: Person) => !isPick(p) && lineup.invite.some((x) => x.creatorId === p.id);
  const picks = people.filter(isPick);
  const backups = people.filter(isBackup);
  const asked = people
    .filter((p) => p.offer && p.offer.status !== "draft")
    .sort((a, b) => ORDER.indexOf(a.offer!.status) - ORDER.indexOf(b.offer!.status) || b.score.fit - a.score.fit);
  return {
    picks,
    backups,
    asked,
    others: people.filter((p) => !isPick(p) && !isBackup(p)),
    toInvite: [...picks, ...backups].filter((p) => p.slotId && (!p.offer || p.offer.status === "draft")),
  };
}
