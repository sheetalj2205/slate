import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { allocation, campaign, event, outbox, savePlan, slot } from "@/db/schema";
import type { SaveOption, SavePlanView } from "@/contracts";
import { formatCents } from "@/lib/money";
import { conflict, invalid, notFound, stale } from "../errors";
import { getCampaignRow, loadState, toSavePlanView } from "../state";
import { approveOffer, createOffer, feeLineItems, markExportsStale, once } from "../offers/ledger";
import { computeSaveOptions } from "./options";

export async function getSaveOptions(sessionId: string, campaignId: string) {
  return computeSaveOptions(await loadState(getDb(), sessionId, campaignId));
}

type PlanResult = { plan: SavePlanView; link: string | null };

/**
 * The manager picks one way to save the deal and approves its one message.
 * A lower offer goes out as a new offer version (the old yes no longer
 * counts). A brand question goes to the brand's inbox. Nothing is booked here.
 */
export async function createSavePlan(sessionId: string, campaignId: string, input: { option: string; message?: string; eventKey: string }): Promise<PlanResult> {
  const db = getDb();
  await getCampaignRow(db, sessionId, campaignId);
  const uniqueKey = `save.plan:${input.eventKey}`;
  const [prior] = await db.select().from(event).where(eq(event.uniqueKey, uniqueKey));
  if (prior) return prior.result as PlanResult;

  // A retry after the offer went out but the plan failed to save reuses that offer
  // and the option picked then (sending it already changed the options).
  const [sentBefore] = await db.select().from(event).where(eq(event.uniqueKey, `offer.approve:${input.eventKey}:offer`));
  const [picked] = sentBefore ? await db.select().from(event).where(eq(event.uniqueKey, `save.pick:${input.eventKey}`)) : [];
  const s = await loadState(db, sessionId, campaignId);
  let opt: SaveOption | undefined;
  if (picked) {
    opt = (picked.result as { option: SaveOption }).option;
  } else {
    const { options } = await computeSaveOptions(s);
    opt = options.find((o) => o.id === input.option);
    if (!opt) throw stale("The deal changed since these options were shown. Reload them.", { options });
  }
  if (opt.kind === "change_terms") throw invalid("Changing terms is not available yet.");
  const chosen: SaveOption = opt;
  const text = (input.message ?? opt.draftMessage ?? "").trim() || null;
  if (opt.draftMessage && !text) throw invalid("This option sends a message. Write or keep the draft.");

  // Asking one creator always sends a real offer with a working link: standby and
  // replaced offers can't be accepted. A lower offer also makes the old yes stop counting.
  let offerId: string | null = null;
  let link: string | null = null;
  if (sentBefore && picked) {
    const r = sentBefore.result as { offer: { id: string }; link: string };
    offerId = r.offer.id;
    link = r.link;
  } else if (opt.creatorId && opt.needsYesFrom === "creator") {
    const cur = s.current.find((o) => o.creatorId === opt.creatorId);
    const who = s.creators.find((c) => c.id === opt.creatorId);
    const open = s.slots.find((x) => who?.platforms.includes(x.platform) && !s.allocations.some((a) => a.slotId === x.id));
    const slotId = cur?.slotId ?? open?.id;
    if (!slotId || opt.offerFeeCents == null) throw stale("That creator's offer changed. Reload the options.");
    await db.insert(event).values({ campaignId, uniqueKey: `save.pick:${input.eventKey}`, actor: "manager", type: "save.pick", reason: opt.summary, result: { option: opt } }).onConflictDoNothing();
    const draft = await createOffer(sessionId, {
      campaignId,
      creatorId: opt.creatorId,
      slotId,
      kind: "firm",
      previousOfferId: cur?.id,
      lineItems: feeLineItems(opt.offerFeeCents, cur?.terms ?? s.camp.baseTerms),
    });
    const sent = await approveOffer(sessionId, draft.id, { eventKey: `${input.eventKey}:offer`, expectedVersion: draft.version, message: text ?? undefined });
    offerId = sent.offer.id;
    link = sent.link;
  }

  return db.transaction(async (tx) => {
    await tx.select().from(campaign).where(eq(campaign.id, campaignId)).for("update");
    return once(tx, input.eventKey, { campaignId, actor: "manager", type: "save.plan", reason: chosen.summary }, async () => {
      const [row] = await tx
        .insert(savePlan)
        .values({ campaignId, kind: chosen.kind, option: chosen, status: chosen.needsYesFrom ? "waiting" : "agreed", message: text, offerId })
        .returning();
      if (chosen.needsYesFrom === "brand" && text) {
        await tx.insert(outbox).values({ campaignId, creatorId: null, kind: "brand", body: text, deliveryKey: `brand:${row.id}` });
      }
      return { plan: toSavePlanView(row), link };
    });
  });
}

/**
 * The manager records the brand's answer. Yes to more money raises the cap;
 * yes to fewer videos drops the open spots. No booking happens here.
 */
export async function recordBrandAnswer(sessionId: string, planId: string, input: { agreed: boolean; eventKey: string }) {
  const db = getDb();
  const [p0] = await db.select().from(savePlan).where(eq(savePlan.id, planId));
  if (!p0) throw notFound("Save plan");
  await getCampaignRow(db, sessionId, p0.campaignId);

  return db.transaction(async (tx) => {
    const [camp] = await tx.select().from(campaign).where(eq(campaign.id, p0.campaignId)).for("update");
    return once(tx, input.eventKey, { campaignId: camp.id, actor: "manager", type: "save.brand_answer", reason: input.agreed ? "Brand agreed" : "Brand said no" }, async () => {
      const [p] = await tx.select().from(savePlan).where(eq(savePlan.id, planId));
      if (p.status !== "waiting" || p.option.needsYesFrom !== "brand") throw conflict("conflict", "This plan is not waiting on the brand.");
      const now = new Date();
      let droppedSlotIds: string[] = [];
      if (input.agreed && p.kind === "raise_budget") {
        const newCap = p.option.newCapCents!;
        const brief = structuredClone(camp.brief);
        brief.capCents = { value: newCap, source: `Brand agreed to ${formatCents(newCap)} on ${now.toISOString().slice(0, 10)}, recorded by the manager` };
        await tx.update(campaign).set({ capCents: newCap, capConfirmed: true, brief }).where(eq(campaign.id, camp.id));
      }
      if (input.agreed && p.kind === "fewer_videos") {
        const slots = await tx.select().from(slot).where(and(eq(slot.campaignId, camp.id), eq(slot.dropped, false)));
        const active = await tx.select().from(allocation).where(and(inArray(allocation.slotId, slots.map((x) => x.id)), eq(allocation.active, true)));
        droppedSlotIds = slots.filter((x) => !active.some((a) => a.slotId === x.id)).map((x) => x.id);
        if (droppedSlotIds.length) await tx.update(slot).set({ dropped: true }).where(inArray(slot.id, droppedSlotIds));
      }
      const [row] = await tx
        .update(savePlan)
        .set({ status: input.agreed ? (p.kind === "fewer_videos" ? "done" : "agreed") : "declined", answeredAt: now })
        .where(eq(savePlan.id, p.id))
        .returning();
      await markExportsStale(tx, camp.id);
      const [after] = await tx.select({ capCents: campaign.capCents }).from(campaign).where(eq(campaign.id, camp.id));
      return { plan: toSavePlanView(row), capCents: after.capCents, droppedSlotIds };
    });
  });
}
