import { sql } from "drizzle-orm";
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import type { ExtractedBrief, Interpretation, SaveOption, Terms } from "@/contracts";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** One resettable demo per judge. Every campaign belongs to one. */
export const session = pgTable("session", {
  id: id(),
  createdAt: createdAt(),
});

export const creator = pgTable(
  "creator",
  {
    id: id(),
    sessionId: text("session_id").notNull().references(() => session.id, { onDelete: "cascade" }),
    /** Stable key from the seed or starter data, used for tie-breaks. */
    key: text("key").notNull(),
    name: text("name").notNull(),
    handle: text("handle").notNull(),
    bio: text("bio").notNull(),
    platforms: jsonb("platforms").$type<string[]>().notNull(),
    niches: jsonb("niches").$type<string[]>().notNull(),
    formats: jsonb("formats").$type<string[]>().notNull(),
    audienceMarket: text("audience_market").notNull(),
    /** Share of audience in the main market, 0-1. Null when unknown. */
    audienceMarketShare: integer("audience_market_share_pct"),
    minFeeCents: integer("min_fee_cents"),
    /** Creator-confirmed quote for a standard deliverable. */
    quoteCents: integer("quote_cents"),
    currency: text("currency").notNull().default("USD"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("creator_session_key").on(t.sessionId, t.key)],
);

/** Work samples, preferences, restrictions and contracts, each with its source. */
export const evidence = pgTable("evidence", {
  id: id(),
  creatorId: text("creator_id").notNull().references(() => creator.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["work_sample", "preference", "restriction", "contract"] }).notNull(),
  title: text("title").notNull(),
  url: text("url"),
  format: text("format"),
  categories: jsonb("categories").$type<string[]>().notNull().default([]),
  territory: text("territory"),
  channels: jsonb("channels").$type<string[]>(),
  startDate: text("start_date"),
  endDate: text("end_date"),
  source: text("source").notNull(),
  reviewer: text("reviewer"),
  createdAt: createdAt(),
});

export const campaign = pgTable("campaign", {
  id: id(),
  sessionId: text("session_id").notNull().references(() => session.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  /** The pretend CRM deal this campaign was imported from, if any. */
  crmDealId: text("crm_deal_id"),
  briefText: text("brief_text").notNull(),
  brief: jsonb("brief").$type<ExtractedBrief>().notNull(),
  capCents: integer("cap_cents"),
  capConfirmed: boolean("cap_confirmed").notNull().default(false),
  fixedCostsCents: integer("fixed_costs_cents").notNull().default(0),
  currency: text("currency").notNull().default("USD"),
  owner: text("owner").notNull().default("Talent manager"),
  pinnedCreatorIds: jsonb("pinned_creator_ids").$type<string[]>().notNull().default([]),
  excludedCreatorIds: jsonb("excluded_creator_ids").$type<string[]>().notNull().default([]),
  /** Keys of the creators this campaign may use (a CRM deal's roster). Null: every creator in the session. */
  creatorKeys: jsonb("creator_keys").$type<string[]>(),
  /** Default terms every offer starts from. */
  baseTerms: jsonb("base_terms").$type<Terms>().notNull(),
  createdAt: createdAt(),
});

export const slot = pgTable("slot", {
  id: id(),
  campaignId: text("campaign_id").notNull().references(() => campaign.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  platform: text("platform").notNull(),
  deliverable: text("deliverable").notNull(),
  postDate: text("post_date"),
  /** Set when the brand agrees to go ahead with fewer videos. A dropped slot is never filled. */
  dropped: boolean("dropped").notNull().default(false),
});

/**
 * One row per offer version. A new version supersedes the previous one and the
 * old link stops working. Sent terms never change.
 */
export const offer = pgTable(
  "offer",
  {
    id: id(),
    campaignId: text("campaign_id").notNull().references(() => campaign.id, { onDelete: "cascade" }),
    slotId: text("slot_id").notNull().references(() => slot.id, { onDelete: "cascade" }),
    creatorId: text("creator_id").notNull().references(() => creator.id, { onDelete: "cascade" }),
    /** Shared by all versions of the same offer. */
    threadId: text("thread_id").notNull(),
    version: integer("version").notNull(),
    kind: text("kind", { enum: ["firm", "interest_check"] }).notNull().default("firm"),
    status: text("status").notNull(),
    needsReview: boolean("needs_review").notNull().default(false),
    terms: jsonb("terms").$type<Terms>().notNull(),
    feeCents: integer("fee_cents").notNull(),
    tokenHash: text("token_hash"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    saidYesAt: timestamp("said_yes_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("offer_thread_version").on(t.threadId, t.version),
    uniqueIndex("offer_token_hash").on(t.tokenHash),
    index("offer_campaign").on(t.campaignId),
  ],
);

export const message = pgTable(
  "message",
  {
    id: id(),
    offerId: text("offer_id").notNull().references(() => offer.id, { onDelete: "cascade" }),
    offerVersion: integer("offer_version").notNull(),
    text: text("text").notNull(),
    channel: text("channel").notNull(),
    uniqueKey: text("unique_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("message_unique_key").on(t.uniqueKey)],
);

export const interpretation = pgTable("interpretation", {
  id: id(),
  messageId: text("message_id").notNull().references(() => message.id, { onDelete: "cascade" }),
  offerId: text("offer_id").notNull().references(() => offer.id, { onDelete: "cascade" }),
  data: jsonb("data").$type<Interpretation>().notNull(),
  resolved: boolean("resolved").notNull().default(false),
  correctionNote: text("correction_note"),
  createdAt: createdAt(),
});

/** Money set aside for a booked slot. Created only at booking. One active row per slot. */
export const allocation = pgTable(
  "allocation",
  {
    id: id(),
    slotId: text("slot_id").notNull().references(() => slot.id, { onDelete: "cascade" }),
    offerId: text("offer_id").notNull().references(() => offer.id, { onDelete: "cascade" }),
    amountCents: integer("amount_cents").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("allocation_one_active_per_slot").on(t.slotId).where(sql`${t.active}`)],
);

/** Append-only history. The unique key makes retries return the first result. */
export const event = pgTable(
  "event",
  {
    id: id(),
    campaignId: text("campaign_id").references(() => campaign.id, { onDelete: "cascade" }),
    offerId: text("offer_id"),
    uniqueKey: text("unique_key").notNull(),
    actor: text("actor").notNull(),
    type: text("type").notNull(),
    reason: text("reason"),
    result: jsonb("result"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("event_unique_key").on(t.uniqueKey)],
);

export const outbox = pgTable(
  "outbox",
  {
    id: id(),
    campaignId: text("campaign_id").notNull().references(() => campaign.id, { onDelete: "cascade" }),
    offerId: text("offer_id").references(() => offer.id, { onDelete: "cascade" }),
    /** Null for messages to the brand. */
    creatorId: text("creator_id").references(() => creator.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["invite", "reminder", "reply", "booking", "standby", "brand"] }).notNull(),
    body: text("body").notNull(),
    status: text("status", { enum: ["queued", "sent", "cancelled", "failed"] }).notNull().default("queued"),
    deliveryKey: text("delivery_key").notNull(),
    sendAfter: timestamp("send_after", { withTimezone: true }).notNull().defaultNow(),
    cancelReason: text("cancel_reason"),
    attempts: integer("attempts").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("outbox_delivery_key").on(t.deliveryKey)],
);

export const suppression = pgTable("suppression", {
  id: id(),
  creatorId: text("creator_id").notNull().references(() => creator.id, { onDelete: "cascade" }),
  /** "all" or a brand name. */
  scope: text("scope").notNull(),
  reason: text("reason").notNull(),
  createdAt: createdAt(),
});

export const brandExport = pgTable("brand_export", {
  id: id(),
  campaignId: text("campaign_id").notNull().references(() => campaign.id, { onDelete: "cascade" }),
  data: jsonb("data").notNull(),
  approvedBy: text("approved_by").notNull(),
  stale: boolean("stale").notNull().default(false),
  createdAt: createdAt(),
});

/**
 * "Save the deal": the option the manager picked, the one approved message,
 * and whose yes is still needed.
 */
export const savePlan = pgTable("save_plan", {
  id: id(),
  campaignId: text("campaign_id").notNull().references(() => campaign.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  option: jsonb("option").$type<SaveOption>().notNull(),
  status: text("status", { enum: ["waiting", "agreed", "declined", "done"] }).notNull(),
  message: text("message"),
  /** The new offer sent by this plan, for a lower offer to a creator. */
  offerId: text("offer_id").references(() => offer.id, { onDelete: "set null" }),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/**
 * Creator memory. A note suggested from a reply is not kept until the manager
 * saves it. Notes never reach the brand team or the brand.
 */
export const note = pgTable("note", {
  id: id(),
  creatorId: text("creator_id").notNull().references(() => creator.id, { onDelete: "cascade" }),
  campaignId: text("campaign_id").references(() => campaign.id, { onDelete: "set null" }),
  interpretationId: text("interpretation_id").references(() => interpretation.id, { onDelete: "set null" }),
  text: text("text").notNull(),
  /** The creator's exact words the note came from. */
  quote: text("quote"),
  status: text("status", { enum: ["suggested", "saved", "dismissed"] }).notNull().default("suggested"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/**
 * API keys for the SDK. Each key acts for one session, like the manager's
 * cookie. Only a hash is stored; the key is shown once.
 */
export const apiKey = pgTable(
  "api_key",
  {
    id: id(),
    sessionId: text("session_id").notNull().references(() => session.id, { onDelete: "cascade" }),
    keyHash: text("key_hash").notNull(),
    label: text("label").notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("api_key_hash").on(t.keyHash)],
);
