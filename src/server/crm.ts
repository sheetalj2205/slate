import { and, eq, inArray } from "drizzle-orm";
import type { DbOrTx } from "@/db/client";
import { getDb } from "@/db/client";
import { campaign, creator, evidence, slot } from "@/db/schema";
import { CRM_CREATORS, CRM_DEALS } from "@/db/crm";
import type { CrmCreator, CrmDeal, CrmResponse, ExtractedBrief, ImportRequest, Terms } from "@/contracts";
import { formatCents } from "@/lib/money";
import { invalid, notFound } from "./errors";
import { campaignView, loadState } from "./state";

/** Pretend CRM contents, with which deals this session already imported. */
export async function crmView(sessionId: string | null): Promise<CrmResponse> {
  const imported = sessionId
    ? await getDb().select({ id: campaign.id, crmDealId: campaign.crmDealId }).from(campaign).where(eq(campaign.sessionId, sessionId))
    : [];
  return {
    deals: CRM_DEALS.map((d) => ({ ...d, importedCampaignId: imported.find((c) => c.crmDealId === d.id)?.id ?? null })),
    creators: CRM_CREATORS,
  };
}

/** Turns a CRM deal into the brief Slate works from. Every value names its source. Missing stays null. */
export function briefFromDeal(deal: CrmDeal): ExtractedBrief {
  const src = (field: string) => `CRM deal ${deal.id}: ${field}`;
  const sourced = <T,>(value: T | null, field: string) => ({ value, source: value == null ? null : src(field) });
  const missing: string[] = [];
  if (!deal.category) missing.push("category");
  if (!deal.audienceMarket) missing.push("audience market");
  if (!deal.deliverables.length) missing.push("deliverables");
  if (deal.capCents == null) missing.push("budget");
  if (!deal.deadline) missing.push("deadline");
  if (deal.reuse === null) missing.push("reuse", "reuse details (channel, term and territory)");
  if (deal.adsAllowed === null) missing.push("paid ads");
  if (deal.exclusivity === null) missing.push("exclusivity");
  for (const [k, v] of Object.entries(deal.terms)) if (v == null) missing.push(k);
  return {
    brand: sourced(deal.brand, "brand"),
    category: sourced(deal.category, "category"),
    audienceMarket: sourced(deal.audienceMarket, "audience market"),
    slots: sourced(
      deal.deliverables.length ? deal.deliverables.map((d) => ({ platform: d.platform, deliverable: d.deliverable, count: d.count })) : null,
      "deliverables",
    ),
    capCents: sourced(deal.capCents, `agreed budget ${deal.capCents == null ? "" : formatCents(deal.capCents)}`.trim()),
    capIsRange: false,
    deadline: sourced(deal.deadline, "deadline"),
    reuse: sourced(deal.reuse, "usage rights"),
    adsAllowed: sourced(deal.adsAllowed, "paid ads"),
    exclusivity: sourced(deal.exclusivity, "exclusivity"),
    missing,
  };
}

function termsFromDeal(deal: CrmDeal): Terms {
  const postDate = deal.deliverables.find((d) => d.postDate)?.postDate ?? deal.deadline;
  return {
    currency: "USD",
    lineItems: [],
    deliverable: null,
    postDate: postDate ?? null,
    revisions: deal.terms.revisions,
    reuse: deal.reuse,
    adsAllowed: deal.adsAllowed,
    exclusivity: deal.exclusivity,
    approver: deal.terms.approver,
    editsAllowed: deal.terms.editsAllowed,
    disclosure: deal.terms.disclosure,
    cancellation: deal.terms.cancellation,
    paymentTrigger: deal.terms.paymentTrigger,
  };
}

/** Adds or refreshes roster creators in this session, keyed by their CRM id. */
async function upsertCreators(tx: DbOrTx, sessionId: string, roster: CrmCreator[]) {
  for (const c of roster) {
    const values = {
      name: c.name,
      handle: c.handle,
      bio: c.bio,
      platforms: c.platforms,
      niches: c.niches,
      formats: c.formats,
      audienceMarket: c.audienceMarket,
      audienceMarketShare: c.audienceMarketShare,
      minFeeCents: c.minFeeCents,
      quoteCents: c.rateCents,
    };
    const [row] = await tx
      .insert(creator)
      .values({ sessionId, key: c.id, ...values })
      .onConflictDoUpdate({ target: [creator.sessionId, creator.key], set: values })
      .returning({ id: creator.id });
    await tx.delete(evidence).where(eq(evidence.creatorId, row.id));
    if (c.evidence.length) {
      await tx.insert(evidence).values(
        c.evidence.map((e) => ({
          creatorId: row.id,
          kind: e.kind,
          title: e.title,
          url: e.url ?? null,
          format: e.format ?? null,
          categories: e.categories,
          territory: e.territory ?? null,
          channels: e.channels ?? null,
          startDate: e.startDate ?? null,
          endDate: e.endDate ?? null,
          source: e.source,
        })),
      );
    }
  }
}

/**
 * Creates the campaign for a CRM deal, inside the caller's transaction.
 * Importing the same deal again returns the campaign already made.
 */
export async function importDeal(tx: DbOrTx, sessionId: string, deal: CrmDeal, roster: CrmCreator[]): Promise<string> {
  const [existing] = await tx.select({ id: campaign.id }).from(campaign).where(and(eq(campaign.sessionId, sessionId), eq(campaign.crmDealId, deal.id)));
  if (existing) return existing.id;
  const unknown = deal.creatorIds.filter((id) => !roster.some((c) => c.id === id));
  if (unknown.length) throw invalid(`The deal lists creators that are not in the roster: ${unknown.join(", ")}.`);

  await upsertCreators(tx, sessionId, roster.filter((c) => deal.creatorIds.includes(c.id)));
  const [camp] = await tx
    .insert(campaign)
    .values({
      sessionId,
      name: deal.name,
      crmDealId: deal.id,
      creatorKeys: deal.creatorIds,
      briefText: deal.notes,
      brief: briefFromDeal(deal),
      capCents: deal.capCents,
      capConfirmed: deal.capConfirmed,
      fixedCostsCents: deal.fixedCostsCents,
      baseTerms: termsFromDeal(deal),
    })
    .returning({ id: campaign.id });
  const slots = deal.deliverables.flatMap((d) => Array.from({ length: d.count }, () => d));
  if (slots.length) {
    await tx.insert(slot).values(
      slots.map((d, i) => ({ campaignId: camp.id, position: i, platform: d.platform, deliverable: d.deliverable, postDate: d.postDate ?? deal.deadline })),
    );
  }
  return camp.id;
}

/** POST /api/campaigns/import */
export async function importCampaign(sessionId: string, req: ImportRequest) {
  const db = getDb();
  let deal: CrmDeal;
  let roster: CrmCreator[];
  if ("crmDealId" in req) {
    const found = CRM_DEALS.find((d) => d.id === req.crmDealId);
    if (!found) throw notFound("CRM deal");
    deal = found;
    roster = CRM_CREATORS;
  } else {
    deal = req.deal;
    roster = req.creators;
  }
  const campaignId = await db.transaction((tx) => importDeal(tx, sessionId, deal, roster));
  return campaignView(await loadState(db, sessionId, campaignId));
}

/** Ids of this session's creators who are on a deal's roster. */
export async function rosterIds(db: DbOrTx, sessionId: string, deal: CrmDeal) {
  if (!deal.creatorIds.length) return [];
  const rows = await db.select({ id: creator.id }).from(creator).where(and(eq(creator.sessionId, sessionId), inArray(creator.key, deal.creatorIds)));
  return rows.map((r) => r.id);
}
