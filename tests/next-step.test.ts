import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CampaignView, LineupResponse, type CrmDeal, type OfferView } from "@/contracts";
import { planCampaign, type Person } from "@/components/campaignPlan";
import { points, shortReason } from "@/components/creatorReason";
import { isFilled, keyTerms, spotsOf, whyNot } from "@/components/dealPlan";
import { nextStep, type Facts } from "@/components/nextStep";
import type { ReviewGroup } from "@/components/replyPlan";
import { CRM_DEALS } from "@/db/crm";

const person = (name: string, status?: string, feeCents = 100_000) =>
  ({ id: name, card: { name }, feeCents, offer: status ? { status, creatorId: name, feeCents } : null }) as unknown as Person;
const message = (name: string, intents: string[], status = "negotiating") =>
  ({ offer: { creatorId: name, creatorName: name, status, feeCents: 420_000 } as OfferView, items: [], latest: { intents } }) as unknown as ReviewGroup;
const facts = (over: Partial<Facts> = {}): Facts => ({
  blocked: null, spots: 3, open: 3, invited: true, toInvite: [], wanted: [], ready: [], chose: false, cannotBook: null,
  waitingFor: [], said_no: [], groups: [], askedCents: () => null, saving: null, brand: "Northline", shared: "no", ...over,
});
const [ari, maya, sam] = ["Ari", "Maya", "Sam"].map((n) => person(n, "said_yes"));

describe("what to do next", () => {
  it("starts with the invites", () => {
    const s = nextStep(facts({ invited: false, toInvite: [person("Ari"), person("Lee")] }));
    expect(s).toMatchObject({ at: 1, main: "invite" });
    expect(s.say).toBe("Slate checked your roster and picked the best 3 creators for this budget. Send the invites.");
  });

  it("puts a creator the plan needs before booking, and says what they asked for", () => {
    const s = nextStep(facts({ wanted: [ari, maya, sam], ready: [ari, sam], groups: [message("Maya", ["counter", "question"])], askedCents: () => 480_000, said_no: ["Jo"] }));
    expect(s).toMatchObject({ at: 2, main: null, sub: "Jo said no. Slate's picks are now Ari, Maya and Sam." });
    expect(s.say).toBe("Maya wants $4,800 instead of $4,200. Answer Maya in Messages.");
  });

  it("books when everyone picked said yes, even if a backup has a question", () => {
    const all = { wanted: [ari, maya, sam], ready: [ari, maya, sam] };
    expect(nextStep(facts({ ...all, groups: [message("Lee", ["question"])] }))).toMatchObject({ at: 3, main: "book" });
    // Someone who said yes and then asked for more is answered first.
    expect(nextStep(facts({ ...all, groups: [message("Maya", ["counter"], "said_yes")] }))).toMatchObject({ at: 2, main: null });
  });

  it("never offers a booking that can't go through", () => {
    const s = nextStep(facts({ wanted: [ari], ready: [ari], chose: true, cannotBook: "Ari would go $400 over the budget." }));
    expect(s).toMatchObject({ say: "Ari would go $400 over the budget.", main: null });
  });

  it("waits, and lets the manager book the ones who said yes", () => {
    expect(nextStep(facts({ wanted: [ari, maya], ready: [ari], waitingFor: [maya] }))).toMatchObject({ say: "Ari said yes. Waiting for Maya to reply.", main: null, also: "book" });
    // "I'm interested" is a reply but not a yes, so it isn't "waiting to reply" any more.
    const [nova, iris, dez] = [person("Nova", "interested"), person("Iris", "sent"), person("Dez", "sent")];
    expect(nextStep(facts({ waitingFor: [nova, iris, dez] })).say).toBe("Nova is interested but hasn't said yes yet. Waiting for Iris and Dez to reply.");
    expect(nextStep(facts({ waitingFor: [nova] })).say).toBe("Nova is interested but hasn't said yes yet.");
    expect(nextStep(facts({ waitingFor: [iris, dez] })).say).toBe("Invites sent. Waiting for Iris and Dez to reply.");
    expect(nextStep(facts({ wanted: [ari, nova], ready: [ari], waitingFor: [nova] })).say).toBe("Ari said yes. Nova is interested but hasn't said yes yet.");
  });

  it("walks through saving the deal, then sharing it", () => {
    const saving = { leavers: ["Sam"], waitingFor: null, bookName: null, hasOptions: true };
    expect(nextStep(facts({ open: 1, saving })).say).toBe("Sam dropped out. Pick a way to save the deal.");
    expect(nextStep(facts({ open: 1, saving: { ...saving, waitingFor: "Northline" } })).say).toBe("Waiting for Northline to say yes.");
    expect(nextStep(facts({ open: 1, saving: { ...saving, bookName: "Lee" } })).say).toContain("Book Lee");
    expect(nextStep(facts({ open: 0 }))).toMatchObject({ at: 4, main: "share" });
    expect(nextStep(facts({ open: 0, shared: "yes" }))).toMatchObject({ at: 4, main: null });
  });
});

describe("why this creator", () => {
  const example = (name: string) => JSON.parse(readFileSync(`docs/examples/${name}.json`, "utf8"));
  const plan = planCampaign(CampaignView.parse(example("02-campaign-get")), LineupResponse.parse(example("03-lineup-post")));

  it("gives a short reason from the score, and points that add up to the fit", () => {
    const m = plan.picks.find((p) => p.card.name === "Maya")!;
    expect(shortReason(m.score)).toBe("Past work covers running and footwear. 71% of their audience is in the US.");
    expect(m.score.reasons.map(points)).toEqual([{ got: 25, of: 35 }, { got: 30, of: 30 }, { got: 20, of: 20 }, { got: 15, of: 15 }]);
  });

  it("says so when something isn't known", () => {
    const score = structuredClone(plan.picks[0].score);
    score.reasons.find((r) => r.factor === "relevant_work")!.reason = "No work sample on file (scored 0).";
    score.reasons.find((r) => r.factor === "audience")!.reason = "Audience market share unknown (scored 0).";
    expect(shortReason(score)).toBe("No past work on file. We don't know where their audience is.");
  });
});

describe("a deal in the CRM", () => {
  const northline = CRM_DEALS[0];
  const at = (stage: string): CrmDeal => ({ ...northline, stage, brand: "Marrowby" });

  it("opens in Slate only once the brand has agreed", () => {
    expect(whyNot(northline)).toBeNull();
    for (const stage of ["Waiting for the brand", "Negotiating", "New request"]) expect(whyNot(at(stage))).toBe("You can open this deal in Slate once Marrowby agrees to it.");
    expect(whyNot(at("Finished"))).toContain("finished");
    expect(whyNot(at("Completed"))).toContain("finished");
    expect(whyNot(at("Live"))).toContain("already live");
    expect(["Live", "Completed", "Agreed with brand", "Proposal sent"].map((stage) => isFilled(at(stage)))).toEqual([true, true, false, false]);
  });

  it("lists every video and the key terms", () => {
    expect(spotsOf(northline).map((s) => s.work)).toEqual(["Instagram Reel", "Instagram Reel", "TikTok video"]);
    expect(keyTerms(northline)).toContainEqual(["Other costs", "$1,000"]);
    expect(keyTerms({ ...northline, reuse: null })).toContainEqual(["Reuse", "Not agreed yet"]);
  });
});
