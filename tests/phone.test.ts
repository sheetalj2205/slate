/**
 * The demo phone window's data: invited creators by deal, each with the link from their newest invite.
 */
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import { session as sessionTable } from "@/db/schema";
import { NORTHLINE_DEAL_ID, OSTERLANE_DEAL_ID } from "@/db/crm";
import { importCampaign } from "@/server/crm";
import { approveOffer, createOffer, creatorReply, creatorView } from "@/server/offers/ledger";
import { phoneView } from "@/server/phone";

const SESSION = "00000000-0000-4000-8000-00000000a4a4";
let n = 0;
const ek = () => `phone-${Date.now()}-${n++}`;

afterAll(async () => {
  await getDb().delete(sessionTable).where(eq(sessionTable.id, SESSION));
  await closeDb();
});

describe("Phone window", () => {
  it("is empty with no session or no invites", async () => {
    expect(await phoneView(null)).toEqual({ deals: [] });
    await resetSession(getDb(), SESSION, "crm");
    expect(await phoneView(SESSION)).toEqual({ deals: [] });
  });

  it("groups invited creators by deal, skips drafts and follows new versions", async () => {
    await resetSession(getDb(), SESSION, "crm");
    const nl = await importCampaign(SESSION, { crmDealId: NORTHLINE_DEAL_ID });
    const os = await importCampaign(SESSION, { crmDealId: OSTERLANE_DEAL_ID });
    const who = (v: typeof nl, name: string) => v.creators.find((c) => c.name === name)!.id;

    const maya = await createOffer(SESSION, { campaignId: nl.id, creatorId: who(nl, "Maya"), slotId: nl.slots[1].id, kind: "firm" });
    const sentMaya = await approveOffer(SESSION, maya.id, { eventKey: ek(), expectedVersion: 1 });
    await createOffer(SESSION, { campaignId: nl.id, creatorId: who(nl, "Ari"), slotId: nl.slots[0].id, kind: "firm" }); // a draft: not on any phone
    const nova = await createOffer(SESSION, { campaignId: os.id, creatorId: who(os, "Nova"), slotId: os.slots[0].id, kind: "firm" });
    const sentNova = await approveOffer(SESSION, nova.id, { eventKey: ek(), expectedVersion: 1 });

    let v = await phoneView(SESSION);
    expect(v.deals.map((d) => [d.brand, d.creators.map((c) => c.name)])).toEqual([
      ["Northline", ["Maya"]],
      ["Osterlane Audio", ["Nova"]],
    ]);
    expect(v.deals[0].creators[0]).toMatchObject({ path: sentMaya.link, status: "sent", offerVersion: 1 });
    expect(v.deals[1].creators[0].path).toBe(sentNova.link);
    // The path is the real creator page.
    expect((await creatorView(sentMaya.link.split("/o/")[1])).offer.id).toBe(maya.id);

    // Maya replies, then gets version 2: the phone moves to the new link.
    await creatorReply(sentMaya.link.split("/o/")[1], { text: "Could you do $4,800?", channel: "text", eventKey: ek() });
    v = await phoneView(SESSION);
    expect(v.deals[0].creators[0]).toMatchObject({ status: "negotiating" });
    const v2 = await createOffer(SESSION, { campaignId: nl.id, creatorId: who(nl, "Maya"), slotId: nl.slots[1].id, kind: "firm", previousOfferId: maya.id });
    const sentV2 = await approveOffer(SESSION, v2.id, { eventKey: ek(), expectedVersion: 2 });
    v = await phoneView(SESSION);
    expect(v.deals[0].creators).toHaveLength(1);
    expect(v.deals[0].creators[0]).toMatchObject({ offerVersion: 2, path: sentV2.link, status: "sent" });
  });
});
