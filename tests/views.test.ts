/**
 * Test 12 (no private fields in brand views) and test 14 (notes need the
 * manager's yes), on a real Postgres.
 */
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import { session as sessionTable } from "@/db/schema";
import { getCampaign } from "@/server/campaigns";
import { approveOffer, createOffer, creatorConfirm, creatorReply } from "@/server/offers/ledger";
import { bookCreators } from "@/server/offers/booking";
import { approveBrandExport } from "@/server/export/brandView";
import { buildBrandTeamView } from "@/server/export/brandTeam";
import { createSavePlan, getSaveOptions } from "@/server/save/plans";
import { decideNote } from "@/server/notes";
import { readReplyByRules } from "@/server/ai/replyRules";
import { ApiFailure } from "@/server/errors";

const SESSION = "00000000-0000-4000-8000-000000000012";
let n = 0;
const ek = () => `views-test-${Date.now()}-${n++}`;
const tokenOf = (link: string) => link.split("/o/")[1];

async function start() {
  const campaignId = (await resetSession(getDb(), SESSION)).campaignId!;
  const view = await getCampaign(SESSION, campaignId);
  const id = (name: string) => view.creators.find((c) => c.name === name)!.id;
  const slot = (platform: string, i = 0) => view.slots.filter((s) => s.platform === platform)[i].id;
  const send = async (name: string, slotId: string) => {
    const draft = await createOffer(SESSION, { campaignId, creatorId: id(name), slotId, kind: "firm" });
    const sent = await approveOffer(SESSION, draft.id, { eventKey: ek(), expectedVersion: 1 });
    return { offer: sent.offer, token: tokenOf(sent.link) };
  };
  return { campaignId, id, slot, send };
}

afterAll(async () => {
  await getDb().delete(sessionTable).where(eq(sessionTable.id, SESSION));
  await closeDb();
});

describe("Test 14: creator memory", () => {
  it("the rules reader suggests a note and records no intent", () => {
    const r = readReplyByRules("I never do paid ads, by the way.");
    expect(r.intents).toEqual([]);
    expect(r.suggestedNotes).toEqual([{ text: "I never do paid ads.", quote: "I never do paid ads, by the way." }]);
  });

  it("a suggested note is not saved until the manager agrees", async () => {
    const { campaignId, id, slot, send } = await start();
    const maya = await send("Maya", slot("instagram", 1));
    const r = await creatorReply(maya.token, { text: "I never do paid ads, by the way.", channel: "text", eventKey: ek() });
    expect(r.status).toBe("sent");
    expect(r.interpretation.suggestedNotes).toHaveLength(1);

    let view = await getCampaign(SESSION, campaignId);
    expect(view.suggestedNotes).toHaveLength(1);
    expect(view.creators.find((c) => c.id === id("Maya"))!.savedNotes).toEqual([]);
    expect(view.reviewItems).toEqual([]);

    const saved = await decideNote(SESSION, view.suggestedNotes[0].id, "save");
    expect(saved.status).toBe("saved");
    expect((await decideNote(SESSION, saved.id, "save")).status).toBe("saved"); // a repeat is harmless
    await expect(decideNote(SESSION, saved.id, "dismiss")).rejects.toBeInstanceOf(ApiFailure);
    view = await getCampaign(SESSION, campaignId);
    expect(view.suggestedNotes).toEqual([]);
    expect(view.creators.find((c) => c.id === id("Maya"))!.savedNotes).toEqual(["I never do paid ads."]);
  });

  it("a dismissed note is never saved, and another session cannot decide it", async () => {
    const { campaignId, slot, send } = await start();
    const ari = await send("Ari", slot("instagram", 0));
    await creatorReply(ari.token, { text: "Sounds great! I always film on trails.", channel: "text", eventKey: ek() });
    const noteId = (await getCampaign(SESSION, campaignId)).suggestedNotes[0].id;
    await expect(decideNote("00000000-0000-4000-8000-0000000000ff", noteId, "save")).rejects.toMatchObject({ status: 404 });
    await decideNote(SESSION, noteId, "dismiss");
    const view = await getCampaign(SESSION, campaignId);
    expect(view.creators.every((c) => c.savedNotes.length === 0)).toBe(true);
  });
});

describe("Test 12: brand views carry no private fields", () => {
  it("brand team view and brand export show no fee, message, note or reserve", async () => {
    const { campaignId, id, slot, send } = await start();
    const ari = await send("Ari", slot("instagram", 0));
    const mayaDraft = await createOffer(SESSION, {
      campaignId,
      creatorId: id("Maya"),
      slotId: slot("instagram", 1),
      kind: "firm",
      lineItems: [{ label: "Post", amountCents: 400_000 }, { label: "Reuse", amountCents: 80_000 }],
    });
    const mayaSent = await approveOffer(SESSION, mayaDraft.id, { eventKey: ek(), expectedVersion: 1 });
    const sam = await send("Sam", slot("tiktok"));
    const lee = await send("Lee", slot("tiktok"));
    await creatorReply(tokenOf(mayaSent.link), { text: "I never do paid ads, by the way.", channel: "text", eventKey: ek() });
    const noteId = (await getCampaign(SESSION, campaignId)).suggestedNotes[0].id;
    await decideNote(SESSION, noteId, "save");
    for (const t of [ari.token, tokenOf(mayaSent.link), sam.token, lee.token]) await creatorConfirm(t, { offerVersion: 1, eventKey: ek() });
    await bookCreators(SESSION, campaignId, { offerIds: [ari.offer.id, mayaSent.offer.id, sam.offer.id], eventKey: ek() });
    await creatorReply(sam.token, { text: "I need to pull out.", channel: "text", eventKey: ek() });
    const raise = (await getSaveOptions(SESSION, campaignId)).options.find((o) => o.kind === "raise_budget")!;
    await createSavePlan(SESSION, campaignId, { option: raise.id, eventKey: ek() });

    const team = await buildBrandTeamView(SESSION, campaignId);
    expect(team).toMatchObject({
      status: "Waiting on the brand",
      slotsFilled: 2,
      slotsTotal: 3,
      totalCents: 920_000,
      capCents: 1_200_000,
      waitingOnBrand: ["Agree to $12,400, $400 more, to keep all 3 videos."],
    });
    expect(team.booked.map((b) => b.name).sort()).toEqual(["Ari", "Maya"]);
    expect(team.changes).toContain("Sam can no longer post.");
    expect(team.risks).toContain("1 of 3 spots still open.");
    expect(team.risks).toContain("Filling every spot is $400 over the budget.");

    const exported = await approveBrandExport(SESSION, campaignId);
    for (const out of [JSON.stringify(team), JSON.stringify(exported)]) {
      for (const fee of ["340000", "480000", "270000", "320000", "3,400", "4,800", "2,700", "3,200", "4,000"]) expect(out).not.toContain(fee);
      for (const secret of ["pull out", "I never do paid ads", "feeCents", "fixedCosts", "reserve", "1,000", "100000", "note", "message"]) {
        expect(out.toLowerCase()).not.toContain(secret.toLowerCase());
      }
    }
  });
});
