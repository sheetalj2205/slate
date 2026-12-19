import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Lineup } from "@/contracts";
import { closeDb, getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import { session as sessionTable } from "@/db/schema";
import { getCampaign, getLineup, whatIf } from "@/server/campaigns";
import { planCampaign, type Person } from "@/components/campaignPlan";
import { canTry, firstToTry, phonePath, priceRange, whatIfSummary } from "@/components/whatIfPlan";
import { approveOffer, createOffer, creatorReply } from "@/server/offers/ledger";

const SESSION = "00000000-0000-4000-8000-000000000013";
let n = 0;
const ek = () => `what-if-test-${Date.now()}-${n++}`;

afterAll(async () => {
  await getDb().delete(sessionTable).where(eq(sessionTable.id, SESSION));
  await closeDb();
});

const lineup = (ids: string[], totalCents: number): Lineup => ({
  picks: ids.map((id) => ({ slotId: id, platform: "instagram", creatorId: id, creatorName: id, feeCents: 1, fit: 1, locked: false, changeReason: null })),
  feesCents: totalCents,
  totalCents,
});

describe("Test 13: What if?", () => {
  it("keeps Maya at $4,900, picks Nia at $5,000, and changes nothing", async () => {
    const campaignId = (await resetSession(getDb(), SESSION)).campaignId!;
    const start = await getCampaign(SESSION, campaignId);
    const maya = start.creators.find((c) => c.name === "Maya")!;
    const draft = await createOffer(SESSION, { campaignId, creatorId: maya.id, slotId: start.slots[1].id, kind: "firm" });
    const { link } = await approveOffer(SESSION, draft.id, { eventKey: ek(), expectedVersion: 1 });
    await creatorReply(link.split("/o/")[1], { text: "Yes if it's $4,800. Does that include ads?", channel: "text", eventKey: ek() });

    // As in the story, Jo has said no.
    const jo = start.creators.find((c) => c.name === "Jo")!;
    const joDraft = await createOffer(SESSION, { campaignId, creatorId: jo.id, slotId: start.slots[2].id, kind: "firm" });
    const joSent = await approveOffer(SESSION, joDraft.id, { eventKey: ek(), expectedVersion: 1 });
    await creatorReply(joSent.link.split("/o/")[1], { text: "No thanks, I'll pass.", channel: "text", eventKey: ek() });

    const before = await getCampaign(SESSION, campaignId);
    const real = await getLineup(SESSION, campaignId);
    const plan = planCampaign(before, real);
    const person = firstToTry([...plan.picks, ...plan.backups].filter(canTry), plan.picks)!;
    expect(person.card.name).toBe("Maya"); // the one who asked for another price
    expect(priceRange(person)).toEqual({ min: 420_000, max: 600_000, step: 10_000 });
    expect(phonePath(before, person.offer?.id)).toBe(link);

    const say = async (feeCents: number) =>
      whatIfSummary({ id: maya.id, name: "Maya" }, real.best, await whatIf(SESSION, campaignId, { creatorId: maya.id, feeCents }), 1_200_000);
    expect(await say(490_000)).toBe("Maya stays. The total with Ari, Maya and Sam is $12,000, the whole budget.");
    expect(await say(500_000)).toBe("Slate would drop Maya and pick Ari, Nia and Sam. The new total is $11,000, with $1,000 left.");

    expect(await getCampaign(SESSION, campaignId)).toEqual(before);
    expect(await getLineup(SESSION, campaignId)).toEqual(real);
  });

  it("says when a backup comes in, stays out, or nothing fits", () => {
    const lee = { id: "Lee", name: "Lee" };
    const real = lineup(["Ari", "Sam"], 600_000);
    expect(whatIfSummary(lee, real, { best: lineup(["Ari", "Lee"], 500_000), totalCents: 500_000, gap: null }, 600_000)).toBe("Lee comes in. The total with Ari and Lee is $5,000, with $1,000 left.");
    expect(whatIfSummary(lee, real, { best: real, totalCents: 600_000, gap: null }, null)).toBe("Lee is still a backup. The total with Ari and Sam is $6,000.");
    expect(whatIfSummary(lee, real, { best: null, totalCents: null, gap: { overCapCents: 40_000, explanation: "$400 over with Lee.", lineup: null, missingPlatforms: [] } }, 600_000)).toBe("No full lineup fits the budget at this price. $400 over with Lee.");
  });

  it("offers nothing to try for someone booked, gone or without a price", () => {
    const person = (status: string | null, feeCents: number | null = 100_000) =>
      ({ feeCents, excluded: false, score: { eligibility: { status: "eligible" } }, offer: status && { status } }) as unknown as Person;
    expect([null, "sent", "negotiating", "said_yes"].map((s) => canTry(person(s)))).toEqual([true, true, true, true]);
    expect(["booked", "declined", "withdrawn", "standby"].map((s) => canTry(person(s)))).toEqual([false, false, false, false]);
    expect(canTry(person(null, null))).toBe(false);
  });
});
