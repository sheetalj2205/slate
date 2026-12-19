import { and, eq, lte } from "drizzle-orm";
import { getDb } from "@/db/client";
import { offer, outbox, suppression } from "@/db/schema";
import type { OfferStatus } from "@/contracts";
import { getCampaignRow } from "../state";

/**
 * "Sends" queued messages to the on-screen demo inbox. Opt-outs and offer
 * status are checked again just before sending.
 */
export async function dispatchOutbox(sessionId: string, campaignId: string, opts: { includeFuture?: boolean } = {}) {
  const db = getDb();
  await getCampaignRow(db, sessionId, campaignId);
  const where = opts.includeFuture
    ? and(eq(outbox.campaignId, campaignId), eq(outbox.status, "queued"))
    : and(eq(outbox.campaignId, campaignId), eq(outbox.status, "queued"), lte(outbox.sendAfter, new Date()));
  const queued = await db.select().from(outbox).where(where);
  const result = { sent: 0, cancelled: 0 };
  for (const m of queued) {
    const supp = m.creatorId ? await db.select().from(suppression).where(eq(suppression.creatorId, m.creatorId)) : [];
    let cancelReason: string | null = null;
    if (supp.length && m.kind !== "booking") cancelReason = "Creator opted out";
    if (m.offerId && !cancelReason) {
      const [o] = await db.select().from(offer).where(eq(offer.id, m.offerId));
      const st = o?.status as OfferStatus | undefined;
      if (m.kind === "reminder" && st && !["sent"].includes(st)) cancelReason = `Offer is ${st}`;
      if (m.kind === "invite" && st && ["superseded", "withdrawn", "declined", "expired"].includes(st)) cancelReason = `Offer is ${st}`;
    }
    if (cancelReason) {
      await db.update(outbox).set({ status: "cancelled", cancelReason }).where(eq(outbox.id, m.id));
      result.cancelled++;
    } else {
      await db.update(outbox).set({ status: "sent", attempts: m.attempts + 1 }).where(and(eq(outbox.id, m.id), eq(outbox.status, "queued")));
      result.sent++;
    }
  }
  return result;
}
