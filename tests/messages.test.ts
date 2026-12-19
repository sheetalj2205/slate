/**
 * The campaign view keeps every creator message, even after the manager answers it.
 */
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import { session as sessionTable } from "@/db/schema";
import { getCampaign } from "@/server/campaigns";
import { crmView } from "@/server/crm";
import { approveOffer, createOffer, creatorReply } from "@/server/offers/ledger";

const SESSION = "00000000-0000-4000-8000-00000000a1a1";
let n = 0;
const ek = () => `messages-test-${Date.now()}-${n++}`;

afterAll(async () => {
  await getDb().delete(sessionTable).where(eq(sessionTable.id, SESSION));
  await closeDb();
});

describe("Message history", () => {
  it("keeps a creator's counter in messages after a new offer answers it", async () => {
    const campaignId = (await resetSession(getDb(), SESSION)).campaignId!;
    const view = await getCampaign(SESSION, campaignId);
    const maya = view.creators.find((c) => c.name === "Maya")!;
    const slotId = view.slots.filter((s) => s.platform === "instagram")[1].id;
    const draft = await createOffer(SESSION, { campaignId, creatorId: maya.id, slotId, kind: "firm" });
    const sent = await approveOffer(SESSION, draft.id, { eventKey: ek(), expectedVersion: 1 });
    await creatorReply(sent.link.split("/o/")[1], { text: "Could you do $4,800 for this?", channel: "text", eventKey: ek() });

    const before = await getCampaign(SESSION, campaignId);
    expect(before.reviewItems.map((r) => r.messageText)).toContain("Could you do $4,800 for this?");
    expect(before.messages).toHaveLength(1);
    expect(before.messages[0]).toMatchObject({ creatorId: maya.id, creatorName: "Maya", offerVersion: 1, intents: expect.arrayContaining(["counter"]), resolved: false });

    // The manager answers with version 2, which resolves the reading.
    const v2 = await createOffer(SESSION, { campaignId, creatorId: maya.id, slotId, kind: "firm", previousOfferId: draft.id });
    await approveOffer(SESSION, v2.id, { eventKey: ek(), expectedVersion: 2 });

    const after = await getCampaign(SESSION, campaignId);
    expect(after.reviewItems).toEqual([]);
    expect(after.messages).toHaveLength(1);
    expect(after.messages[0]).toMatchObject({ text: "Could you do $4,800 for this?", resolved: true, offerId: draft.id });
  });

  it("the CRM response no longer carries the pretend notice", async () => {
    const r = await crmView(null);
    expect(r).not.toHaveProperty("notice");
    expect(r.deals.length).toBeGreaterThan(0);
  });
});
