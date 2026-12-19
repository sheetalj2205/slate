import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CampaignView, LineupResponse, type OfferView } from "@/contracts";
import { planCampaign } from "@/components/campaignPlan";
import { shortDate } from "@/components/format";

const example = (name: string) => JSON.parse(readFileSync(`docs/examples/${name}.json`, "utf8"));
const campaign = CampaignView.parse(example("02-campaign-get"));
const lineup = LineupResponse.parse(example("03-lineup-post"));
const names = (people: Array<{ card: { name: string } }>) => people.map((p) => p.card.name).sort();

describe("campaign screen groups", () => {
  it("shows three picks, three backups and Rex as blocked", () => {
    const plan = planCampaign(campaign, lineup);
    expect(names(plan.picks)).toEqual(["Ari", "Jo", "Maya"]);
    expect(names(plan.backups)).toEqual(["Lee", "Nia", "Sam"]);
    expect(names(plan.others)).toEqual(["Rex"]);
    expect(plan.others[0].score.eligibility.status).toBe("blocked");
    expect(names(plan.toInvite)).toEqual(["Ari", "Jo", "Lee", "Maya", "Nia", "Sam"]);
  });

  it("invites each creator for a spot on their own platform", () => {
    for (const p of planCampaign(campaign, lineup).toInvite) {
      expect(p.card.platforms).toContain(campaign.slots.find((s) => s.id === p.slotId)!.platform);
    }
  });

  it("never invites twice, but picks up a draft that was not sent", () => {
    const [ari, maya] = ["Ari", "Maya"].map((n) => campaign.creators.find((c) => c.name === n)!);
    const offer = (creatorId: string, status: string) => ({ id: creatorId, creatorId, status, version: 1, feeCents: 1 }) as OfferView;
    const plan = planCampaign({ ...campaign, offers: [offer(ari.id, "sent"), offer(maya.id, "draft")] }, lineup);
    expect(names(plan.toInvite)).toEqual(["Jo", "Lee", "Maya", "Nia", "Sam"]);
  });

  it("shows dates without a time-zone shift", () => {
    expect(shortDate("2027-02-15")).toBe("Feb 15");
    expect(shortDate(null)).toBe("Not set");
  });
});
