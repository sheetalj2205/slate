/**
 * The CRM's second agreed deal, Osterlane Audio, works in Slate from start to
 * finish, and adding it leaves Northline unchanged.
 */
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import { session as sessionTable } from "@/db/schema";
import { CRM_DEALS, NORTHLINE_DEAL_ID, OSTERLANE_DEAL_ID } from "@/db/crm";
import { getCampaign, getLineup } from "@/server/campaigns";
import { crmView, importCampaign } from "@/server/crm";
import { approveOffer, createOffer, creatorConfirm } from "@/server/offers/ledger";
import { bookCreators } from "@/server/offers/booking";

const SESSION = "00000000-0000-4000-8000-00000000a3a3";
let n = 0;
const ek = () => `osterlane-${Date.now()}-${n++}`;

afterAll(async () => {
  await getDb().delete(sessionTable).where(eq(sessionTable.id, SESSION));
  await closeDb();
});

describe("More CRM deals", () => {
  it("lists six deals at mixed stages, Northline first", async () => {
    await resetSession(getDb(), SESSION, "crm");
    const crm = await crmView(SESSION);
    expect(crm.deals).toHaveLength(6);
    expect(crm.deals[0].id).toBe(NORTHLINE_DEAL_ID);
    expect(new Set(crm.deals.map((d) => d.stage)).size).toBeGreaterThanOrEqual(4);
    // Every deal's creators are on the roster.
    for (const d of CRM_DEALS) for (const c of d.creatorIds) expect(crm.creators.map((x) => x.id)).toContain(c);
  });

  it("Osterlane goes from import to booking; Northline keeps its 7 creators and numbers", async () => {
    await resetSession(getDb(), SESSION, "crm");
    const northline = await importCampaign(SESSION, { crmDealId: NORTHLINE_DEAL_ID });
    const northlineLineup = await getLineup(SESSION, northline.id);

    const os = await importCampaign(SESSION, { crmDealId: OSTERLANE_DEAL_ID });
    expect(os.brief.missing).toEqual([]);
    expect(os.slots.map((s) => s.platform)).toEqual(["instagram", "tiktok", "tiktok"]);
    expect(os.creators.map((c) => c.name).sort()).toEqual(["Dez", "Iris", "Nova", "Pax", "Theo", "Wren"]);
    expect(os.money).toMatchObject({ capCents: 900_000, fixedCostsCents: 60_000 });

    // Wren's earbuds exclusivity blocks her.
    const lineup = await getLineup(SESSION, os.id);
    expect(lineup.best).toBeTruthy();
    const picks = lineup.best!.picks;
    expect(picks.map((p) => p.creatorName).sort()).toEqual(["Dez", "Iris", "Nova"]);
    expect(picks.map((p) => p.creatorName)).not.toContain("Wren");
    expect(lineup.best!.totalCents).toBe(260_000 + 220_000 + 250_000 + 60_000);

    // Invite the three, each says yes, then book them.
    const offerIds: string[] = [];
    for (const p of picks) {
      const draft = await createOffer(SESSION, { campaignId: os.id, creatorId: p.creatorId, slotId: p.slotId, kind: "firm" });
      const sent = await approveOffer(SESSION, draft.id, { eventKey: ek(), expectedVersion: 1 });
      await creatorConfirm(sent.link.split("/o/")[1], { offerVersion: 1, eventKey: ek() });
      offerIds.push(draft.id);
    }
    const booked = await bookCreators(SESSION, os.id, { offerIds, eventKey: ek() });
    expect(booked.totalCents).toBe(790_000);
    const after = await getCampaign(SESSION, os.id);
    expect(after.slots.every((s) => s.bookedOfferId)).toBe(true);

    // Northline is untouched.
    const nl = await getCampaign(SESSION, northline.id);
    expect(nl.creators).toHaveLength(7);
    expect((await getLineup(SESSION, northline.id)).best?.totalCents).toBe(northlineLineup.best?.totalCents);
  });
});
