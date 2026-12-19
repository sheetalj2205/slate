/**
 * Five more invented deals for the pretend CRM, at mixed stages, and the
 * creators they need. Every brand, creator and number is made up.
 * Osterlane Audio is agreed with the brand and works in Slate from start to
 * finish: 1 Instagram Reel and 2 TikToks under a $9,000 cap.
 */
import type { CrmDeal, Terms } from "@/contracts";
import type { SeedCreator } from "./northline";

const src = "Synthetic seed, reviewed Dec 19 2026";

export const OSTERLANE_BRIEF = `Osterlane Audio is launching the Drift wireless earbuds in the US.
We need one Instagram Reel and two TikToks, posted by March 6, 2027.
Approved all-in budget: $9,000.
Creators may allow 30 days of US organic reuse. Paid ads and exclusivity are not included.
Show the noise cancelling on a busy street. Osterlane's brand team approves the content.`;

/** Creators for the new deals. Keys start at c11 so they sort after Northline's seven. */
export const MORE_CREATORS: SeedCreator[] = [
  {
    key: "c11-nova",
    name: "Nova",
    handle: "@nova.listens",
    bio: "Headphone and earbud reviews, filmed on city commutes.",
    platforms: ["instagram"],
    niches: ["audio", "tech"],
    formats: ["reel"],
    audienceMarket: "US",
    audienceMarketShare: 74,
    minFeeCents: 230_000,
    quoteCents: 260_000,
    evidence: [
      { kind: "work_sample", title: "Earbuds on a subway ride: noise test", url: "https://example.com/nova/subway-noise-test", format: "reel", categories: ["audio", "tech"], source: src },
      { kind: "preference", title: "Wants audio and gadget brands", categories: ["audio", "tech"], source: "Creator form, Nov 2026" },
    ],
  },
  {
    key: "c12-theo",
    name: "Theo",
    handle: "@theo.beats",
    bio: "Producer. Studio sessions and gear breakdowns.",
    platforms: ["instagram"],
    niches: ["music", "audio"],
    formats: ["reel"],
    audienceMarket: "US",
    audienceMarketShare: 66,
    minFeeCents: 300_000,
    quoteCents: 340_000,
    evidence: [
      { kind: "work_sample", title: "Mixing a track on three pairs of headphones", url: "https://example.com/theo/three-headphones", format: "reel", categories: ["audio", "music"], source: src },
    ],
  },
  {
    key: "c13-iris",
    name: "Iris",
    handle: "@iris.tech",
    bio: "Quick tech explainers for students.",
    platforms: ["tiktok"],
    niches: ["tech"],
    formats: ["tiktok_video"],
    audienceMarket: "US",
    audienceMarketShare: 72,
    minFeeCents: 190_000,
    quoteCents: 220_000,
    evidence: [
      { kind: "work_sample", title: "Are cheap earbuds worth it?", url: "https://example.com/iris/cheap-earbuds", format: "tiktok_video", categories: ["audio", "tech"], source: src },
      { kind: "preference", title: "Likes tech and audio partners", categories: ["tech", "audio"], source: "Manager call, Dec 2026" },
    ],
  },
  {
    key: "c14-dez",
    name: "Dez",
    handle: "@dez.plays",
    bio: "Bedroom guitarist. Practice routines and gear.",
    platforms: ["tiktok"],
    niches: ["music"],
    formats: ["tiktok_video"],
    audienceMarket: "US",
    audienceMarketShare: 61,
    minFeeCents: 220_000,
    quoteCents: 250_000,
    evidence: [
      { kind: "work_sample", title: "Practising with earbuds vs. an amp", url: "https://example.com/dez/earbuds-vs-amp", format: "tiktok_video", categories: ["music", "audio"], source: src },
    ],
  },
  {
    key: "c15-wren",
    name: "Wren",
    handle: "@wren.walks",
    bio: "City walks with a soundtrack. Podcasts and playlists.",
    platforms: ["tiktok"],
    niches: ["audio", "lifestyle"],
    formats: ["tiktok_video"],
    audienceMarket: "US",
    audienceMarketShare: 69,
    minFeeCents: 180_000,
    quoteCents: 200_000,
    evidence: [
      { kind: "work_sample", title: "My walking playlist, tested on four earbuds", url: "https://example.com/wren/walking-playlist", format: "tiktok_video", categories: ["audio"], source: src },
      { kind: "contract", title: "Exclusive with Hollow Audio (earbuds)", categories: ["audio"], startDate: "2026-11-01", endDate: "2027-04-30", source: "Signed contract, Oct 2026" },
    ],
  },
  {
    key: "c16-pax",
    name: "Pax",
    handle: "@pax.moves",
    bio: "Gym sessions set to music. Workout gear reviews.",
    platforms: ["instagram"],
    niches: ["fitness", "music"],
    formats: ["reel"],
    audienceMarket: "US",
    audienceMarketShare: 58,
    minFeeCents: 260_000,
    quoteCents: 290_000,
    evidence: [
      { kind: "work_sample", title: "Sweat test: earbuds through a HIIT class", url: "https://example.com/pax/sweat-test", format: "reel", categories: ["fitness", "audio"], source: src },
    ],
  },
  {
    key: "c17-juno",
    name: "Juno",
    handle: "@juno.glow",
    bio: "Skincare routines for sensitive skin.",
    platforms: ["instagram", "tiktok"],
    niches: ["skincare", "beauty"],
    formats: ["reel", "tiktok_video"],
    audienceMarket: "US",
    audienceMarketShare: 70,
    minFeeCents: 280_000,
    quoteCents: 310_000,
    evidence: [
      { kind: "work_sample", title: "A week of my morning routine", url: "https://example.com/juno/morning-routine", format: "reel", categories: ["skincare", "beauty"], source: src },
    ],
  },
];

function terms(brand: string): CrmDeal["terms"] {
  return {
    revisions: 1,
    approver: `${brand} brand team`,
    editsAllowed: `${brand} may request one round of edits. The creator keeps the final cut.`,
    disclosure: "#ad in the caption and the platform's paid-partnership label",
    cancellation: `50% fee if ${brand} cancels after the content is approved`,
    paymentTrigger: "Paid within 30 days of the approved post going live",
  };
}

const organic = (startDate: string): Terms["reuse"] => ({ channels: ["organic social"], territory: "US", startDate, days: 30 });

export const OSTERLANE_DEAL_ID = "OS-2027-021";

/** In the order the CRM lists them, after Northline. */
export const MORE_DEALS: CrmDeal[] = [
  {
    id: OSTERLANE_DEAL_ID,
    stage: "Agreed with brand",
    name: "Osterlane Drift earbuds launch",
    brand: "Osterlane Audio",
    category: "audio, tech",
    audienceMarket: "US",
    capCents: 900_000,
    capConfirmed: true,
    fixedCostsCents: 60_000,
    deadline: "2027-03-06",
    deliverables: [
      { platform: "instagram", deliverable: "1 Instagram Reel", count: 1, postDate: "2027-03-04" },
      { platform: "tiktok", deliverable: "1 TikTok video", count: 2, postDate: "2027-03-04" },
    ],
    reuse: organic("2027-03-04"),
    adsAllowed: false,
    exclusivity: "None",
    terms: terms("Osterlane"),
    notes: OSTERLANE_BRIEF,
    creatorIds: ["c11-nova", "c12-theo", "c13-iris", "c14-dez", "c15-wren", "c16-pax"],
  },
  {
    id: "PC-2027-008",
    stage: "Negotiating with brand",
    name: "Pinecrest Summit boots",
    brand: "Pinecrest Outdoor",
    category: "hiking, footwear",
    audienceMarket: "US",
    capCents: 1_000_000,
    capConfirmed: false,
    fixedCostsCents: 80_000,
    deadline: "2027-04-10",
    deliverables: [{ platform: "instagram", deliverable: "1 Instagram Reel", count: 2, postDate: "2027-04-08" }],
    reuse: organic("2027-04-08"),
    adsAllowed: false,
    exclusivity: "None",
    terms: terms("Pinecrest"),
    notes: "Pinecrest Outdoor wants two Instagram Reels for the Summit hiking boot in April 2027. The budget is still being agreed, around $10,000.",
    creatorIds: ["c01-ari", "c03-jo", "c06-nia"],
  },
  {
    id: "LU-2027-003",
    stage: "Proposal sent",
    name: "Lumen Calm serum",
    brand: "Lumen Skincare",
    category: "skincare, beauty",
    audienceMarket: "US",
    capCents: 600_000,
    capConfirmed: false,
    fixedCostsCents: 40_000,
    deadline: "2027-03-20",
    deliverables: [{ platform: "instagram", deliverable: "1 Instagram Reel", count: 1, postDate: "2027-03-18" }],
    reuse: null,
    adsAllowed: null,
    exclusivity: null,
    terms: terms("Lumen"),
    notes: "Proposal sent to Lumen Skincare for one Instagram Reel about the Calm serum. They have not answered yet.",
    creatorIds: ["c17-juno"],
  },
  {
    id: "KF-2026-112",
    stage: "Live",
    name: "Kestrel Fit winter challenge",
    brand: "Kestrel Fit",
    category: "fitness",
    audienceMarket: "US",
    capCents: 700_000,
    capConfirmed: true,
    fixedCostsCents: 50_000,
    deadline: "2027-01-10",
    deliverables: [{ platform: "tiktok", deliverable: "1 TikTok video", count: 2, postDate: "2027-01-08" }],
    reuse: organic("2027-01-08"),
    adsAllowed: false,
    exclusivity: "None",
    terms: terms("Kestrel"),
    notes: "Kestrel Fit's winter challenge. Both TikToks are booked and scheduled for January 8.",
    creatorIds: ["c05-sam", "c07-rex"],
  },
  {
    id: "BH-2026-097",
    stage: "Completed",
    name: "Bramble & Hearth holiday mugs",
    brand: "Bramble & Hearth",
    category: "home, lifestyle",
    audienceMarket: "US",
    capCents: 400_000,
    capConfirmed: true,
    fixedCostsCents: 30_000,
    deadline: "2026-12-10",
    deliverables: [{ platform: "instagram", deliverable: "1 Instagram Reel", count: 1, postDate: "2026-12-08" }],
    reuse: organic("2026-12-08"),
    adsAllowed: false,
    exclusivity: "None",
    terms: terms("Bramble & Hearth"),
    notes: "Holiday mug campaign. Posted on December 8 and paid.",
    creatorIds: ["c16-pax"],
  },
];
