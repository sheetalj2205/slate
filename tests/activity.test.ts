/**
 * A deal's history: offers sent, creator replies in plain words, yes and booking, newest first.
 */
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import { session as sessionTable } from "@/db/schema";
import { NORTHLINE_DEAL_ID } from "@/db/crm";
import { importCampaign } from "@/server/crm";
import { approveOffer, createOffer, creatorConfirm, creatorReply } from "@/server/offers/ledger";
import { bookCreators } from "@/server/offers/booking";
import { activityView } from "@/server/activity";

const SESSION = "00000000-0000-4000-8000-00000000ac71";
const OTHER = "00000000-0000-4000-8000-00000000ac72";
let n = 0;
const ek = () => `activity-${Date.now()}-${n++}`;
const tokenOf = (link: string) => link.split("/o/")[1];

afterAll(async () => {
  await getDb().delete(sessionTable).where(eq(sessionTable.id, SESSION));
  await getDb().delete(sessionTable).where(eq(sessionTable.id, OTHER));
  await closeDb();
});

describe("Deal activity", () => {
  it("tells the deal's story newest first, and only to its own session", async () => {
    await resetSession(getDb(), SESSION, "crm");
    const nl = await importCampaign(SESSION, { crmDealId: NORTHLINE_DEAL_ID });
    expect((await activityView(SESSION, nl.id)).items.map((i) => i.text)).toEqual(["Deal brought into Slate from the CRM"]);

    const mayaId = nl.creators.find((c) => c.name === "Maya")!.id;
    const v1 = await createOffer(SESSION, { campaignId: nl.id, creatorId: mayaId, slotId: nl.slots[1].id, kind: "firm" });
    const sent = await approveOffer(SESSION, v1.id, { eventKey: ek(), expectedVersion: 1 });
    await creatorReply(tokenOf(sent.link), { text: "Could you do $4,800?", channel: "text", eventKey: ek() });
    const v2 = await createOffer(SESSION, { campaignId: nl.id, creatorId: mayaId, slotId: nl.slots[1].id, kind: "firm", previousOfferId: v1.id });
    const sent2 = await approveOffer(SESSION, v2.id, { eventKey: ek(), expectedVersion: 2 });
    await creatorConfirm(tokenOf(sent2.link), { offerVersion: 2, eventKey: ek() });
    await bookCreators(SESSION, nl.id, { offerIds: [v2.id], eventKey: ek() });

    const items = (await activityView(SESSION, nl.id)).items;
    expect(items.map((i) => i.text)).toEqual([
      "Booked Maya",
      "Maya said yes to offer 02, $4,800. Not booked yet",
      "New offer 02 sent to Maya: $4,800",
      expect.stringMatching(/^Maya asked for different terms/),
      "Offer 01 sent to Maya: $4,200",
      "Deal brought into Slate from the CRM",
    ]);
    expect(items[3]).toMatchObject({ actor: "creator", creatorName: "Maya", quote: "Could you do $4,800?" });

    // Another session can't read it.
    await resetSession(getDb(), OTHER, "crm");
    await expect(activityView(OTHER, nl.id)).rejects.toMatchObject({ status: 404 });
  });
});
