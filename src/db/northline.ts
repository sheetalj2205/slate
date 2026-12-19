/**
 * Synthetic Northline demo data. Every name, brand and number is invented.
 * Numbers follow the build plan: $12,000 cap, $1,000 fixed costs,
 * Ari $3,400, Maya $4,200 (counters $4,800), Jo $3,300, Sam $2,700, Lee $3,200.
 */
import type { Terms } from "@/contracts";
import type { EvidenceInput } from "@/server/match/types";

export const NORTHLINE_BRIEF = `Northline is launching the Ridge trail running shoe in the US.
We need two Instagram Reels and one TikTok, posted by February 15, 2027.
Approved all-in budget: $12,000.
Creators may allow 30 days of US organic reuse. Paid ads and exclusivity are not included.
Show the lacing system on a short run. Northline's brand team approves the content.`;

export const NORTHLINE_CAMPAIGN = {
  name: "Northline Ridge launch",
  capCents: 1_200_000,
  capConfirmed: true,
  fixedCostsCents: 100_000,
  startDate: "2027-01-15",
  endDate: "2027-02-15",
  categoryKeywords: ["running", "footwear"],
  audienceMarket: "US",
  slots: [
    { platform: "instagram", deliverable: "1 Instagram Reel", postDate: "2027-02-12" },
    { platform: "instagram", deliverable: "1 Instagram Reel", postDate: "2027-02-12" },
    { platform: "tiktok", deliverable: "1 TikTok video", postDate: "2027-02-12" },
  ],
};

/** Starting terms for every Northline offer. The fee line items are set per creator. */
export function northlineBaseTerms(): Terms {
  return {
    currency: "USD",
    lineItems: [],
    deliverable: null,
    postDate: "2027-02-12",
    revisions: 1,
    reuse: { channels: ["organic social"], territory: "US", startDate: "2027-02-12", days: 30 },
    adsAllowed: false,
    exclusivity: "None",
    approver: "Northline brand team",
    editsAllowed: "Northline may request one round of edits. The creator keeps the final cut.",
    disclosure: "#ad in the caption and the platform's paid-partnership label",
    cancellation: "50% fee if Northline cancels after the content is approved",
    paymentTrigger: "Paid within 30 days of the approved post going live",
  };
}

/** Reuse is always $800 of the creator fee; the rest is the post fee. */
export const REUSE_FEE_CENTS = 80_000;

export type SeedCreator = {
  key: string;
  name: string;
  handle: string;
  bio: string;
  platforms: string[];
  niches: string[];
  formats: string[];
  audienceMarket: string;
  audienceMarketShare: number | null;
  minFeeCents: number | null;
  quoteCents: number | null;
  evidence: EvidenceInput[];
};

const src = "Synthetic seed, reviewed Dec 18 2026";

export const NORTHLINE_CREATORS: SeedCreator[] = [
  {
    key: "c01-ari",
    name: "Ari",
    handle: "@ari.runs",
    bio: "Trail runner in Colorado. Shoe reviews and race-day vlogs.",
    platforms: ["instagram"],
    niches: ["running", "outdoors"],
    formats: ["reel"],
    audienceMarket: "US",
    audienceMarketShare: 78,
    minFeeCents: 300_000,
    quoteCents: 340_000,
    evidence: [
      { kind: "work_sample", title: "Trail shoe test on a wet descent", url: "https://example.com/ari/trail-shoe-test", format: "reel", categories: ["running", "footwear"], source: src },
      { kind: "preference", title: "Wants running and outdoor gear work", categories: ["running", "outdoors"], source: "Manager call, Nov 2026" },
    ],
  },
  {
    key: "c02-maya",
    name: "Maya",
    handle: "@maya.miles",
    bio: "Marathoner and coach. Honest gear reviews.",
    platforms: ["instagram"],
    niches: ["running"],
    formats: ["reel"],
    audienceMarket: "US",
    audienceMarketShare: 71,
    minFeeCents: 400_000,
    quoteCents: 420_000,
    evidence: [
      { kind: "work_sample", title: "Trail shoe review: fit and grip", url: "https://example.com/maya/trail-shoe-review", format: "reel", categories: ["running", "footwear"], source: src },
      { kind: "preference", title: "Prefers running brands", categories: ["running"], source: "Creator form, Oct 2026" },
    ],
  },
  {
    key: "c03-jo",
    name: "Jo",
    handle: "@jo.trails",
    bio: "Ultra runner. Long days in the mountains.",
    platforms: ["tiktok"],
    niches: ["running", "hiking"],
    formats: ["tiktok_video"],
    audienceMarket: "US",
    audienceMarketShare: 70,
    minFeeCents: 300_000,
    quoteCents: 330_000,
    evidence: [
      { kind: "work_sample", title: "50k race morning routine", url: "https://example.com/jo/50k-morning", format: "tiktok_video", categories: ["running"], source: src },
      { kind: "preference", title: "Likes running and hiking partners", categories: ["running", "hiking"], source: "Creator form, Sep 2026" },
    ],
  },
  {
    key: "c04-lee",
    name: "Lee",
    handle: "@lee.strides",
    bio: "Weekend runner. Easy-pace vlogs and city routes.",
    platforms: ["tiktok"],
    niches: ["running"],
    formats: ["tiktok_video"],
    audienceMarket: "US",
    audienceMarketShare: 58,
    minFeeCents: 280_000,
    quoteCents: 320_000,
    evidence: [
      { kind: "work_sample", title: "Sunday long run vlog", url: "https://example.com/lee/long-run-vlog", format: "tiktok_video", categories: ["running"], source: src },
    ],
  },
  {
    key: "c05-sam",
    name: "Sam",
    handle: "@sam.sprints",
    bio: "Track and road runner. Short, punchy running tutorials.",
    platforms: ["tiktok"],
    niches: ["running", "fitness"],
    formats: ["tiktok_video"],
    audienceMarket: "US",
    audienceMarketShare: 64,
    minFeeCents: 250_000,
    quoteCents: 270_000,
    evidence: [
      { kind: "work_sample", title: "10-minute running warm-up", url: "https://example.com/sam/running-warmup", format: "tiktok_video", categories: ["running"], source: src },
      { kind: "preference", title: "Wants running brand partners", categories: ["running"], source: "Creator form, Nov 2026" },
    ],
  },
  {
    key: "c06-nia",
    name: "Nia",
    handle: "@nia.outdoors",
    bio: "Hiker and camper. Boots, packs and trail food.",
    platforms: ["instagram"],
    niches: ["hiking", "outdoors"],
    formats: ["reel"],
    audienceMarket: "US",
    audienceMarketShare: 64,
    minFeeCents: 350_000,
    quoteCents: 390_000,
    evidence: [
      { kind: "work_sample", title: "Breaking in hiking boots", url: "https://example.com/nia/hiking-boots", format: "reel", categories: ["hiking", "footwear"], source: src },
    ],
  },
  {
    key: "c07-rex",
    name: "Rex",
    handle: "@rex.lifts",
    bio: "Strength coach who runs on weekends.",
    platforms: ["instagram"],
    niches: ["fitness", "running"],
    formats: ["reel"],
    audienceMarket: "US",
    audienceMarketShare: 75,
    minFeeCents: 250_000,
    quoteCents: 300_000,
    evidence: [
      { kind: "work_sample", title: "Leg day to long run", url: "https://example.com/rex/leg-day", format: "reel", categories: ["fitness", "running"], source: src },
      {
        kind: "contract",
        title: "Stride Athletics running footwear exclusivity",
        categories: ["footwear", "running"],
        territory: "US",
        startDate: "2026-10-01",
        endDate: "2027-03-31",
        source: "Signed agreement on file, Oct 2026",
      },
    ],
  },
];
