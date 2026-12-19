/**
 * Two deals in one session: each campaign sees only its own creators.
 */
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import { session as sessionTable } from "@/db/schema";
import { CRM_CREATORS, CRM_DEALS, NORTHLINE_DEAL_ID } from "@/db/crm";
import { getCampaign, getLineup } from "@/server/campaigns";
import { importCampaign } from "@/server/crm";
import { createOffer } from "@/server/offers/ledger";
import { ApiFailure } from "@/server/errors";
import type { CrmCreator, CrmDeal } from "@/contracts";

const SESSION = "00000000-0000-4000-8000-00000000a2a2";

const newCreator = (id: string, name: string): CrmCreator => ({
  ...CRM_CREATORS[0],
  id,
  name,
  handle: `@${name.toLowerCase()}.sounds`,
  bio: `${name} reviews headphones and home audio.`,
  niches: ["audio", "tech"],
});
const audioDeal: CrmDeal = {
  ...CRM_DEALS[0],
  id: "TEST-AUDIO-1",
  name: "Test audio launch",
  brand: "Test Audio",
  category: "audio, tech",
  creatorIds: ["test-kai", "test-rue"],
};

afterAll(async () => {
  await getDb().delete(sessionTable).where(eq(sessionTable.id, SESSION));
  await closeDb();
});

describe("Deal rosters", () => {
  it("importing a second deal doesn't add its creators to Northline", async () => {
    await resetSession(getDb(), SESSION, "crm");
    const northline = await importCampaign(SESSION, { crmDealId: NORTHLINE_DEAL_ID });
    const lineupBefore = await getLineup(SESSION, northline.id);
    expect(northline.creators).toHaveLength(7);

    const audio = await importCampaign(SESSION, { deal: audioDeal, creators: [newCreator("test-kai", "Kai"), newCreator("test-rue", "Rue")] });
    expect(audio.creators.map((c) => c.name).sort()).toEqual(["Kai", "Rue"]);

    const after = await getCampaign(SESSION, northline.id);
    expect(after.creators.map((c) => c.name).sort()).toEqual(northline.creators.map((c) => c.name).sort());
    expect((await getLineup(SESSION, northline.id)).best?.totalCents).toBe(lineupBefore.best?.totalCents);

    // A creator from the other deal can't be offered a Northline spot.
    const kai = audio.creators.find((c) => c.name === "Kai")!;
    try {
      await createOffer(SESSION, { campaignId: northline.id, creatorId: kai.id, slotId: northline.slots[0].id, kind: "firm" });
      throw new Error("expected a refusal");
    } catch (e) {
      expect(e).toBeInstanceOf(ApiFailure);
      expect((e as ApiFailure).status).toBe(422);
    }
  });
});
