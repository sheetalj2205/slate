/**
 * The seven bugs from Sheetal's code review (board #119), one test each, on a real Postgres.
 */
import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import { campaign, event, offer as offerTable, savePlan, session as sessionTable } from "@/db/schema";
import { getCampaign, getLineup, patchCampaign } from "@/server/campaigns";
import { approveOffer, createOffer, creatorConfirm, creatorReply } from "@/server/offers/ledger";
import { bookCreators } from "@/server/offers/booking";
import { approveBrandExport } from "@/server/export/brandView";
import { createSavePlan, getSaveOptions, recordBrandAnswer } from "@/server/save/plans";
import { readReplyByRules } from "@/server/ai/replyRules";
import { ApiFailure } from "@/server/errors";

const SESSION = "00000000-0000-4000-8000-000000000019";
let n = 0;
const ek = () => `review-fix-${Date.now()}-${n++}`;
const tokenOf = (link: string) => link.split("/o/")[1];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function expectFailure(p: Promise<unknown>, status: number, code?: string) {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ApiFailure);
    expect((e as ApiFailure).status).toBe(status);
    if (code) expect((e as ApiFailure).code).toBe(code);
    return e as ApiFailure;
  }
  throw new Error(`Expected a ${status} failure`);
}

async function fresh() {
  const campaignId = (await resetSession(getDb(), SESSION)).campaignId!;
  const view = await getCampaign(SESSION, campaignId);
  const id = (name: string) => view.creators.find((c) => c.name === name)!.id;
  const slot = (platform: string, i = 0) => view.slots.filter((s) => s.platform === platform)[i].id;
  const invite = async (name: string, slotId: string, fee?: number) => {
    const draft = await createOffer(SESSION, {
      campaignId,
      creatorId: id(name),
      slotId,
      kind: "firm",
      lineItems: fee ? [{ label: "Post", amountCents: fee - 80_000 }, { label: "Reuse", amountCents: 80_000 }] : undefined,
    });
    const sent = await approveOffer(SESSION, draft.id, { eventKey: ek(), expectedVersion: 1 });
    return { offer: sent.offer, token: tokenOf(sent.link) };
  };
  return { campaignId, id, slot, invite };
}

const mayaOnBoard = async (campaignId: string) => {
  const lineup = await getLineup(SESSION, campaignId);
  return lineup.best!.picks.find((p) => p.creatorName === "Maya")!;
};

afterAll(async () => {
  await getDb().delete(sessionTable).where(eq(sessionTable.id, SESSION));
  await closeDb();
});

describe("Sheetal's review fixes", () => {
  it("1. the board shows the agreed fee once a creator accepts the original offer, even after an earlier ask", async () => {
    const { campaignId, slot, invite } = await fresh();
    const maya = await invite("Maya", slot("instagram", 1));
    expect(maya.offer.feeCents).toBe(420_000);
    await creatorReply(maya.token, { text: "Could you do $4,800 for this?", channel: "text", eventKey: ek() });
    expect((await mayaOnBoard(campaignId)).feeCents).toBe(480_000); // the open ask counts while negotiating

    await creatorConfirm(maya.token, { offerVersion: 1, eventKey: ek() });
    expect((await mayaOnBoard(campaignId)).feeCents).toBe(420_000);
    await bookCreators(SESSION, campaignId, { offerIds: [maya.offer.id], eventKey: ek() });
    expect((await mayaOnBoard(campaignId)).feeCents).toBe(420_000);
  });

  it("1b. a creator who says yes and then asks for more shows the new ask until the manager answers", async () => {
    const { campaignId, slot, invite } = await fresh();
    const maya = await invite("Maya", slot("instagram", 1));
    await creatorConfirm(maya.token, { offerVersion: 1, eventKey: ek() });
    await sleep(5);
    await creatorReply(maya.token, { text: "Actually, could you do $4,800 instead?", channel: "text", eventKey: ek() });
    const [row] = await getDb().select().from(offerTable).where(eq(offerTable.id, maya.offer.id));
    expect(row.status).toBe("said_yes");
    expect((await mayaOnBoard(campaignId)).feeCents).toBe(480_000);
  });

  it("2. a reply on an expired link is refused but shown to the manager for review", async () => {
    const { campaignId, slot, invite } = await fresh();
    const ari = await invite("Ari", slot("instagram", 0));
    await getDb().update(offerTable).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(offerTable.id, ari.offer.id));
    const key = ek();
    await expectFailure(creatorReply(ari.token, { text: "Sorry I'm late, still keen!", channel: "text", eventKey: key }), 410, "expired_link");
    await expectFailure(creatorReply(ari.token, { text: "Sorry I'm late, still keen!", channel: "text", eventKey: key }), 410, "expired_link");

    const view = await getCampaign(SESSION, campaignId);
    const items = view.reviewItems.filter((r) => r.messageText === "Sorry I'm late, still keen!");
    expect(items).toHaveLength(1); // a retry does not add a second one
    expect(items[0].reviewReasons[0]).toMatch(/after the offer link expired/);
    const [row] = await getDb().select().from(offerTable).where(eq(offerTable.id, ari.offer.id));
    expect(row).toMatchObject({ status: "sent", needsReview: true, feeCents: ari.offer.feeCents });
  });

  it("3. booking a creator whose spot was dropped for fewer videos is a clear 409, not a crash", async () => {
    const { campaignId, slot, invite } = await fresh();
    const yes = async (o: { offer: { id: string }; token: string }) => (await creatorConfirm(o.token, { offerVersion: 1, eventKey: ek() }), o);
    const ari = await yes(await invite("Ari", slot("instagram", 0)));
    const maya = await yes(await invite("Maya", slot("instagram", 1), 480_000));
    const sam = await yes(await invite("Sam", slot("tiktok")));
    const lee = await yes(await invite("Lee", slot("tiktok")));
    await bookCreators(SESSION, campaignId, { offerIds: [ari.offer.id, maya.offer.id, sam.offer.id], eventKey: ek() });
    await approveBrandExport(SESSION, campaignId);
    await creatorReply(sam.token, { text: "I need to pull out.", channel: "text", eventKey: ek() });

    const fewer = (await getSaveOptions(SESSION, campaignId)).options.find((o) => o.kind === "fewer_videos")!;
    const { plan } = await createSavePlan(SESSION, campaignId, { option: fewer.id, eventKey: ek() });
    await recordBrandAnswer(SESSION, plan.id, { agreed: true, eventKey: ek() });

    const e = await expectFailure(bookCreators(SESSION, campaignId, { offerIds: [lee.offer.id], eventKey: ek() }), 409, "slot_taken");
    expect(e.message).toMatch(/Lee's spot was dropped/);
  });

  it("4. a booked offer can't be replaced through the API", async () => {
    const { campaignId, id, slot, invite } = await fresh();
    const ari = await invite("Ari", slot("instagram", 0));
    await creatorConfirm(ari.token, { offerVersion: 1, eventKey: ek() });
    await bookCreators(SESSION, campaignId, { offerIds: [ari.offer.id], eventKey: ek() });

    await expectFailure(
      createOffer(SESSION, { campaignId, creatorId: id("Ari"), slotId: slot("instagram", 0), kind: "firm", previousOfferId: ari.offer.id }),
      409,
      "conflict",
    );
    const [row] = await getDb().select().from(offerTable).where(eq(offerTable.id, ari.offer.id));
    expect(row.status).toBe("booked");
  });

  it("5. retrying a save plan after it failed to save does not send a second offer", async () => {
    const { campaignId, slot, invite } = await fresh();
    const yes = async (o: { offer: { id: string }; token: string }) => (await creatorConfirm(o.token, { offerVersion: 1, eventKey: ek() }), o);
    const ari = await yes(await invite("Ari", slot("instagram", 0)));
    const maya = await yes(await invite("Maya", slot("instagram", 1), 480_000));
    const sam = await yes(await invite("Sam", slot("tiktok")));
    const lee = await yes(await invite("Lee", slot("tiktok")));
    await bookCreators(SESSION, campaignId, { offerIds: [ari.offer.id, maya.offer.id, sam.offer.id], eventKey: ek() });
    await creatorReply(sam.token, { text: "I need to pull out.", channel: "text", eventKey: ek() });

    const lower = (await getSaveOptions(SESSION, campaignId)).options.find((o) => o.kind === "lower_offer")!;
    const key = ek();
    const first = await createSavePlan(SESSION, campaignId, { option: lower.id, eventKey: key });
    // Pretend the plan's own transaction failed after the offer went out.
    await getDb().delete(savePlan).where(eq(savePlan.id, first.plan.id));
    await getDb().delete(event).where(eq(event.uniqueKey, `save.plan:${key}`));

    const leeOffers = async () => getDb().select().from(offerTable).where(and(eq(offerTable.campaignId, campaignId), eq(offerTable.threadId, (await getDb().select().from(offerTable).where(eq(offerTable.id, lee.offer.id)))[0].threadId)));
    const before = (await leeOffers()).length;
    const retry = await createSavePlan(SESSION, campaignId, { option: lower.id, eventKey: key });
    expect((await leeOffers()).length).toBe(before);
    expect(retry.plan.offerId).toBe(first.plan.offerId);
    expect(retry.link).toBe(first.link);
  });

  it("6. the rules reader reads the year when it is written, and otherwise the next such date", () => {
    const edit = (text: string, year?: number) => readReplyByRules(text, { year }).edits.find((e) => e.field === "postDate")?.value;
    expect(edit("Can we post on December 19, 2026 instead?")).toBe("2026-12-19");
    expect(edit("Could we move it to Feb 20th, 2028?")).toBe("2028-02-20");
    expect(edit("Can we post on Feb 20 instead?", 2027)).toBe("2027-02-20");
    const plain = edit("Can we post on Feb 20 instead?") as string;
    expect(new Date(`${plain}T23:59:59Z`).getTime()).toBeGreaterThan(Date.now() - 86_400_000);
  });

  it("7. editing a campaign while the brand's new cap is being saved keeps the new cap", async () => {
    const { campaignId } = await fresh();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let locked!: () => void;
    const isLocked = new Promise<void>((r) => (locked = r));
    const raise = getDb().transaction(async (tx) => {
      await tx.select().from(campaign).where(eq(campaign.id, campaignId)).for("update");
      await tx.update(campaign).set({ capCents: 1_500_000 }).where(eq(campaign.id, campaignId));
      locked();
      await gate;
    });
    await isLocked;
    const edit = patchCampaign(SESSION, campaignId, { pinCreatorIds: [] });
    await sleep(150);
    release();
    await raise;
    await edit;
    const [row] = await getDb().select().from(campaign).where(eq(campaign.id, campaignId));
    expect(row.capCents).toBe(1_500_000);
  });
});
