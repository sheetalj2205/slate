/**
 * The pretend CRM: an agency's agreed deals, creator roster, confirmed rates
 * and limits. All data is synthetic. No real agency, brand or creator.
 */
import type { CrmCreator, CrmDeal } from "@/contracts";
import { NORTHLINE_BRIEF, NORTHLINE_CAMPAIGN, NORTHLINE_CREATORS, northlineBaseTerms } from "./northline";
import { MORE_CREATORS, MORE_DEALS } from "./moreDeals";

export { OSTERLANE_DEAL_ID } from "./moreDeals";

export const CRM_NOTICE = "Pretend CRM for the demo. Every deal, brand and creator here is made up.";

export const CRM_CREATORS: CrmCreator[] = [...NORTHLINE_CREATORS, ...MORE_CREATORS].map((c) => ({
  id: c.key,
  name: c.name,
  handle: c.handle,
  bio: c.bio,
  platforms: c.platforms as CrmCreator["platforms"],
  niches: c.niches,
  formats: c.formats,
  audienceMarket: c.audienceMarket,
  audienceMarketShare: c.audienceMarketShare,
  rateCents: c.quoteCents,
  minFeeCents: c.minFeeCents,
  evidence: c.evidence.map((e) => ({ ...e, categories: e.categories ?? [] })),
}));

function northlineDeal(): CrmDeal {
  const t = northlineBaseTerms();
  const slots = NORTHLINE_CAMPAIGN.slots;
  return {
    id: "NL-2027-014",
    stage: "Agreed with brand",
    name: NORTHLINE_CAMPAIGN.name,
    brand: "Northline",
    category: NORTHLINE_CAMPAIGN.categoryKeywords.join(", "),
    audienceMarket: NORTHLINE_CAMPAIGN.audienceMarket,
    capCents: NORTHLINE_CAMPAIGN.capCents,
    capConfirmed: NORTHLINE_CAMPAIGN.capConfirmed,
    fixedCostsCents: NORTHLINE_CAMPAIGN.fixedCostsCents,
    deadline: NORTHLINE_CAMPAIGN.endDate,
    deliverables: [
      { platform: "instagram", deliverable: slots[0].deliverable, count: 2, postDate: slots[0].postDate },
      { platform: "tiktok", deliverable: slots[2].deliverable, count: 1, postDate: slots[2].postDate },
    ],
    reuse: t.reuse,
    adsAllowed: t.adsAllowed,
    exclusivity: t.exclusivity,
    terms: {
      revisions: t.revisions,
      approver: t.approver,
      editsAllowed: t.editsAllowed,
      disclosure: t.disclosure,
      cancellation: t.cancellation,
      paymentTrigger: t.paymentTrigger,
    },
    notes: NORTHLINE_BRIEF,
    creatorIds: NORTHLINE_CREATORS.map((c) => c.key),
  };
}

/** Northline first, then the five others. */
export const CRM_DEALS: CrmDeal[] = [northlineDeal(), ...MORE_DEALS];
export const NORTHLINE_DEAL_ID = "NL-2027-014";
