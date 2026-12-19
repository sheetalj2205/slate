/** Counter-offer suggestions: option maths, budget fit, trade pricing and the draft-amount check. */
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { northlineBaseTerms } from "@/db/northline";

const adaptionJson = vi.fn();
vi.mock("@/server/ai/adaption", () => ({ adaptionJson: (...a: unknown[]) => adaptionJson(...a) }));

const { amountsOk, buildOptions, halfwayCents, suggestFor, suggestResponse } = await import("@/server/offers/counterSuggest");
type SuggestInput = Parameters<typeof buildOptions>[0];

const maya = (over: Partial<SuggestInput> = {}): SuggestInput => ({
  creatorName: "Maya",
  brandName: "Northline",
  currentFeeCents: 420_000,
  terms: { ...northlineBaseTerms(), deliverable: "1 Instagram Reel" },
  edits: [{ field: "feeCents", value: 480_000 }],
  capCents: 1_200_000,
  fixedCostsCents: 100_000,
  otherFeesCents: 610_000, // Ari $3,400 + Sam $2,700
  rateCents: 420_000,
  minFeeCents: 400_000,
  deadline: "2027-02-15",
  ...over,
});
const ids = { interpretationId: "i1", offerId: "o1" };
const byKind = (opts: ReturnType<typeof buildOptions>["options"], k: string) => opts.find((o) => o.kind === k)!;

afterEach(() => {
  vi.unstubAllEnvs();
  adaptionJson.mockReset();
});

describe("option maths", () => {
  it("rounds halfway to a sensible amount and never lands on either end", () => {
    expect(halfwayCents(420_000, 480_000)).toBe(450_000);
    expect(halfwayCents(340_000, 375_000)).toBe(360_000); // $3,575 -> nearest $50
    expect(halfwayCents(420_000, 425_000)).toBe(422_500); // $50 step would hit the ask: whole dollars
    expect(halfwayCents(1_000_000, 1_130_000)).toBe(1_070_000); // $10,650 -> nearest $100 from $10,000
    expect(halfwayCents(50_000, 57_000)).toBe(54_000); // $10 step under $1,000
    expect(halfwayCents(420_000, 420_100)).toBeNull(); // no sensible amount in between
  });

  it("prices Maya's $4,800 counter against the budget and recommends halfway (ask is 14% over her CRM rate)", () => {
    const { options, recommended } = buildOptions(maya());
    expect(options.map((o) => o.kind)).toEqual(["accept", "meet_halfway", "trade", "hold"]);
    expect(byKind(options, "accept")).toMatchObject({ totalCents: 480_000, deltaCents: 60_000, budgetLeftCents: 10_000, fitsBudget: true });
    expect(byKind(options, "meet_halfway")).toMatchObject({ totalCents: 450_000, deltaCents: 30_000, budgetLeftCents: 40_000, fitsBudget: true });
    expect(byKind(options, "hold")).toMatchObject({ totalCents: 420_000, deltaCents: 0, budgetLeftCents: 70_000, changes: [] });
    expect(byKind(options, "accept").why).toContain("$600 above the $4,200 rate in the CRM");
    expect(recommended).toBe("meet_halfway");
  });

  it("prices the trade with the reuse rule: the ask minus the $800 reuse part, with no reuse", () => {
    const trade = byKind(buildOptions(maya()).options, "trade");
    expect(trade.totalCents).toBe(400_000);
    expect(trade.deltaCents).toBe(-20_000);
    expect(trade.changes).toEqual([{ field: "feeCents", value: 400_000 }, { field: "reuseChannels", value: [] }]);
    expect(trade.why).toContain("$800 reuse part");
    // Below the creator's CRM minimum, the trade is not offered.
    expect(buildOptions(maya({ minFeeCents: 450_000 })).options.some((o) => o.kind === "trade")).toBe(false);
  });

  it("checks budget fit and falls back when accepting goes over", () => {
    const { options, recommended } = buildOptions(maya({ otherFeesCents: 680_000 }));
    expect(byKind(options, "accept")).toMatchObject({ fitsBudget: false, budgetLeftCents: -60_000 });
    expect(byKind(options, "accept").why).toContain("puts the plan $600 over the budget");
    expect(byKind(options, "meet_halfway").fitsBudget).toBe(false);
    expect(byKind(options, "trade")).toMatchObject({ fitsBudget: true, budgetLeftCents: 20_000 });
    expect(recommended).toBe("trade");
    expect(buildOptions(maya({ otherFeesCents: 800_000 })).recommended).toBe("hold");
  });

  it("accepts an ask close to the confirmed rate outright", () => {
    expect(buildOptions(maya({ edits: [{ field: "feeCents", value: 440_000 }] })).recommended).toBe("accept");
  });

  it("a rights limit to no reuse offers the same fee or the fee without the reuse part", () => {
    const { options, recommended } = buildOptions(maya({ edits: [{ field: "reuseChannels", value: [] }], minFeeCents: 300_000 }));
    expect(byKind(options, "accept")).toMatchObject({ totalCents: 420_000, deltaCents: 0, changes: [{ field: "reuseChannels", value: [] }] });
    expect(byKind(options, "trade")).toMatchObject({ totalCents: 340_000, deltaCents: -80_000 });
    expect(options.some((o) => o.kind === "meet_halfway")).toBe(false);
    expect(recommended).toBe("accept");
  });

  it("does not recommend a post date after the deadline", () => {
    const { options, recommended } = buildOptions(maya({ edits: [{ field: "postDate", value: "2027-02-20" }] }));
    expect(byKind(options, "accept").why).toContain("2027-02-20 is after the 2027-02-15 deadline");
    expect(recommended).toBe("hold");
  });

  it("ignores edits that match the current offer and offers only hold", () => {
    const { options, recommended } = buildOptions(maya({ edits: [{ field: "feeCents", value: 420_000 }] }));
    expect(options.map((o) => o.kind)).toEqual(["hold"]);
    expect(recommended).toBe("hold");
  });
});

describe("draft wording", () => {
  it("checks a draft mentions only allowed amounts", () => {
    expect(amountsOk("We can meet you at $4,500 for the Reel, posting 2027-02-12, 30 days of reuse.", [450_000])).toBe(true);
    expect(amountsOk("We can't do $4,800, but $4,500 works.", [450_000])).toBe(false);
    expect(amountsOk("How about 4,600?", [450_000])).toBe(false);
    expect(amountsOk("We can do $4.6k.", [450_000])).toBe(false);
  });

  it("uses the template when no Adaption key is set", async () => {
    const s = await suggestFor(maya(), ids);
    expect(s.source).toBe("rules");
    expect(s.recommended).toBe("meet_halfway");
    expect(s.draftReply).toContain("$4,500 for the 1 Instagram Reel");
    expect(amountsOk(s.draftReply, [450_000])).toBe(true);
    expect(adaptionJson).not.toHaveBeenCalled();
  });

  const words = (draft: string) => ({
    draftReply: draft,
    why: [
      { kind: "accept", text: "Paying $4,800 leaves $100." },
      { kind: "meet_halfway", text: "Meeting at $4,500 leaves $400." },
      { kind: "trade", text: "$4,000 with no reuse leaves $900." },
      { kind: "hold", text: "Keeping $4,200 leaves $700." },
    ],
  });

  it("uses Adaption's wording when its amounts match the recommended option", async () => {
    vi.stubEnv("ADAPTION_API_KEY", "test-key");
    vi.stubEnv("SLATE_AI", "");
    adaptionJson.mockResolvedValue(words("Hi Maya! We'd love to meet you at $4,500 for the Reel."));
    const s = await suggestFor(maya(), ids, "Yes if it's $4.8k");
    expect(s.source).toBe("adaption");
    expect(s.draftReply).toBe("Hi Maya! We'd love to meet you at $4,500 for the Reel.");
    expect(s.options.find((o) => o.kind === "hold")!.why).toBe("Keeping $4,200 leaves $700.");
    // Numbers stay from code whatever the model says.
    expect(s.options.find((o) => o.kind === "meet_halfway")!.totalCents).toBe(450_000);
  });

  it("falls back to the template when Adaption's draft mentions another amount, or fails", async () => {
    vi.stubEnv("ADAPTION_API_KEY", "test-key");
    vi.stubEnv("SLATE_AI", "");
    adaptionJson.mockResolvedValue(words("Hi Maya, we can do $4,600."));
    const bad = await suggestFor(maya(), ids);
    expect(bad.source).toBe("rules");
    expect(bad.draftReply).toContain("$4,500");
    adaptionJson.mockRejectedValue(new Error("Adaption returned 500"));
    expect((await suggestFor(maya(), ids)).source).toBe("rules");
  });
});

describe("POST /api/interpretations/:id/suggest (database)", async () => {
  const { closeDb, getDb } = await import("@/db/client");
  const { resetSession } = await import("@/db/seed");
  const { session } = await import("@/db/schema");
  const { getCampaign } = await import("@/server/campaigns");
  const { approveOffer, createOffer, creatorConfirm, creatorReply } = await import("@/server/offers/ledger");
  const { ApiFailure } = await import("@/server/errors");
  const SESSION = "00000000-0000-4000-8000-00000000c5a1";
  let n = 0;
  const ek = () => `suggest-test-${Date.now()}-${n++}`;

  afterAll(async () => {
    await getDb().delete(session).where(eq(session.id, SESSION));
    await closeDb();
  });

  it("suggests for Maya's counter, and refuses other sessions and plain replies", async () => {
    vi.stubEnv("SLATE_AI", "rules");
    const campaignId = (await resetSession(getDb(), SESSION)).campaignId!;
    const view = await getCampaign(SESSION, campaignId);
    const who = (name: string) => view.creators.find((c) => c.name === name)!.id;
    const slot = (p: string, i = 0) => view.slots.filter((s) => s.platform === p)[i].id;
    const invite = async (name: string, slotId: string) => {
      const d = await createOffer(SESSION, { campaignId, creatorId: who(name), slotId, kind: "firm" });
      const sent = await approveOffer(SESSION, d.id, { eventKey: ek(), expectedVersion: 1 });
      return sent.link.split("/o/")[1];
    };
    const ari = await invite("Ari", slot("instagram", 0));
    const mayaToken = await invite("Maya", slot("instagram", 1));
    const sam = await invite("Sam", slot("tiktok"));
    for (const t of [ari, sam]) await creatorConfirm(t, { offerVersion: 1, eventKey: ek() });

    const counter = await creatorReply(mayaToken, { text: "Yes if it's $4.8k. Does that include ads?", channel: "text", eventKey: ek() });
    const s = await suggestResponse(SESSION, counter.interpretationId);
    expect(s.source).toBe("rules");
    const accept = s.options.find((o) => o.kind === "accept")!;
    expect(accept.totalCents).toBe(480_000);
    // Cheapest full plan with Maya at each fee: Ari $3,400 + Sam $2,700 + $1,000 fixed, $12,000 cap.
    expect(s.options.map((o) => [o.kind, o.totalCents, o.budgetLeftCents])).toEqual([
      ["accept", 480_000, 10_000],
      ["meet_halfway", 450_000, 40_000],
      ["trade", 400_000, 90_000],
      ["hold", 420_000, 70_000],
    ]);
    expect(s.recommended).toBe("meet_halfway");
    expect(s.draftReply).toContain("$4,500");
    expect(s.draftReply).toContain("Maya");
    // Each option has its own reply, with its own price and an answer about ads.
    expect(accept.draftReply).toContain("$4,800");
    expect(accept.draftReply).not.toContain("$4,500");
    for (const o of s.options) expect(o.draftReply, o.kind).toContain("Paid ads are not included.");

    await expect(suggestResponse("00000000-0000-4000-8000-00000000dead", counter.interpretationId)).rejects.toMatchObject({ status: 404 });
    const plain = await creatorReply(ari, { text: "Sounds great!", channel: "text", eventKey: ek() });
    const err = await suggestResponse(SESSION, plain.interpretationId).catch((e) => e);
    expect(err).toBeInstanceOf(ApiFailure);
    expect(err.status).toBe(400);
  });
});
