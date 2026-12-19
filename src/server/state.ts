import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { DbOrTx } from "@/db/client";
import { allocation, brandExport, campaign, creator, evidence, interpretation, message, note, offer, outbox, savePlan, slot, suppression } from "@/db/schema";
import type { CampaignView, CreatorCard, Interpretation, OfferStatus, OfferView, ReviewItem, SaveOptionKind, SavePlanView, Terms } from "@/contracts";
import { STATUS_LABEL } from "@/contracts";
import { CRM_DEALS } from "@/db/crm";
import { notFound } from "./errors";
import { categoryKeywords } from "./ai/briefReader";
import type { BriefInput, CreatorInput } from "./match/types";
import { buildLineup } from "./match/lineup";
import { draftReply } from "./offers/drafts";

export type OfferRow = typeof offer.$inferSelect;
export type CampaignRow = typeof campaign.$inferSelect;

export const TERMINAL: OfferStatus[] = ["declined", "expired", "superseded", "withdrawn"];
/** Statuses where the creator is still in the running. */
export const ACTIVE: OfferStatus[] = ["draft", "sent", "interested", "negotiating", "said_yes", "booked", "standby"];

export function missingTerms(t: Terms): string[] {
  const out: string[] = [];
  if (!t.lineItems.length) out.push("fee");
  const fields: Array<keyof Terms> = ["deliverable", "postDate", "revisions", "reuse", "adsAllowed", "exclusivity", "approver", "editsAllowed", "disclosure", "cancellation", "paymentTrigger"];
  for (const f of fields) if (t[f] == null) out.push(f);
  if (t.reuse && t.reuse.channels.length > 0 && (t.reuse.days == null || t.reuse.territory == null)) out.push("reuse details");
  return out;
}

export function toOfferView(o: OfferRow, creatorName: string): OfferView {
  const status = o.status as OfferStatus;
  return {
    id: o.id,
    campaignId: o.campaignId,
    slotId: o.slotId,
    creatorId: o.creatorId,
    creatorName,
    version: o.version,
    kind: o.kind,
    status,
    statusLabel: STATUS_LABEL[status],
    needsReview: o.needsReview,
    feeCents: o.feeCents,
    terms: o.terms,
    missingTerms: missingTerms(o.terms),
    expiresAt: o.expiresAt?.toISOString() ?? null,
    sentAt: o.sentAt?.toISOString() ?? null,
  };
}

export async function getCampaignRow(db: DbOrTx, sessionId: string, campaignId: string): Promise<CampaignRow> {
  const [c] = await db.select().from(campaign).where(and(eq(campaign.id, campaignId), eq(campaign.sessionId, sessionId)));
  if (!c) throw notFound("Campaign");
  return c;
}

/**
 * The creator keys a campaign may use, or null for every creator in the session.
 * Campaigns imported before this was stored fall back to their CRM deal's roster.
 */
export function campaignCreatorKeys(camp: typeof campaign.$inferSelect): string[] | null {
  if (camp.creatorKeys) return camp.creatorKeys;
  return CRM_DEALS.find((d) => d.id === camp.crmDealId)?.creatorIds ?? null;
}

/** Everything about one campaign, loaded in a handful of queries. */
export async function loadState(db: DbOrTx, sessionId: string, campaignId: string) {
  const camp = await getCampaignRow(db, sessionId, campaignId);
  // Dropped slots (the brand agreed to fewer videos) are never filled again.
  const slots = await db.select().from(slot).where(and(eq(slot.campaignId, campaignId), eq(slot.dropped, false))).orderBy(asc(slot.position));
  // A deal's campaign sees only that deal's creators, so a second deal can't leak into it.
  const keys = campaignCreatorKeys(camp);
  const creators = await db
    .select()
    .from(creator)
    .where(keys ? and(eq(creator.sessionId, sessionId), inArray(creator.key, keys.concat("-"))) : eq(creator.sessionId, sessionId))
    .orderBy(asc(creator.key));
  const creatorIds = creators.map((c) => c.id);
  const ev = creatorIds.length ? await db.select().from(evidence).where(inArray(evidence.creatorId, creatorIds)) : [];
  const notes = creatorIds.length ? await db.select().from(note).where(inArray(note.creatorId, creatorIds)).orderBy(asc(note.createdAt)) : [];
  const supp = creatorIds.length ? await db.select().from(suppression).where(inArray(suppression.creatorId, creatorIds)) : [];
  const offers = await db.select().from(offer).where(eq(offer.campaignId, campaignId)).orderBy(asc(offer.createdAt));
  const allocs = await db.select().from(allocation).where(and(inArray(allocation.slotId, slots.map((s) => s.id).concat("-")), eq(allocation.active, true)));
  const interps = offers.length
    ? await db
        .select({ i: interpretation, m: message })
        .from(interpretation)
        .innerJoin(message, eq(message.id, interpretation.messageId))
        .where(inArray(interpretation.offerId, offers.map((o) => o.id)))
        .orderBy(asc(interpretation.createdAt))
    : [];
  // Every creator message, read or not (a message saved before its reading has no interpretation yet).
  const msgs = offers.length
    ? await db
        .select({ m: message, i: interpretation })
        .from(message)
        .leftJoin(interpretation, eq(interpretation.messageId, message.id))
        .where(inArray(message.offerId, offers.map((o) => o.id)))
        .orderBy(asc(message.createdAt))
    : [];
  const out = await db.select().from(outbox).where(eq(outbox.campaignId, campaignId)).orderBy(asc(outbox.createdAt));
  const plans = await db.select().from(savePlan).where(eq(savePlan.campaignId, campaignId)).orderBy(asc(savePlan.createdAt));
  const [lastExport] = await db.select().from(brandExport).where(eq(brandExport.campaignId, campaignId)).orderBy(desc(brandExport.createdAt)).limit(1);

  // Latest version per thread is the offer that counts.
  const latestByThread = new Map<string, OfferRow>();
  for (const o of offers) {
    const prev = latestByThread.get(o.threadId);
    if (!prev || o.version > prev.version) latestByThread.set(o.threadId, o);
  }
  const current = [...latestByThread.values()];
  return { camp, slots, creators, evidence: ev, suppression: supp, offers, current, allocations: allocs, interps, msgs, outbox: out, lastExport, plans, notes };
}
export type State = Awaited<ReturnType<typeof loadState>>;

export function toSavePlanView(p: typeof savePlan.$inferSelect): SavePlanView {
  return {
    id: p.id,
    kind: p.kind as SaveOptionKind,
    option: p.option,
    status: p.status,
    message: p.message,
    offerId: p.offerId,
    createdAt: p.createdAt.toISOString(),
    answeredAt: p.answeredAt?.toISOString() ?? null,
  };
}

export function briefInput(s: State): BriefInput {
  const b = s.camp.brief;
  const dates = s.slots.map((x) => x.postDate).filter(Boolean) as string[];
  return {
    brand: b.brand.value ?? s.camp.name,
    categoryKeywords: categoryKeywords(b),
    audienceMarket: b.audienceMarket.value ?? "US",
    startDate: dates.length ? dates.sort()[0] : b.deadline.value,
    endDate: b.deadline.value ?? (dates.length ? dates.sort().at(-1)! : null),
    contentOnly: false,
  };
}

export function creatorInputs(s: State): CreatorInput[] {
  return s.creators.map((c) => ({
    id: c.id,
    key: c.key,
    name: c.name,
    platforms: c.platforms,
    niches: c.niches,
    formats: c.formats,
    audienceMarket: c.audienceMarket,
    audienceMarketShare: c.audienceMarketShare,
    minFeeCents: c.minFeeCents,
    quoteCents: c.quoteCents,
    optedOut: s.suppression.some((x) => x.creatorId === c.id),
    evidence: s.evidence
      .filter((e) => e.creatorId === c.id)
      .map((e) => ({ ...e, categories: e.categories ?? [] })),
  }));
}

/**
 * Latest unresolved fee counter for an offer thread, if any. A booked offer
 * costs what was booked. After a yes, only a counter sent after that yes
 * counts: an earlier ask was dropped when the creator accepted.
 */
export function counterAsk(s: Pick<State, "offers" | "interps">, o: OfferRow): number | null {
  if (o.status === "booked") return null;
  const since = o.status === "said_yes" && o.saidYesAt ? o.saidYesAt.getTime() : null;
  const ids = new Set(s.offers.filter((x) => x.threadId === o.threadId && x.version === o.version).map((x) => x.id));
  let ask: number | null = null;
  for (const { i } of s.interps) {
    if (!ids.has(i.offerId) || i.resolved) continue;
    if (since != null && i.createdAt.getTime() <= since) continue;
    const fee = i.data.edits.find((e) => e.field === "feeCents");
    if (fee) ask = Number(fee.value);
  }
  return ask;
}

/** what-if overrides one creator's fee without saving anything. */
export async function lineupFor(s: State, whatIf?: { creatorId: string; feeCents: number }) {
  const out: Record<string, string> = {};
  const askCents: Record<string, number> = {};
  const locked: Record<string, string> = {};
  const previous: Record<string, string> = {};
  for (const o of s.current) {
    const st = o.status as OfferStatus;
    if (st === "declined") out[o.creatorId] = "Declined";
    else if (st === "withdrawn") out[o.creatorId] = "Withdrew";
    else if (st === "expired") out[o.creatorId] = "Offer expired";
    else {
      askCents[o.creatorId] = counterAsk(s, o) ?? o.feeCents;
      if (st !== "standby") previous[o.creatorId] = o.slotId;
    }
  }
  for (const a of s.allocations) {
    const o = s.offers.find((x) => x.id === a.offerId);
    if (o) locked[o.creatorId] = a.slotId;
  }
  for (const id of s.camp.excludedCreatorIds) out[id] = "Excluded by the manager";
  if (whatIf) askCents[whatIf.creatorId] = whatIf.feeCents;
  return buildLineup({
    brief: briefInput(s),
    slots: s.slots.map((x) => ({ id: x.id, platform: x.platform, deliverable: x.deliverable })),
    creators: creatorInputs(s),
    capCents: s.camp.capCents,
    fixedCostsCents: s.camp.fixedCostsCents,
    askCents,
    locked,
    out,
    pinned: s.camp.pinnedCreatorIds,
    previous,
  });
}

export async function campaignView(s: State): Promise<CampaignView> {
  const name = (id: string) => s.creators.find((c) => c.id === id)?.name ?? "Unknown";
  const lineup = await lineupFor(s);
  const setAside = s.allocations.reduce((sum, a) => sum + a.amountCents, 0);
  const projected = lineup.best?.feesCents ?? 0;

  const creators: CreatorCard[] = s.creators.map((c) => {
    const sample = s.evidence.find((e) => e.creatorId === c.id && e.kind === "work_sample");
    return {
      id: c.id,
      name: c.name,
      handle: c.handle,
      bio: c.bio,
      platforms: c.platforms as CreatorCard["platforms"],
      niches: c.niches,
      audienceMarket: c.audienceMarket,
      minFeeCents: c.minFeeCents,
      quoteCents: c.quoteCents,
      workSample: sample ? { title: sample.title, url: sample.url ?? "", format: sample.format ?? "" } : null,
      savedNotes: s.notes.filter((n) => n.creatorId === c.id && n.status === "saved").map((n) => n.text),
    };
  });

  const reviewItems: ReviewItem[] = [];
  for (const { i, m } of s.interps) {
    if (i.resolved) continue;
    const o = s.offers.find((x) => x.id === i.offerId);
    if (!o) continue;
    const needs = i.data.reviewReasons.length > 0 || i.data.intents.some((x) => ["counter", "question", "rights_limit", "ambiguous", "withdrawal"].includes(x));
    if (!needs) continue;
    reviewItems.push({
      interpretationId: i.id,
      offerId: o.id,
      creatorName: name(o.creatorId),
      messageText: m.text,
      intents: i.data.intents,
      reviewReasons: i.data.reviewReasons,
      draftReply: draftReply(name(o.creatorId), o, i.data as Interpretation),
    });
  }

  return {
    id: s.camp.id,
    name: s.camp.name,
    briefText: s.camp.briefText,
    brief: s.camp.brief,
    currency: "USD",
    slots: s.slots.map((x) => ({
      id: x.id,
      platform: x.platform as CampaignView["slots"][number]["platform"],
      deliverable: x.deliverable,
      postDate: x.postDate,
      bookedOfferId: s.allocations.find((a) => a.slotId === x.id)?.offerId ?? null,
    })),
    creators,
    offers: s.offers.map((o) => toOfferView(o, name(o.creatorId))),
    money: {
      capCents: s.camp.capCents,
      capConfirmed: s.camp.capConfirmed,
      fixedCostsCents: s.camp.fixedCostsCents,
      projectedCents: projected,
      setAsideCents: setAside,
      remainingCents: s.camp.capCents == null ? null : s.camp.capCents - s.camp.fixedCostsCents - Math.max(projected, setAside),
    },
    reviewItems,
    messages: s.msgs.flatMap(({ m, i }) => {
      const o = s.offers.find((x) => x.id === m.offerId);
      if (!o) return [];
      return [
        {
          id: m.id,
          offerId: m.offerId,
          offerVersion: m.offerVersion,
          creatorId: o.creatorId,
          creatorName: name(o.creatorId),
          text: m.text,
          channel: m.channel,
          receivedAt: m.createdAt.toISOString(),
          interpretationId: i?.id ?? null,
          intents: i?.data.intents ?? [],
          reviewReasons: i?.data.reviewReasons ?? [],
          resolved: i?.resolved ?? false,
        },
      ];
    }),
    outbox: s.outbox.map((x) => ({
      id: x.id,
      offerId: x.offerId,
      creatorName: x.creatorId ? name(x.creatorId) : `${s.camp.brief.brand.value ?? "Brand"} (brand)`,
      kind: x.kind,
      body: x.body,
      status: x.status,
      cancelReason: x.cancelReason,
      createdAt: x.createdAt.toISOString(),
    })),
    pinnedCreatorIds: s.camp.pinnedCreatorIds,
    excludedCreatorIds: s.camp.excludedCreatorIds,
    exportStale: s.lastExport ? s.lastExport.stale : false,
    crmDealId: s.camp.crmDealId,
    savePlans: s.plans.map(toSavePlanView),
    suggestedNotes: s.notes
      .filter((n) => n.status === "suggested")
      .map((n) => ({ id: n.id, creatorId: n.creatorId, creatorName: name(n.creatorId), text: n.text, quote: n.quote, status: n.status, createdAt: n.createdAt.toISOString() })),
  };
}
