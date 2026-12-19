/**
 * Shared contract between the API (Arnab) and the screens (Sheetal).
 * Change this file only after posting the change in the slate board thread.
 *
 * Money is always integer cents with a currency. Unknown terms are null and
 * block acceptance. "No reuse" is an empty channels list, which is different
 * from unknown (null).
 */
import { z } from "zod";

// ---------- Basics ----------

export const Currency = z.enum(["USD"]);
export type Currency = z.infer<typeof Currency>;

export const Platform = z.enum(["instagram", "tiktok", "youtube"]);
export type Platform = z.infer<typeof Platform>;

export const Money = z.object({
  amountCents: z.number().int(),
  currency: Currency,
});
export type Money = z.infer<typeof Money>;

// ---------- Reply interpretation ----------

export const Intent = z.enum([
  "interested",
  "counter",
  "question",
  "rights_limit",
  "ambiguous",
  "decline",
  "opt_out",
  "withdrawal",
]);
export type Intent = z.infer<typeof Intent>;

export const EditField = z.enum([
  "feeCents",
  "postDate",
  "reuseDays",
  "reuseChannels",
  "adsAllowed",
  "exclusivity",
  "revisions",
  "deliverable",
]);
export type EditField = z.infer<typeof EditField>;

export const TermEdit = z.object({
  field: EditField,
  /** Normalized value: cents for money, ISO date for dates, number of days, boolean, or text. */
  value: z.union([z.number(), z.string(), z.boolean(), z.array(z.string())]),
  /** Exact words from the message that support this edit. Must appear verbatim. */
  quote: z.string(),
});
export type TermEdit = z.infer<typeof TermEdit>;

export const OpenQuestion = z.object({
  text: z.string(),
  quote: z.string(),
});
export type OpenQuestion = z.infer<typeof OpenQuestion>;

export const Interpretation = z.object({
  messageId: z.string(),
  offerId: z.string(),
  offerVersion: z.number().int(),
  intents: z.array(Intent),
  edits: z.array(TermEdit),
  questions: z.array(OpenQuestion),
  /** Lasting facts about the creator ("I never do paid ads"). Saved only if the manager agrees. */
  suggestedNotes: z.array(OpenQuestion),
  /** Non-empty means the manager must look before anything happens. */
  reviewReasons: z.array(z.string()),
  /** The model that read it ("claude", "adaption" or "gemini"), or "rules" for the deterministic fallback. */
  source: z.enum(["claude", "adaption", "gemini", "rules"]),
});
export type Interpretation = z.infer<typeof Interpretation>;

// ---------- Offer terms ----------

export const LineItem = z.object({
  label: z.string(),
  amountCents: z.number().int(),
});
export type LineItem = z.infer<typeof LineItem>;

export const Reuse = z.object({
  /** Empty list means "no reuse". */
  channels: z.array(z.string()),
  territory: z.string().nullable(),
  startDate: z.string().nullable(),
  days: z.number().int().nullable(),
});
export type Reuse = z.infer<typeof Reuse>;

export const Terms = z.object({
  currency: Currency,
  lineItems: z.array(LineItem),
  deliverable: z.string().nullable(),
  postDate: z.string().nullable(),
  revisions: z.number().int().nullable(),
  /** null means unknown, which blocks acceptance. */
  reuse: Reuse.nullable(),
  adsAllowed: z.boolean().nullable(),
  exclusivity: z.string().nullable(),
  approver: z.string().nullable(),
  editsAllowed: z.string().nullable(),
  disclosure: z.string().nullable(),
  cancellation: z.string().nullable(),
  paymentTrigger: z.string().nullable(),
});
export type Terms = z.infer<typeof Terms>;

// ---------- Offers ----------

export const OfferStatus = z.enum([
  "draft",
  "sent",
  "interested",
  "negotiating",
  "said_yes",
  "booked",
  "standby",
  "declined",
  "expired",
  "superseded",
  "withdrawn",
]);
export type OfferStatus = z.infer<typeof OfferStatus>;

/** Manager screen labels, from the plan. */
export const STATUS_LABEL: Record<OfferStatus, string> = {
  draft: "Suggested",
  sent: "Invited",
  interested: "Interested",
  negotiating: "Terms pending",
  said_yes: "Said yes",
  booked: "Booked",
  standby: "Standby",
  declined: "Declined",
  expired: "Expired",
  superseded: "Superseded",
  withdrawn: "Withdrawn",
};

export const OfferKind = z.enum(["firm", "interest_check"]);
export type OfferKind = z.infer<typeof OfferKind>;

export const OfferView = z.object({
  id: z.string(),
  campaignId: z.string(),
  slotId: z.string(),
  creatorId: z.string(),
  creatorName: z.string(),
  version: z.number().int(),
  kind: OfferKind,
  status: OfferStatus,
  statusLabel: z.string(),
  needsReview: z.boolean(),
  feeCents: z.number().int(),
  terms: Terms,
  /** Terms still unknown. Acceptance is blocked while this is non-empty. */
  missingTerms: z.array(z.string()),
  expiresAt: z.string().nullable(),
  sentAt: z.string().nullable(),
});
export type OfferView = z.infer<typeof OfferView>;

// ---------- Campaign and brief ----------

export const SourcedField = <T extends z.ZodTypeAny>(value: T) =>
  z.object({
    value: value.nullable(),
    /** Exact text from the brief this value came from, or null if missing. */
    source: z.string().nullable(),
  });

export const ExtractedSlot = z.object({
  platform: Platform,
  deliverable: z.string(),
  count: z.number().int().min(1),
});
export type ExtractedSlot = z.infer<typeof ExtractedSlot>;

export const ExtractedBrief = z.object({
  brand: SourcedField(z.string()),
  category: SourcedField(z.string()),
  audienceMarket: SourcedField(z.string()),
  slots: SourcedField(z.array(ExtractedSlot)),
  capCents: SourcedField(z.number().int()),
  /** True when the brief gave a range, so the cap is only an estimate until confirmed. */
  capIsRange: z.boolean(),
  deadline: SourcedField(z.string()),
  reuse: SourcedField(Reuse),
  adsAllowed: SourcedField(z.boolean()),
  exclusivity: SourcedField(z.string()),
  /** Things the manager must fill in once, for everyone. */
  missing: z.array(z.string()),
});
export type ExtractedBrief = z.infer<typeof ExtractedBrief>;

export const SlotView = z.object({
  id: z.string(),
  platform: Platform,
  deliverable: z.string(),
  postDate: z.string().nullable(),
  bookedOfferId: z.string().nullable(),
});
export type SlotView = z.infer<typeof SlotView>;

export const CreatorCard = z.object({
  id: z.string(),
  name: z.string(),
  handle: z.string(),
  bio: z.string(),
  platforms: z.array(Platform),
  niches: z.array(z.string()),
  audienceMarket: z.string(),
  minFeeCents: z.number().int().nullable(),
  quoteCents: z.number().int().nullable(),
  workSample: z.object({ title: z.string(), url: z.string(), format: z.string() }).nullable(),
  /** Notes the manager chose to save. */
  savedNotes: z.array(z.string()),
});
export type CreatorCard = z.infer<typeof CreatorCard>;

export const ScoreReason = z.object({
  factor: z.enum(["audience", "relevant_work", "format", "preferences"]),
  weight: z.number(),
  score: z.number(),
  reason: z.string(),
});

export const Eligibility = z.object({
  status: z.enum(["eligible", "blocked", "review"]),
  reasons: z.array(z.string()),
});

export const ScoredCreator = z.object({
  creatorId: z.string(),
  name: z.string(),
  platforms: z.array(Platform),
  fit: z.number(),
  reasons: z.array(ScoreReason),
  eligibility: Eligibility,
  warnings: z.array(z.string()),
});
export type ScoredCreator = z.infer<typeof ScoredCreator>;

export const MoneySummary = z.object({
  capCents: z.number().int().nullable(),
  capConfirmed: z.boolean(),
  fixedCostsCents: z.number().int(),
  /** Fees of the current best lineup (not money set aside). */
  projectedCents: z.number().int(),
  /** Fees of booked creators. Money is set aside only at booking. */
  setAsideCents: z.number().int(),
  remainingCents: z.number().int().nullable(),
});
export type MoneySummary = z.infer<typeof MoneySummary>;

export const ReviewItem = z.object({
  interpretationId: z.string(),
  offerId: z.string(),
  creatorName: z.string(),
  messageText: z.string(),
  intents: z.array(Intent),
  reviewReasons: z.array(z.string()),
  draftReply: z.string(),
});
export type ReviewItem = z.infer<typeof ReviewItem>;

/**
 * One message a creator sent, kept after the manager answers it. Newest last.
 * What the agency sent them is in `outbox`.
 */
export const CreatorMessage = z.object({
  id: z.string(),
  offerId: z.string(),
  offerVersion: z.number().int(),
  creatorId: z.string(),
  creatorName: z.string(),
  text: z.string(),
  channel: z.string(),
  receivedAt: z.string(),
  /** The reading, if the message was read. Empty when it was not read yet. */
  interpretationId: z.string().nullable(),
  intents: z.array(Intent),
  reviewReasons: z.array(z.string()),
  /** True once a later offer version answered it. */
  resolved: z.boolean(),
});
export type CreatorMessage = z.infer<typeof CreatorMessage>;

export const OutboxItem = z.object({
  id: z.string(),
  offerId: z.string().nullable(),
  creatorName: z.string(),
  kind: z.enum(["invite", "reminder", "reply", "booking", "standby", "brand"]),
  body: z.string(),
  status: z.enum(["queued", "sent", "cancelled", "failed"]),
  cancelReason: z.string().nullable(),
  createdAt: z.string(),
});
export type OutboxItem = z.infer<typeof OutboxItem>;

export const CampaignView = z.object({
  id: z.string(),
  name: z.string(),
  briefText: z.string(),
  brief: ExtractedBrief,
  currency: Currency,
  slots: z.array(SlotView),
  creators: z.array(CreatorCard),
  offers: z.array(OfferView),
  money: MoneySummary,
  reviewItems: z.array(ReviewItem),
  /** Every creator message on this campaign, answered or not, oldest first. */
  messages: z.array(CreatorMessage),
  outbox: z.array(OutboxItem),
  pinnedCreatorIds: z.array(z.string()),
  excludedCreatorIds: z.array(z.string()),
  exportStale: z.boolean(),
  /** The pretend CRM deal this campaign came from, if any. */
  crmDealId: z.string().nullable(),
  savePlans: z.array(z.lazy(() => SavePlanView)),
  /** Suggested notes waiting for the manager's decision ("Remember this for next time?"). */
  suggestedNotes: z.array(z.lazy(() => NoteView)),
});
export type CampaignView = z.infer<typeof CampaignView>;

// ---------- Lineup ----------

export const LineupPick = z.object({
  slotId: z.string(),
  platform: Platform,
  creatorId: z.string(),
  creatorName: z.string(),
  feeCents: z.number().int(),
  fit: z.number(),
  locked: z.boolean(),
  /** Why this creator changed from the previous best lineup, if they did. */
  changeReason: z.string().nullable(),
});
export type LineupPick = z.infer<typeof LineupPick>;

export const Lineup = z.object({
  picks: z.array(LineupPick),
  feesCents: z.number().int(),
  totalCents: z.number().int(),
});
export type Lineup = z.infer<typeof Lineup>;

export const Gap = z.object({
  overCapCents: z.number().int().nullable(),
  /** Plain explanation, e.g. "$400 over with Lee". */
  explanation: z.string(),
  lineup: Lineup.nullable(),
  missingPlatforms: z.array(Platform),
});
export type Gap = z.infer<typeof Gap>;

export const LineupResponse = z.object({
  /** Who to invite: the best lineup plus at least one backup per platform. */
  invite: z.array(z.object({ creatorId: z.string(), creatorName: z.string(), role: z.enum(["pick", "backup"]), platform: Platform })),
  best: Lineup.nullable(),
  standby: z.array(z.object({ creatorId: z.string(), creatorName: z.string(), reason: z.string() })),
  cheapest: Lineup.nullable(),
  gap: Gap.nullable(),
  candidates: z.array(ScoredCreator),
  /** "no result found" on solver timeout. Never "impossible". */
  solverStatus: z.enum(["optimal", "infeasible", "no_result"]),
});
export type LineupResponse = z.infer<typeof LineupResponse>;

// ---------- Brand view ----------

export const BrandView = z.object({
  campaignName: z.string(),
  generatedAt: z.string(),
  approvedBy: z.string(),
  stale: z.boolean(),
  /** One total price for the brand. No per-creator fees, notes or messages. */
  totalPrice: Money,
  creators: z.array(
    z.object({
      name: z.string(),
      handle: z.string(),
      bio: z.string(),
      platform: Platform,
      deliverable: z.string(),
      workSampleUrl: z.string().nullable(),
      postDate: z.string().nullable(),
      rights: z.string(),
      status: z.enum(["Booked", "Terms pending", "Proposed"]),
    }),
  ),
});
export type BrandView = z.infer<typeof BrandView>;

// ---------- Deal activity (creator team only) ----------
/** One line in a deal's history, newest first. Creator team only: it can name fees and quote creators. */
export const ActivityItem = z.object({
  at: z.string(),
  actor: z.enum(["manager", "creator", "brand", "slate"]),
  creatorName: z.string().nullable(),
  text: z.string(),
  /** The creator's own words, when the line is a reply. */
  quote: z.string().nullable(),
});
export type ActivityItem = z.infer<typeof ActivityItem>;
export const ActivityView = z.object({ items: z.array(ActivityItem) });
export type ActivityView = z.infer<typeof ActivityView>;

// ---------- Creator phone ----------

/** GET /api/phone: every invited creator in this session, grouped by deal, for the demo phone window. */
export const PhoneCreator = z.object({
  creatorId: z.string(),
  name: z.string(),
  handle: z.string(),
  offerId: z.string(),
  offerVersion: z.number().int(),
  status: OfferStatus,
  statusLabel: z.string(),
  needsReview: z.boolean(),
  /** The private link from the newest invite, e.g. "/o/abc". */
  path: z.string(),
  invitedAt: z.string(),
});
export type PhoneCreator = z.infer<typeof PhoneCreator>;

export const PhoneView = z.object({
  deals: z.array(
    z.object({
      campaignId: z.string(),
      name: z.string(),
      brand: z.string(),
      creators: z.array(PhoneCreator),
    }),
  ),
});
export type PhoneView = z.infer<typeof PhoneView>;

export const CreatorOfferView = z.object({
  offer: OfferView,
  brandName: z.string(),
  matchReason: z.string(),
  workSample: z.object({ title: z.string(), url: z.string() }).nullable(),
  notice: z.string(),
  canConfirm: z.boolean(),
  /** Set on version 2 and later: what changed since the version before. */
  changedFrom: z
    .object({
      version: z.number().int(),
      changes: z.array(z.object({ field: z.string(), from: z.string(), to: z.string() })),
    })
    .nullable(),
  /** The manager's words that came with this version (version 2 and later). */
  managerMessage: z.string().nullable(),
  /** The creator's latest message about this version, so "sent" survives a reload. */
  lastMessage: z.object({ text: z.string(), sentAt: z.string() }).nullable(),
  /** Set when this link is for an older version. The creator sees what changed. */
  stale: z
    .object({
      currentVersion: z.number().int(),
      changes: z.array(z.object({ field: z.string(), from: z.string(), to: z.string() })),
    })
    .nullable(),
});
export type CreatorOfferView = z.infer<typeof CreatorOfferView>;

export const FINAL_CHOICE_NOTICE =
  "The manager makes the final choice. You are booked only when you get a booking message.";

// ---------- API requests ----------

export const CreateCampaignRequest = z.object({ briefText: z.string().min(1).max(20000) });

export const PatchCampaignRequest = z.object({
  capCents: z.number().int().positive().optional(),
  capConfirmed: z.boolean().optional(),
  fixedCostsCents: z.number().int().min(0).optional(),
  pinCreatorIds: z.array(z.string()).optional(),
  excludeCreatorIds: z.array(z.string()).optional(),
  /** Missing brief details filled in once, for everyone. */
  briefFields: z
    .object({
      deadline: z.string().optional(),
      reuse: Reuse.optional(),
      adsAllowed: z.boolean().optional(),
      exclusivity: z.string().optional(),
    })
    .optional(),
});

export const CreateOfferRequest = z.object({
  campaignId: z.string(),
  creatorId: z.string(),
  slotId: z.string(),
  kind: OfferKind.default("firm"),
  /** For a new version of an existing offer. */
  previousOfferId: z.string().optional(),
  lineItems: z.array(LineItem).optional(),
  termOverrides: Terms.partial().optional(),
});

export const ApproveOfferRequest = z.object({
  eventKey: z.string().min(8),
  expectedVersion: z.number().int(),
  /** Optional edited reply text to send with the offer. */
  message: z.string().max(4000).optional(),
});

export const ReplyRequest = z.object({
  text: z.string().min(1).max(4000),
  channel: z.enum(["text", "voice", "tap"]).default("text"),
  eventKey: z.string().min(8),
});

export const ConfirmRequest = z.object({
  offerVersion: z.number().int(),
  eventKey: z.string().min(8),
});

/** POST /api/campaigns/:id/what-if. Saves and sends nothing. */
export const WhatIfRequest = z.object({
  creatorId: z.string(),
  feeCents: z.number().int().positive(),
});
export type WhatIfRequest = z.infer<typeof WhatIfRequest>;
export const WhatIfResponse = z.object({
  best: Lineup.nullable(),
  totalCents: z.number().int().nullable(),
  gap: Gap.nullable(),
});
export type WhatIfResponse = z.infer<typeof WhatIfResponse>;

export const BookRequest = z.object({
  offerIds: z.array(z.string()).min(1),
  eventKey: z.string().min(8),
});

export const CorrectRequest = z.object({
  intents: z.array(Intent).optional(),
  edits: z.array(TermEdit).optional(),
  note: z.string().min(1),
});

/** Error bodies: 409 stale version or slot taken (with latest state), 410 expired link, 422 invalid or missing terms. */
export const ApiError = z.object({
  error: z.object({
    code: z.enum(["stale_version", "slot_taken", "over_cap", "expired_link", "invalid_terms", "not_found", "forbidden", "bad_request", "conflict"]),
    message: z.string(),
  }),
  latest: z.unknown().optional(),
});
export type ApiError = z.infer<typeof ApiError>;

// ---------- Pretend CRM ----------

export const CrmEvidence = z.object({
  kind: z.enum(["work_sample", "preference", "restriction", "contract"]),
  title: z.string(),
  url: z.string().nullable().optional(),
  format: z.string().nullable().optional(),
  categories: z.array(z.string()),
  territory: z.string().nullable().optional(),
  channels: z.array(z.string()).nullable().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  source: z.string(),
});

export const CrmCreator = z.object({
  id: z.string(),
  name: z.string(),
  handle: z.string(),
  bio: z.string(),
  platforms: z.array(Platform),
  niches: z.array(z.string()),
  formats: z.array(z.string()),
  audienceMarket: z.string(),
  audienceMarketShare: z.number().int().min(0).max(100).nullable(),
  /** Rate the creator confirmed to the agency. */
  rateCents: z.number().int().positive().nullable(),
  minFeeCents: z.number().int().positive().nullable(),
  /** Work samples, preferences, restrictions and signed contracts. */
  evidence: z.array(CrmEvidence),
});
export type CrmCreator = z.infer<typeof CrmCreator>;

export const CrmDeal = z.object({
  id: z.string(),
  stage: z.string(),
  name: z.string(),
  brand: z.string(),
  /** Comma-separated, e.g. "running, footwear". */
  category: z.string().nullable(),
  audienceMarket: z.string().nullable(),
  capCents: z.number().int().positive().nullable(),
  capConfirmed: z.boolean(),
  fixedCostsCents: z.number().int().min(0),
  deadline: z.string().nullable(),
  deliverables: z.array(z.object({ platform: Platform, deliverable: z.string(), count: z.number().int().min(1), postDate: z.string().nullable() })),
  /** Null when the deal is vague about reuse, such as "digital usage". */
  reuse: Reuse.nullable(),
  adsAllowed: z.boolean().nullable(),
  exclusivity: z.string().nullable(),
  /** The agency's standard terms for this deal. Null fields are asked once. */
  terms: z.object({
    revisions: z.number().int().nullable(),
    approver: z.string().nullable(),
    editsAllowed: z.string().nullable(),
    disclosure: z.string().nullable(),
    cancellation: z.string().nullable(),
    paymentTrigger: z.string().nullable(),
  }),
  notes: z.string(),
  creatorIds: z.array(z.string()),
});
export type CrmDeal = z.infer<typeof CrmDeal>;

/** GET /api/crm */
export const CrmResponse = z.object({
  /** No longer sent. Kept optional so older readers don't break. */
  notice: z.string().optional(),
  deals: z.array(CrmDeal.extend({ importedCampaignId: z.string().nullable() })),
  creators: z.array(CrmCreator),
});
export type CrmResponse = z.infer<typeof CrmResponse>;

/** POST /api/campaigns/import: a deal from the pretend CRM by id, or a full deal and roster (for the SDK). */
export const ImportRequest = z.union([
  z.object({ crmDealId: z.string() }),
  z.object({ deal: CrmDeal, creators: z.array(CrmCreator) }),
]);
export type ImportRequest = z.infer<typeof ImportRequest>;

// ---------- Save the deal ----------

export const SaveOptionKind = z.enum(["use_backup", "raise_budget", "lower_offer", "fewer_videos", "change_terms"]);
export type SaveOptionKind = z.infer<typeof SaveOptionKind>;

export const SaveOption = z.object({
  /** Stable for the same campaign state. Send it back to create a plan. */
  id: z.string(),
  kind: SaveOptionKind,
  /** Fixed wording from code, e.g. "Ask the brand for $400 more". */
  summary: z.string(),
  creatorId: z.string().nullable(),
  creatorName: z.string().nullable(),
  /** How far over the cap the deal is now. */
  gapCents: z.number().int(),
  /** Brand's total price if this option goes ahead. */
  newTotalCents: z.number().int(),
  newCapCents: z.number().int().nullable(),
  /** Creator fee in this option, when a creator is involved. */
  offerFeeCents: z.number().int().nullable(),
  /** Null when nobody else has to agree: the manager can book now. */
  needsYesFrom: z.enum(["creator", "brand"]).nullable(),
  /** Editable draft of the one message this option sends. Null when nothing is sent. */
  draftMessage: z.string().nullable(),
});
export type SaveOption = z.infer<typeof SaveOption>;

export const SaveOptionsResponse = z.object({
  /** Fixed wording: who left and what it does to the budget. */
  situation: z.string().nullable(),
  usedCents: z.number().int(),
  leftCents: z.number().int().nullable(),
  options: z.array(SaveOption),
});
export type SaveOptionsResponse = z.infer<typeof SaveOptionsResponse>;

export const SavePlanRequest = z.object({
  /** SaveOption.id from GET save-options. */
  option: z.string(),
  /** The manager's approved message. Defaults to the draft. */
  message: z.string().max(4000).optional(),
  eventKey: z.string().min(8),
});

export const SavePlanView = z.object({
  id: z.string(),
  kind: SaveOptionKind,
  option: SaveOption,
  status: z.enum(["waiting", "agreed", "declined", "done"]),
  message: z.string().nullable(),
  offerId: z.string().nullable(),
  createdAt: z.string(),
  answeredAt: z.string().nullable(),
});
export type SavePlanView = z.infer<typeof SavePlanView>;

export const BrandAnswerRequest = z.object({
  agreed: z.boolean(),
  eventKey: z.string().min(8),
});

// ---------- Creator memory ----------

export const NoteView = z.object({
  id: z.string(),
  creatorId: z.string(),
  creatorName: z.string(),
  text: z.string(),
  quote: z.string().nullable(),
  status: z.enum(["suggested", "saved", "dismissed"]),
  createdAt: z.string(),
});
export type NoteView = z.infer<typeof NoteView>;

/** POST /api/notes/:id */
export const NoteDecisionRequest = z.object({ decision: z.enum(["save", "dismiss"]) });

// ---------- Brand team view ----------

/**
 * GET /api/campaigns/:id/brand-team. Built from an allowlist: no creator fee,
 * message, note or cost reserve. changes, risks and waitingOnBrand are fixed
 * wording from code, never creator messages or AI text.
 */
export const BrandTeamView = z.object({
  campaign: z.string(),
  brand: z.string(),
  status: z.string(),
  booked: z.array(z.object({ name: z.string(), deliverable: z.string(), postDate: z.string().nullable() })),
  slotsFilled: z.number().int(),
  slotsTotal: z.number().int(),
  /** The brand's total price for the current plan. */
  totalCents: z.number().int(),
  capCents: z.number().int().nullable(),
  changes: z.array(z.string()),
  risks: z.array(z.string()),
  waitingOnBrand: z.array(z.string()),
  generatedAt: z.string(),
});
export type BrandTeamView = z.infer<typeof BrandTeamView>;

// ---------- SDK ----------

/** POST /api/replies (SDK processReply). Never confirms or books. */
export const ProcessReplyRequest = z.object({
  campaignId: z.string(),
  creatorId: z.string(),
  text: z.string().min(1).max(4000),
  channel: z.enum(["text", "email", "voice"]).default("email"),
  eventKey: z.string().min(8),
});
export type ProcessReplyRequest = z.input<typeof ProcessReplyRequest>;
export const ProcessReplyResponse = z.object({
  offerId: z.string(),
  interpretationId: z.string(),
  interpretation: Interpretation,
  status: OfferStatus,
});
export type ProcessReplyResponse = z.infer<typeof ProcessReplyResponse>;
