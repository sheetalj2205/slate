/**
 * What the creator's page needs for the 8 phone steps: their sent message, what changed, and the manager's words.
 */
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import { session as sessionTable } from "@/db/schema";
import { NORTHLINE_DEAL_ID } from "@/db/crm";
import { importCampaign } from "@/server/crm";
import { approveOffer, createOffer, creatorReply, creatorView } from "@/server/offers/ledger";

const SESSION = "00000000-0000-4000-8000-00000000a5a5";
let n = 0;
const ek = () => `steps-${Date.now()}-${n++}`;
const tokenOf = (link: string) => link.split("/o/")[1];

afterAll(async () => {
  await getDb().delete(sessionTable).where(eq(sessionTable.id, SESSION));
  await closeDb();
});

describe("Creator page steps", () => {
  it("shows the sent message, then what changed and the manager's words on the new offer", async () => {
    await resetSession(getDb(), SESSION, "crm");
    const nl = await importCampaign(SESSION, { crmDealId: NORTHLINE_DEAL_ID });
    const mayaId = nl.creators.find((c) => c.name === "Maya")!.id;
    const v1 = await createOffer(SESSION, { campaignId: nl.id, creatorId: mayaId, slotId: nl.slots[1].id, kind: "firm" });
    const sent1 = await approveOffer(SESSION, v1.id, { eventKey: ek(), expectedVersion: 1 });

    // Step 1: a first offer has no history.
    let view = await creatorView(tokenOf(sent1.link));
    expect(view).toMatchObject({ changedFrom: null, managerMessage: null, lastMessage: null });

    // Step 4: her message survives a reload.
    await creatorReply(tokenOf(sent1.link), { text: "Yes if it's $4,800. Does that include ads?", channel: "text", eventKey: ek() });
    view = await creatorView(tokenOf(sent1.link));
    expect(view.lastMessage?.text).toBe("Yes if it's $4,800. Does that include ads?");

    // Step 5: version 2 with a new fee and the manager's message.
    const items = v1.terms.lineItems.map((l, i) => (i === 0 ? { ...l, amountCents: l.amountCents + 60000 } : l));
    const v2 = await createOffer(SESSION, { campaignId: nl.id, creatorId: mayaId, slotId: nl.slots[1].id, kind: "firm", previousOfferId: v1.id, lineItems: items });
    const sent2 = await approveOffer(SESSION, v2.id, { eventKey: ek(), expectedVersion: 2, message: "Hi Maya, thanks for coming back to us. We can do $4,800." });
    view = await creatorView(tokenOf(sent2.link));
    expect(view.lastMessage).toBeNull();
    expect(view.managerMessage).toBe("Hi Maya, thanks for coming back to us. We can do $4,800.");
    expect(view.changedFrom?.version).toBe(1);
    expect(view.changedFrom?.changes).toEqual([{ field: "Creator fee", from: "$4,200", to: "$4,800" }]);
  });
});
