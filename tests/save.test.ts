/**
 * Test 11 (save the deal) and the pretend CRM import, on a real Postgres.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import { session as sessionTable } from "@/db/schema";
import { CRM_CREATORS, CRM_DEALS, NORTHLINE_DEAL_ID } from "@/db/crm";
import { getCampaign, getLineup } from "@/server/campaigns";
import { crmView, importCampaign } from "@/server/crm";
import { approveOffer, createOffer, creatorConfirm, creatorReply } from "@/server/offers/ledger";
import { bookCreators } from "@/server/offers/booking";
import { approveBrandExport, latestBrandExport } from "@/server/export/brandView";
import { createSavePlan, getSaveOptions, recordBrandAnswer } from "@/server/save/plans";
import { ApiFailure } from "@/server/errors";

const SESSION = "00000000-0000-4000-8000-000000000011";
let campaignId: string;
let n = 0;
const ek = () => `save-test-${Date.now()}-${n++}`;
const tokenOf = (link: string) => link.split("/o/")[1];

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

/** Plays the Northline story up to Sam leaving after the booking. */
async function samLeaves(leeSaysYes = true) {
  campaignId = (await resetSession(getDb(), SESSION)).campaignId!;
  const view = await getCampaign(SESSION, campaignId);
  const id = (name: string) => view.creators.find((c) => c.name === name)!.id;
  const slot = (platform: string, i = 0) => view.slots.filter((s) => s.platform === platform)[i].id;
  const invite = async (name: string, slotId: string, fee?: number, saysYes = true) => {
    const draft = await createOffer(SESSION, {
      campaignId,
      creatorId: id(name),
      slotId,
      kind: "firm",
      lineItems: fee ? [{ label: "Post", amountCents: fee - 80_000 }, { label: "Reuse", amountCents: 80_000 }] : undefined,
    });
    const sent = await approveOffer(SESSION, draft.id, { eventKey: ek(), expectedVersion: 1 });
    links.set(sent.offer.id, tokenOf(sent.link)); // tokens are returned only once
    if (saysYes) await creatorConfirm(tokenOf(sent.link), { offerVersion: 1, eventKey: ek() });
    return sent.offer;
  };
  const ari = await invite("Ari", slot("instagram", 0));
  const maya = await invite("Maya", slot("instagram", 1), 480_000);
  const sam = await invite("Sam", slot("tiktok"));
  const lee = await invite("Lee", slot("tiktok"), undefined, leeSaysYes);
  await bookCreators(SESSION, campaignId, { offerIds: [ari.id, maya.id, sam.id], eventKey: ek() });
  await approveBrandExport(SESSION, campaignId);
  await creatorReply(links.get(sam.id)!, { text: "I need to pull out.", channel: "text", eventKey: ek() });
  return { ari, maya, sam, lee, id };
}

const links = new Map<string, string>();

afterAll(async () => {
  await getDb().delete(sessionTable).where(eq(sessionTable.id, SESSION));
  await closeDb();
});

describe("Test 11: three ways to save Northline after Sam leaves", () => {
  let story: Awaited<ReturnType<typeof samLeaves>>;
  beforeEach(async () => {
    story = await samLeaves();
  });

  it("shows the situation and the three options with the right totals", async () => {
    const r = await getSaveOptions(SESSION, campaignId);
    expect(r.situation).toBe("Sam can no longer post. $9,200 is used and $2,800 is left. $400 over with Lee.");
    expect(r.usedCents).toBe(920_000);
    expect(r.leftCents).toBe(280_000);
    const byKind = Object.fromEntries(r.options.map((o) => [o.kind, o]));
    expect(Object.keys(byKind).sort()).toEqual(["fewer_videos", "lower_offer", "raise_budget"]);
    expect(byKind.raise_budget).toMatchObject({ summary: "Ask the brand for $400 more", newTotalCents: 1_240_000, newCapCents: 1_240_000, offerFeeCents: 320_000, needsYesFrom: "brand", creatorName: "Lee" });
    expect(byKind.lower_offer).toMatchObject({ summary: "Offer Lee $2,800", newTotalCents: 1_200_000, offerFeeCents: 280_000, needsYesFrom: "creator" });
    expect(byKind.fewer_videos).toMatchObject({ summary: "Go ahead with 2 videos", newTotalCents: 920_000, needsYesFrom: "brand" });
    expect((await latestBrandExport(SESSION, campaignId))!.stale).toBe(true);
  });

  it("ask the brand for $400 more: Lee can't be booked at $3,200 until the brand's yes is recorded", async () => {
    const opt = (await getSaveOptions(SESSION, campaignId)).options.find((o) => o.kind === "raise_budget")!;
    await expectFailure(bookCreators(SESSION, campaignId, { offerIds: [story.lee.id], eventKey: ek() }), 409, "over_cap");

    const { plan } = await createSavePlan(SESSION, campaignId, { option: opt.id, eventKey: ek() });
    expect(plan.status).toBe("waiting");
    const view = await getCampaign(SESSION, campaignId);
    expect(view.outbox.find((m) => m.kind === "brand")!.body).toContain("The new total would be $12,400");
    expect(view.money.capCents).toBe(1_200_000); // the cap only moves after the brand's yes

    const answer = await recordBrandAnswer(SESSION, plan.id, { agreed: true, eventKey: ek() });
    expect(answer.capCents).toBe(1_240_000);
    const booked = await bookCreators(SESSION, campaignId, { offerIds: [story.lee.id], eventKey: ek() });
    expect(booked.totalCents).toBe(1_240_000);
    const after = await getCampaign(SESSION, campaignId);
    expect(after.savePlans[0].status).toBe("done");
  });

  it("offer Lee $2,800: Lee's yes to $3,200 does not count for $2,800", async () => {
    const opt = (await getSaveOptions(SESSION, campaignId)).options.find((o) => o.kind === "lower_offer")!;
    const { plan, link } = await createSavePlan(SESSION, campaignId, { option: opt.id, eventKey: ek() });
    expect(plan.status).toBe("waiting");
    expect(link).toBeTruthy();
    // The old $3,200 yes is superseded, and the new offer has no yes yet
    await expectFailure(bookCreators(SESSION, campaignId, { offerIds: [story.lee.id], eventKey: ek() }), 409, "stale_version");
    await expectFailure(bookCreators(SESSION, campaignId, { offerIds: [plan.offerId!], eventKey: ek() }), 409, "stale_version");

    await creatorConfirm(tokenOf(link!), { offerVersion: 2, eventKey: ek() });
    expect((await getCampaign(SESSION, campaignId)).savePlans[0].status).toBe("agreed");
    const booked = await bookCreators(SESSION, campaignId, { offerIds: [plan.offerId!], eventKey: ek() });
    expect(booked.totalCents).toBe(1_200_000);
  });

  it("go ahead with two videos: the brand's yes drops the open spot, total $9,200", async () => {
    const opt = (await getSaveOptions(SESSION, campaignId)).options.find((o) => o.kind === "fewer_videos")!;
    const { plan } = await createSavePlan(SESSION, campaignId, { option: opt.id, message: "Sam can no longer post. Shall we go ahead with two videos for $9,200?", eventKey: ek() });
    const answer = await recordBrandAnswer(SESSION, plan.id, { agreed: true, eventKey: ek() });
    expect(answer.droppedSlotIds).toHaveLength(1);
    const view = await getCampaign(SESSION, campaignId);
    expect(view.slots).toHaveLength(2);
    expect((await getLineup(SESSION, campaignId)).best!.totalCents).toBe(920_000);
    expect((await getSaveOptions(SESSION, campaignId)).options).toEqual([]);
  });

  it("a backup who never answered gets a real offer they can accept, then can be booked", async () => {
    story = await samLeaves(false);
    const raise = (await getSaveOptions(SESSION, campaignId)).options.find((o) => o.kind === "raise_budget")!;
    const ask = await createSavePlan(SESSION, campaignId, { option: raise.id, eventKey: ek() });
    await recordBrandAnswer(SESSION, ask.plan.id, { agreed: true, eventKey: ek() });

    const backup = (await getSaveOptions(SESSION, campaignId)).options.find((o) => o.kind === "use_backup")!;
    expect(backup).toMatchObject({ creatorName: "Lee", needsYesFrom: "creator", offerFeeCents: 320_000 });
    const sent = await createSavePlan(SESSION, campaignId, { option: backup.id, eventKey: ek() });
    expect(sent.plan.status).toBe("waiting");
    const said = await creatorConfirm(tokenOf(sent.link!), { offerVersion: 2, eventKey: ek() });
    expect(said.receipt.feeCents).toBe(320_000);

    const done = await bookCreators(SESSION, campaignId, { offerIds: [sent.plan.offerId!], eventKey: ek() });
    expect(done.totalCents).toBe(1_240_000);
  });

  it("a brand no changes nothing; a repeated event returns the first result; an old option is refused", async () => {
    const opt = (await getSaveOptions(SESSION, campaignId)).options.find((o) => o.kind === "raise_budget")!;
    const key = ek();
    const a = await createSavePlan(SESSION, campaignId, { option: opt.id, eventKey: key });
    const b = await createSavePlan(SESSION, campaignId, { option: opt.id, eventKey: key });
    expect(b.plan.id).toBe(a.plan.id);
    const no = await recordBrandAnswer(SESSION, a.plan.id, { agreed: false, eventKey: ek() });
    expect(no.plan.status).toBe("declined");
    expect(no.capCents).toBe(1_200_000);
    await expectFailure(recordBrandAnswer(SESSION, a.plan.id, { agreed: true, eventKey: ek() }), 409);
    await expectFailure(createSavePlan(SESSION, campaignId, { option: "raise_budget:x:1:1:1", eventKey: ek() }), 409, "stale_version");
  });
});

describe("Pretend CRM import", () => {
  it("starts at the CRM with nothing imported, then imports Northline once", async () => {
    const r = await resetSession(getDb(), SESSION, "crm");
    expect(r.campaignId).toBeNull();
    expect((await crmView(SESSION)).deals[0]).toMatchObject({ id: NORTHLINE_DEAL_ID, importedCampaignId: null });
    const a = await importCampaign(SESSION, { crmDealId: NORTHLINE_DEAL_ID });
    expect(a.crmDealId).toBe(NORTHLINE_DEAL_ID);
    expect(a.slots).toHaveLength(3);
    expect(a.money).toMatchObject({ capCents: 1_200_000, fixedCostsCents: 100_000 });
    expect(a.brief.missing).toEqual([]);
    expect(a.creators.map((c) => c.name).sort()).toEqual(["Ari", "Jo", "Lee", "Maya", "Nia", "Rex", "Sam"]);
    const b = await importCampaign(SESSION, { crmDealId: NORTHLINE_DEAL_ID });
    expect(b.id).toBe(a.id);
    expect((await crmView(SESSION)).deals[0].importedCampaignId).toBe(a.id);
    // The demo lineup is the same whether imported here or by reset
    expect((await getLineup(SESSION, a.id)).best!.totalCents).toBe(1_190_000);
  });

  it("a deal with vague usage rights lists what to fill in once", async () => {
    await resetSession(getDb(), SESSION, "crm");
    const deal = { ...CRM_DEALS[0], id: "AC-1", name: "Acme launch", brand: "Acme", reuse: null, terms: { ...CRM_DEALS[0].terms, cancellation: null } };
    const c = await importCampaign(SESSION, { deal, creators: CRM_CREATORS });
    expect(c.brief.missing).toEqual(["reuse", "reuse details (channel, term and territory)", "cancellation"]);
    expect(c.brief.capCents.source).toBe("CRM deal AC-1: agreed budget $12,000");
  });

  it("refuses an unknown deal", async () => {
    await expectFailure(importCampaign(SESSION, { crmDealId: "nope" }), 404, "not_found");
  });
});
