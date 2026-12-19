import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { allocation, campaign, creator, offer, outbox, savePlan, slot, suppression } from "@/db/schema";
import type { OfferStatus } from "@/contracts";
import { formatCents } from "@/lib/money";
import { conflict, notFound, stale } from "../errors";
import { getCampaignRow, toOfferView } from "../state";
import { markExportsStale, once } from "./ledger";

/**
 * The manager books the final creators. One transaction rechecks that each
 * creator said yes to the current version, that slots are free and that the
 * total stays under the cap, then sets money aside and puts the rest on standby.
 */
export async function bookCreators(sessionId: string, campaignId: string, input: { offerIds: string[]; eventKey: string }) {
  const db = getDb();
  await getCampaignRow(db, sessionId, campaignId);
  try {
    return await db.transaction(async (tx) => {
      const [camp] = await tx.select().from(campaign).where(eq(campaign.id, campaignId)).for("update");
      return once(tx, input.eventKey, { campaignId, actor: "manager", type: "campaign.book" }, async () => {
        const offers = await tx.select().from(offer).where(and(eq(offer.campaignId, campaignId), inArray(offer.id, input.offerIds)));
        if (offers.length !== input.offerIds.length) throw notFound("Offer");
        const slots = await tx.select().from(slot).where(and(eq(slot.campaignId, campaignId), eq(slot.dropped, false)));
        const active = await tx.select().from(allocation).where(and(inArray(allocation.slotId, slots.map((s) => s.id)), eq(allocation.active, true)));
        const names = new Map((await tx.select().from(creator).where(inArray(creator.id, offers.map((o) => o.creatorId)))).map((c) => [c.id, c.name]));

        for (const o of offers) {
          const versions = await tx.select().from(offer).where(eq(offer.threadId, o.threadId));
          const latest = Math.max(...versions.map((v) => v.version));
          // A standby creator who said yes can be booked when a spot opens, at the fee they agreed to.
          const saidYes = o.status === "said_yes" || (o.status === "standby" && o.saidYesAt != null);
          if (o.version !== latest || !saidYes) {
            throw stale(`${names.get(o.creatorId)} has not said yes to the current offer (status: ${o.status}).`);
          }
          const supp = await tx.select().from(suppression).where(eq(suppression.creatorId, o.creatorId));
          if (supp.length) throw conflict("conflict", `${names.get(o.creatorId)} opted out.`);
        }

        // Give each offer a free slot on its platform, preferring its own slot.
        const taken = new Set(active.map((a) => a.slotId));
        const assignment = new Map<string, string>();
        for (const o of offers) {
          const own = slots.find((s) => s.id === o.slotId);
          if (!own) {
            // The brand agreed to fewer videos and this creator's spot was dropped.
            const [dropped] = await tx.select().from(slot).where(eq(slot.id, o.slotId));
            const other = slots.find((s) => s.platform === dropped?.platform && !taken.has(s.id));
            if (!other) throw conflict("slot_taken", `${names.get(o.creatorId)}'s spot was dropped when the brand agreed to fewer videos, and no other ${dropped?.platform ?? "matching"} spot is free. Reload.`);
            taken.add(other.id);
            assignment.set(o.id, other.id);
            continue;
          }
          const choice = !taken.has(own.id) ? own : slots.find((s) => s.platform === own.platform && !taken.has(s.id));
          if (!choice) throw conflict("slot_taken", `No ${own.platform} slot is free for ${names.get(o.creatorId)}. Someone else booked it. Reload.`);
          taken.add(choice.id);
          assignment.set(o.id, choice.id);
        }

        const already = active.reduce((s, a) => s + a.amountCents, 0);
        const adding = offers.reduce((s, o) => s + o.feeCents, 0);
        const total = already + adding + camp.fixedCostsCents;
        if (camp.capCents != null && total > camp.capCents) {
          throw conflict("over_cap", `Booking these creators costs ${formatCents(total)} against a ${formatCents(camp.capCents)} cap (${formatCents(total - camp.capCents)} over). Raise the cap or pick someone else.`);
        }

        for (const o of offers) {
          const slotId = assignment.get(o.id)!;
          await tx.insert(allocation).values({ slotId, offerId: o.id, amountCents: o.feeCents });
          await tx.update(offer).set({ status: "booked", slotId, needsReview: false }).where(eq(offer.id, o.id));
          await tx.insert(outbox).values({
            campaignId,
            offerId: o.id,
            creatorId: o.creatorId,
            kind: "booking",
            body: `Hi ${names.get(o.creatorId)}, you're booked for ${o.terms.deliverable} at ${formatCents(o.feeCents)}. Thank you!`,
            deliveryKey: `booking:${o.id}`,
          });
        }

        // When every slot is filled, everyone else still in the running goes on standby and is told so.
        const standbyIds: string[] = [];
        if (taken.size === slots.length) {
          const others = await tx.select().from(offer).where(eq(offer.campaignId, campaignId));
          const latest = new Map<string, (typeof others)[number]>();
          for (const o of others) if (!latest.has(o.threadId) || latest.get(o.threadId)!.version < o.version) latest.set(o.threadId, o);
          for (const o of latest.values()) {
            if (!(["sent", "interested", "negotiating", "said_yes"] as OfferStatus[]).includes(o.status as OfferStatus)) continue;
            await tx.update(offer).set({ status: "standby" }).where(eq(offer.id, o.id));
            await tx.update(outbox).set({ status: "cancelled", cancelReason: "Creator moved to standby" }).where(and(eq(outbox.offerId, o.id), eq(outbox.status, "queued")));
            const [c] = await tx.select().from(creator).where(eq(creator.id, o.creatorId));
            await tx.insert(outbox).values({
              campaignId,
              offerId: o.id,
              creatorId: o.creatorId,
              kind: "standby",
              body: `Hi ${c.name}, the manager has filled this campaign for now. You're on standby and we'll contact you first if a spot opens. You are not booked.`,
              deliveryKey: `standby:${o.id}:${o.version}`,
            });
            standbyIds.push(o.id);
          }
        }
        // A save plan is done once its creator is booked.
        await tx
          .update(savePlan)
          .set({ status: "done" })
          .where(and(eq(savePlan.campaignId, campaignId), inArray(savePlan.status, ["waiting", "agreed"]), inArray(sql`${savePlan.option}->>'creatorId'`, offers.map((o) => o.creatorId))));
        await markExportsStale(tx, campaignId);
        const booked = await tx.select().from(offer).where(inArray(offer.id, input.offerIds));
        return {
          booked: booked.map((o) => toOfferView(o, names.get(o.creatorId) ?? "")),
          standbyOfferIds: standbyIds,
          setAsideCents: already + adding,
          totalCents: total,
        };
      });
    });
  } catch (err) {
    // The partial unique index is the last line of defence against a double booking.
    if (err instanceof Error && /allocation_one_active_per_slot/.test(err.message + String((err as { cause?: unknown }).cause ?? ""))) {
      throw conflict("slot_taken", "That slot was just booked by someone else. Reload.");
    }
    throw err;
  }
}
