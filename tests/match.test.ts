import { describe, expect, it } from "vitest";
import { buildLineup, type LineupInput } from "@/server/match/lineup";
import { checkEligibility } from "@/server/match/eligibility";
import { NORTHLINE_CAMPAIGN, NORTHLINE_CREATORS } from "@/db/northline";
import type { BriefInput, CreatorInput } from "@/server/match/types";

const brief: BriefInput = {
  brand: "Northline",
  categoryKeywords: NORTHLINE_CAMPAIGN.categoryKeywords,
  audienceMarket: "US",
  startDate: NORTHLINE_CAMPAIGN.startDate,
  endDate: NORTHLINE_CAMPAIGN.endDate,
  contentOnly: false,
};
const creators: CreatorInput[] = NORTHLINE_CREATORS.map((c) => ({ ...c, id: c.name, optedOut: false }));
const slots = NORTHLINE_CAMPAIGN.slots.map((s, i) => ({ id: `s${i}`, platform: s.platform, deliverable: s.deliverable }));
const base: LineupInput = { brief, slots, creators, capCents: 1_200_000, fixedCostsCents: 100_000 };
const names = (l: { picks: { creatorName: string }[] } | null) => l?.picks.map((p) => p.creatorName).sort();

describe("Northline lineup", () => {
  it("suggests the original three and invites backups for each platform", async () => {
    const r = await buildLineup(base);
    expect(r.solverStatus).toBe("optimal");
    expect(names(r.best)).toEqual(["Ari", "Jo", "Maya"]);
    expect(r.best!.totalCents).toBe(1_190_000);
    expect(r.invite.map((i) => i.creatorName).sort()).toEqual(["Ari", "Jo", "Lee", "Maya", "Nia", "Sam"]);
    const rex = r.candidates.find((c) => c.name === "Rex")!;
    expect(rex.eligibility.status).toBe("blocked");
  });

  it("after Maya's counter and Jo's decline, picks Sam at $11,900 and puts Lee on standby", async () => {
    const r = await buildLineup({ ...base, askCents: { Maya: 480_000 }, out: { Jo: "Declined" } });
    expect(names(r.best)).toEqual(["Ari", "Maya", "Sam"]);
    expect(r.best!.totalCents).toBe(1_190_000);
    expect(r.standby.map((s) => s.creatorName)).toEqual(expect.arrayContaining(["Lee", "Nia"]));
  });

  it("what if: Maya stays up to $4,900, and at $5,000 Slate picks Ari, Nia and Sam for $11,000", async () => {
    const at4900 = await buildLineup({ ...base, askCents: { Maya: 490_000 }, out: { Jo: "Declined" } });
    expect(names(at4900.best)).toEqual(["Ari", "Maya", "Sam"]);
    expect(at4900.best!.totalCents).toBe(1_200_000);
    const at5000 = await buildLineup({ ...base, askCents: { Maya: 500_000 }, out: { Jo: "Declined" } });
    expect(names(at5000.best)).toEqual(["Ari", "Nia", "Sam"]);
    expect(at5000.best!.totalCents).toBe(1_100_000);
  });

  it("reports a $400 gap with Lee when Sam leaves after Ari and Maya are booked", async () => {
    const r = await buildLineup({
      ...base,
      askCents: { Maya: 480_000 },
      out: { Jo: "Declined", Sam: "Withdrew" },
      locked: { Ari: "s0", Maya: "s1" },
    });
    expect(r.best).toBeNull();
    expect(r.solverStatus).toBe("infeasible");
    expect(r.gap!.overCapCents).toBe(40_000);
    expect(r.gap!.explanation).toBe("$400 over with Lee");
  });

  it("before anyone is booked, Sam leaving makes Ari, Nia and Lee the best fit at $11,500", async () => {
    const r = await buildLineup({ ...base, askCents: { Maya: 480_000 }, out: { Jo: "Declined", Sam: "Withdrew" } });
    expect(names(r.best)).toEqual(["Ari", "Lee", "Nia"]);
    expect(r.best!.totalCents).toBe(1_150_000);
  });
});

describe("Test 01: exclusivity", () => {
  const rex = creators.find((c) => c.name === "Rex")!;
  it("blocks an active competing shoe deal", () => {
    expect(checkEligibility(rex, brief).status).toBe("blocked");
  });
  it("lets an expired deal pass", () => {
    const expired = { ...rex, evidence: rex.evidence.map((e) => (e.kind === "contract" ? { ...e, endDate: "2026-12-01" } : e)) };
    const r = checkEligibility(expired, brief);
    expect(r.status).toBe("eligible");
    expect(r.warnings.join(" ")).toContain("Past exclusivity");
  });
  it("sends a deal with no end date to review", () => {
    const open = { ...rex, evidence: rex.evidence.map((e) => (e.kind === "contract" ? { ...e, endDate: null } : e)) };
    expect(checkEligibility(open, brief).status).toBe("review");
  });
});

describe("pinned creators", () => {
  const id = (name: string) => creators.find((c) => c.name === name)!.id;
  const names = (r: Awaited<ReturnType<typeof buildLineup>>) => r.best?.picks.map((p) => p.creatorName).sort();

  it("keeps a pinned creator in the lineup", async () => {
    expect(names(await buildLineup(base))).not.toContain("Lee");
    expect(names(await buildLineup({ ...base, pinned: [id("Lee")] }))).toContain("Lee");
  });

  it("finds no lineup when two pinned creators need the same spot", async () => {
    const r = await buildLineup({ ...base, pinned: [id("Lee"), id("Sam")] });
    expect(r.best).toBeNull();
    expect(r.gap).not.toBeNull();
  });

  it("ignores a pin once every spot that creator could take is booked", async () => {
    const locked = { [id("Sam")]: slots.find((s) => s.platform === "tiktok")!.id };
    const r = await buildLineup({ ...base, pinned: [id("Lee")], locked });
    expect(names(r)).toContain("Sam");
  });
});
