/**
 * Save the deal when no full set can fill every open spot, but someone who said yes can fill one.
 * Osterlane: Nova is booked, Iris says no, and Dez (the only TikTok creator left) says yes.
 */
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import { session as sessionTable } from "@/db/schema";
import { NORTHLINE_DEAL_ID, OSTERLANE_DEAL_ID } from "@/db/crm";
import { importCampaign } from "@/server/crm";
import { approveOffer, createOffer, creatorConfirm, creatorReply } from "@/server/offers/ledger";
import { bookCreators } from "@/server/offers/booking";
import { getSaveOptions } from "@/server/save/plans";

const SESSION = "00000000-0000-4000-8000-0000000005a1";
let n = 0;
const ek = () => `save-partial-${Date.now()}-${n++}`;
const tokenOf = (link: string) => link.split("/o/")[1];

afterAll(async () => {
  await getDb().delete(sessionTable).where(eq(sessionTable.id, SESSION));
  await closeDb();
});

describe("Save the deal with a partial fill", () => {
  it("offers to book the creator who said yes, and books them", async () => {
    await resetSession(getDb(), SESSION, "crm");
    const os = await importCampaign(SESSION, { crmDealId: OSTERLANE_DEAL_ID });
    const id = (name: string) => os.creators.find((c) => c.name === name)!.id;
    const slot = (platform: string, i = 0) => os.slots.filter((s) => s.platform === platform)[i].id;
    const invite = async (name: string, slotId: string) => {
      const d = await createOffer(SESSION, { campaignId: os.id, creatorId: id(name), slotId, kind: "firm" });
      const s = await approveOffer(SESSION, d.id, { eventKey: ek(), expectedVersion: 1 });
      return { offer: s.offer, token: tokenOf(s.link) };
    };
    const nova = await invite("Nova", slot("instagram"));
    const iris = await invite("Iris", slot("tiktok", 0));
    const dez = await invite("Dez", slot("tiktok", 1));

    await creatorConfirm(nova.token, { offerVersion: 1, eventKey: ek() });
    await bookCreators(SESSION, os.id, { offerIds: [nova.offer.id], eventKey: ek() });
    await creatorReply(iris.token, { text: "No thanks, I'll pass on this one.", channel: "text", eventKey: ek() });
    await creatorConfirm(dez.token, { offerVersion: 1, eventKey: ek() });

    const save = await getSaveOptions(SESSION, os.id);
    expect(save.situation).not.toContain("..");
    expect(save.situation).toContain("for TikTok.");
    const bookDez = save.options.find((o) => o.creatorName === "Dez");
    expect(bookDez).toMatchObject({ kind: "use_backup", summary: "Book Dez, who already said yes", needsYesFrom: null, offerFeeCents: dez.offer.feeCents });

    const booked = await bookCreators(SESSION, os.id, { offerIds: [dez.offer.id], eventKey: ek() });
    expect(booked.booked.map((b) => b.status)).toEqual(["booked"]);
    // Dez is booked, so the option goes away. One TikTok spot is still open.
    expect((await getSaveOptions(SESSION, os.id)).options.some((o) => o.creatorName === "Dez")).toBe(false);
  });

  it("Northline: after booking Ari, Maya who said yes can be booked while others haven't answered", async () => {
    await resetSession(getDb(), SESSION, "crm");
    const nl = await importCampaign(SESSION, { crmDealId: NORTHLINE_DEAL_ID });
    const id = (name: string) => nl.creators.find((c) => c.name === name)!.id;
    const slot = (platform: string, i = 0) => nl.slots.filter((s) => s.platform === platform)[i].id;
    const invite = async (name: string, slotId: string) => {
      const d = await createOffer(SESSION, { campaignId: nl.id, creatorId: id(name), slotId, kind: "firm" });
      const s = await approveOffer(SESSION, d.id, { eventKey: ek(), expectedVersion: 1 });
      return { offer: s.offer, token: tokenOf(s.link) };
    };
    const ari = await invite("Ari", slot("instagram", 0));
    const maya = await invite("Maya", slot("instagram", 1));
    await invite("Sam", slot("tiktok"));
    await creatorConfirm(ari.token, { offerVersion: 1, eventKey: ek() });
    await bookCreators(SESSION, nl.id, { offerIds: [ari.offer.id], eventKey: ek() });
    await creatorConfirm(maya.token, { offerVersion: 1, eventKey: ek() });

    const save = await getSaveOptions(SESSION, nl.id);
    expect(save.options.find((o) => o.creatorName === "Maya" && o.needsYesFrom === null)).toMatchObject({ summary: "Book Maya, who already said yes" });
    const booked = await bookCreators(SESSION, nl.id, { offerIds: [maya.offer.id], eventKey: ek() });
    expect(booked.booked.map((b) => b.status)).toEqual(["booked"]);
  });
});
