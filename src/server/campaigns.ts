import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { campaign, slot } from "@/db/schema";
import type { Terms } from "@/contracts";
import { invalid } from "./errors";
import { readBrief } from "./ai/briefReader";
import { campaignView, getCampaignRow, lineupFor, loadState } from "./state";
import { markExportsStale } from "./offers/ledger";

export async function listCampaigns(sessionId: string) {
  return getDb()
    .select({ id: campaign.id, name: campaign.name, createdAt: campaign.createdAt })
    .from(campaign)
    .where(eq(campaign.sessionId, sessionId))
    .orderBy(desc(campaign.createdAt));
}

/** Reads a pasted brief. Missing terms stay unknown until the manager fills them in once. */
export async function createCampaign(sessionId: string, briefText: string) {
  const db = getDb();
  const brief = await readBrief(briefText);
  const { reader, ...extracted } = brief;
  const baseTerms: Terms = {
    currency: "USD",
    lineItems: [],
    deliverable: null,
    postDate: extracted.deadline.value,
    revisions: null,
    reuse: extracted.reuse.value,
    adsAllowed: extracted.adsAllowed.value,
    exclusivity: extracted.exclusivity.value,
    approver: extracted.brand.value ? `${extracted.brand.value} brand team` : null,
    editsAllowed: null,
    disclosure: "#ad in the caption and the platform's paid-partnership label",
    cancellation: null,
    paymentTrigger: null,
  };
  const name = `${extracted.brand.value ?? "New"} campaign`;
  const [camp] = await db
    .insert(campaign)
    .values({
      sessionId,
      name,
      briefText,
      brief: extracted,
      capCents: extracted.capCents.value,
      capConfirmed: false,
      fixedCostsCents: 0,
      baseTerms,
    })
    .returning();
  const slots = (extracted.slots.value ?? []).flatMap((s) => Array.from({ length: s.count }, () => s));
  if (slots.length) {
    await db.insert(slot).values(slots.map((s, i) => ({ campaignId: camp.id, position: i, platform: s.platform, deliverable: s.deliverable, postDate: extracted.deadline.value })));
  }
  return { ...(await campaignView(await loadState(db, sessionId, camp.id))), reader };
}

export async function patchCampaign(
  sessionId: string,
  campaignId: string,
  patch: {
    capCents?: number;
    capConfirmed?: boolean;
    fixedCostsCents?: number;
    pinCreatorIds?: string[];
    excludeCreatorIds?: string[];
    briefFields?: { deadline?: string; reuse?: Terms["reuse"]; adsAllowed?: boolean; exclusivity?: string };
  },
) {
  const db = getDb();
  await getCampaignRow(db, sessionId, campaignId);
  // Lock and reread the row, so an edit can't undo a cap the brand just raised.
  await db.transaction(async (tx) => {
    const [camp] = await tx.select().from(campaign).where(eq(campaign.id, campaignId)).for("update");
    const brief = structuredClone(camp.brief);
    const baseTerms = structuredClone(camp.baseTerms);
    const f = patch.briefFields;
    if (f) {
      const filled: string[] = [];
      if (f.deadline) {
        brief.deadline = { value: f.deadline, source: "Entered by the manager" };
        baseTerms.postDate = f.deadline;
        filled.push("deadline");
      }
      if (f.reuse !== undefined) {
        if (f.reuse && f.reuse.channels.length && (f.reuse.days == null || !f.reuse.territory)) throw invalid("Reuse needs a channel, a number of days and a territory.");
        brief.reuse = { value: f.reuse, source: "Entered by the manager" };
        baseTerms.reuse = f.reuse;
        filled.push("reuse", "reuse details (channel, term and territory)");
      }
      if (f.adsAllowed !== undefined) {
        brief.adsAllowed = { value: f.adsAllowed, source: "Entered by the manager" };
        baseTerms.adsAllowed = f.adsAllowed;
        filled.push("paid ads");
      }
      if (f.exclusivity !== undefined) {
        brief.exclusivity = { value: f.exclusivity, source: "Entered by the manager" };
        baseTerms.exclusivity = f.exclusivity;
        filled.push("exclusivity");
      }
      brief.missing = brief.missing.filter((m) => !filled.includes(m));
    }
    if (patch.capCents !== undefined) brief.capCents = { value: patch.capCents, source: brief.capCents.source ?? "Entered by the manager" };
    await tx
      .update(campaign)
      .set({
        brief,
        baseTerms,
        capCents: patch.capCents ?? camp.capCents,
        capConfirmed: patch.capConfirmed ?? camp.capConfirmed,
        fixedCostsCents: patch.fixedCostsCents ?? camp.fixedCostsCents,
        pinnedCreatorIds: patch.pinCreatorIds ?? camp.pinnedCreatorIds,
        excludedCreatorIds: patch.excludeCreatorIds ?? camp.excludedCreatorIds,
      })
      .where(eq(campaign.id, campaignId));
    await markExportsStale(tx, campaignId);
  });
  return campaignView(await loadState(db, sessionId, campaignId));
}

export async function getCampaign(sessionId: string, campaignId: string) {
  return campaignView(await loadState(getDb(), sessionId, campaignId));
}

export async function getLineup(sessionId: string, campaignId: string) {
  return lineupFor(await loadState(getDb(), sessionId, campaignId));
}

/** "What if?": recalculates with one creator at a different fee. Saves and sends nothing. */
export async function whatIf(sessionId: string, campaignId: string, input: { creatorId: string; feeCents: number }) {
  const s = await loadState(getDb(), sessionId, campaignId);
  if (!s.creators.some((c) => c.id === input.creatorId)) throw invalid("That creator is not in this campaign.");
  const lineup = await lineupFor(s, input);
  return { best: lineup.best, totalCents: lineup.best?.totalCents ?? null, gap: lineup.gap };
}
