import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { campaign, creator, offer, outbox } from "@/db/schema";
import { STATUS_LABEL, type OfferStatus, type PhoneView } from "@/contracts";

/** The private link inside an invite, e.g. "/o/abc". */
const LINK = /\/o\/[\w-]+/;

/**
 * Every creator who was sent an offer in this session, grouped by deal, with
 * the link from their newest invite. Drafts never reach a phone.
 */
export async function phoneView(sessionId: string | null): Promise<PhoneView> {
  if (!sessionId) return { deals: [] };
  const db = getDb();
  const camps = await db.select().from(campaign).where(eq(campaign.sessionId, sessionId)).orderBy(asc(campaign.createdAt));
  if (!camps.length) return { deals: [] };
  const ids = camps.map((c) => c.id);
  const offers = await db.select().from(offer).where(inArray(offer.campaignId, ids)).orderBy(asc(offer.createdAt));
  const invites = await db
    .select()
    .from(outbox)
    .where(and(inArray(outbox.campaignId, ids), eq(outbox.kind, "invite")))
    .orderBy(asc(outbox.createdAt));
  const people = await db.select().from(creator).where(eq(creator.sessionId, sessionId));

  return {
    deals: camps.map((c) => {
      // The newest version of each thread is the offer that counts.
      const latest = new Map<string, (typeof offers)[number]>();
      for (const o of offers) if (o.campaignId === c.id && (!latest.has(o.threadId) || latest.get(o.threadId)!.version < o.version)) latest.set(o.threadId, o);
      const creators = [...latest.values()].flatMap((o) => {
        const invite = invites.filter((m) => m.offerId === o.id).at(-1);
        const path = invite?.body.match(LINK)?.[0];
        const who = people.find((p) => p.id === o.creatorId);
        if (!invite || !path || !who || o.status === "draft") return [];
        return [
          {
            creatorId: who.id,
            name: who.name,
            handle: who.handle,
            offerId: o.id,
            offerVersion: o.version,
            status: o.status as OfferStatus,
            statusLabel: STATUS_LABEL[o.status as OfferStatus],
            needsReview: o.needsReview,
            path,
            invitedAt: invite.createdAt.toISOString(),
          },
        ];
      });
      creators.sort((a, b) => a.invitedAt.localeCompare(b.invitedAt));
      return { campaignId: c.id, name: c.name, brand: c.brief.brand.value ?? c.name, creators };
    }),
  };
}
