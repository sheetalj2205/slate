/** Plain inputs for matching, so the app, the tests and the Arena script share one code path. */

export type EvidenceInput = {
  kind: "work_sample" | "preference" | "restriction" | "contract";
  title: string;
  url?: string | null;
  format?: string | null;
  categories: string[];
  territory?: string | null;
  channels?: string[] | null;
  startDate?: string | null;
  endDate?: string | null;
  source: string;
};

export type CreatorInput = {
  id: string;
  key: string;
  name: string;
  platforms: string[];
  niches: string[];
  formats: string[];
  audienceMarket: string;
  /** Percent of audience in the main market, 0-100, or null if unknown. */
  audienceMarketShare: number | null;
  minFeeCents: number | null;
  quoteCents: number | null;
  evidence: EvidenceInput[];
  optedOut: boolean;
};

export type BriefInput = {
  brand: string;
  /** Keywords such as "running", "footwear". */
  categoryKeywords: string[];
  audienceMarket: string;
  /** Campaign window, ISO dates. */
  startDate: string | null;
  endDate: string | null;
  contentOnly: boolean;
};

export type SlotInput = { id: string; platform: string; deliverable: string };

export type CandidateInput = {
  creatorId: string;
  name: string;
  key: string;
  platforms: string[];
  fit: number;
  /** What this creator would cost now: a counter, the current offer, or their quote. */
  feeCents: number;
  /** Slot this creator is booked into, which the solver must keep. */
  lockedSlotId?: string | null;
  pinned?: boolean;
};
