import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { CampaignView, type OfferView, type SaveOption } from "@/contracts";
import { bookingCheck, canAnswer, compareTerms, currentOffer, missesFee, nextOffer, previewOption, reviewGroups, strayAmounts, timeAgo, waitingLine, withoutNotice, type Board } from "@/components/replyPlan";

const example = () => {
  const raw = JSON.parse(readFileSync("docs/examples/08-campaign-after-replies.json", "utf8"));
  return CampaignView.parse(raw);
};
let campaign: CampaignView;
let of: (name: string) => OfferView;
beforeEach(() => {
  campaign = example();
  of = (name) => campaign.offers.find((o) => o.creatorName === name)!;
});

describe("answering a counter", () => {
  it("shows the sent and new terms side by side, and marks only what changes", () => {
    const next = nextOffer(of("Maya"), [{ field: "feeCents", value: 480_000 }]);
    expect(next.lineItems).toEqual([{ label: "Post", amountCents: 400_000 }, { label: "Reuse", amountCents: 80_000 }]);
    const rows = compareTerms(of("Maya"), next);
    expect(rows[0]).toEqual({ label: "Fee", from: "$4,200", to: "$4,800", changed: true });
    expect(rows.filter((r) => r.changed)).toHaveLength(1);
    expect(rows.map((r) => r.label)).toEqual(["Fee", "Post on", "Reuse", "Paid ads"]);
  });

  it("dropping reuse takes its price off too, and changes nothing on the offer already sent", () => {
    const next = nextOffer(of("Maya"), [{ field: "feeCents", value: 400_000 }, { field: "reuseChannels", value: [] }]);
    expect(next.lineItems).toEqual([{ label: "Post", amountCents: 400_000 }]);
    expect(next.terms.reuse?.channels).toEqual([]);
    expect(of("Maya").terms.reuse?.channels).not.toEqual([]);
  });

  it("warns when the words and the offer disagree on money", () => {
    const next = nextOffer(of("Maya"), [{ field: "feeCents", value: 480_000 }]);
    expect(strayAmounts("We can do $4,800, up from $4,200.", of("Maya"), next)).toEqual([]);
    expect(strayAmounts("We can do $4,500.", of("Maya"), next)).toEqual(["$4,500"]);
    expect(missesFee("We can do $4,500.", 480_000)).toBe(true);
    expect(missesFee("Paid ads are not included.", 480_000)).toBe(false);
  });

  it("leaves out the line the server adds", () => {
    expect(withoutNotice(campaign.reviewItems[0].draftReply)).not.toContain("final choice");
  });
});

describe("the review list", () => {
  it("has one card per creator, with every open message", () => {
    const first = campaign.reviewItems[0];
    campaign.reviewItems.push({ ...first, interpretationId: "second", messageText: "Any news?" });
    const [group, ...more] = reviewGroups(campaign);
    expect(more).toHaveLength(0);
    expect(group.items).toHaveLength(2);
    expect(group.latest.interpretationId).toBe("second");
  });

  it("uses the newest sent offer, and skips a draft that never went out", () => {
    const maya = of("Maya");
    campaign.offers.push({ ...maya, id: "draft-2", version: 2, status: "draft" });
    expect(currentOffer(campaign, maya.creatorId)?.id).toBe(maya.id);
    campaign.offers.push({ ...maya, id: "sent-3", version: 3, status: "sent" });
    expect(currentOffer(campaign, maya.creatorId)?.id).toBe("sent-3");
  });

  it("never offers to replace a booked creator's offer", () => {
    expect(canAnswer({ ...of("Ari"), status: "booked" })).toBe(false);
    expect(canAnswer({ ...of("Sam"), status: "withdrawn" })).toBe(false);
    expect(canAnswer(of("Maya"))).toBe(true);
  });
});

describe("booking", () => {
  it("adds up fees and other costs, and says what is left", () => {
    expect(bookingCheck(campaign, [of("Ari"), { ...of("Maya"), feeCents: 480_000 }, of("Sam")])).toMatchObject({ totalCents: 1_190_000, leftCents: 10_000, openAfter: 0, ok: true });
  });

  it("refuses two people for one spot, going over budget, and nobody", () => {
    expect(bookingCheck(campaign, [of("Sam"), of("Lee")])).toMatchObject({ crowded: "tiktok", ok: false });
    expect(bookingCheck(campaign, [of("Ari"), { ...of("Maya"), feeCents: 480_000 }, of("Lee")])).toMatchObject({ leftCents: -40_000, crowded: null, ok: false });
    expect(bookingCheck(campaign, []).ok).toBe(false);
  });
});

describe("trying a way to save the deal on the board", () => {
  const board: Board = {
    picks: [
      { key: "1", name: "Ari", feeCents: 340_000, booked: true },
      { key: "2", name: "Maya", feeCents: 480_000, booked: true },
      { key: "3", name: "Lee", feeCents: 320_000, booked: false },
    ],
    totalCents: 1_240_000,
    capCents: 1_200_000,
  };
  const option = (o: Partial<SaveOption>) => ({ kind: "raise_budget", newTotalCents: 1_240_000, newCapCents: 1_240_000, offerFeeCents: 320_000, ...o }) as SaveOption;

  it("shows each way's total and budget, and never moves booked creators", () => {
    expect(previewOption(board, option({}))).toMatchObject({ totalCents: 1_240_000, capCents: 1_240_000 });
    const lower = previewOption(board, option({ kind: "lower_offer", newTotalCents: 1_200_000, newCapCents: 1_200_000, offerFeeCents: 280_000 }));
    expect(lower.picks.map((p) => p.feeCents)).toEqual([340_000, 480_000, 280_000]);
    const fewer = previewOption(board, option({ kind: "fewer_videos", newTotalCents: 920_000, newCapCents: 1_200_000, offerFeeCents: null }));
    expect(fewer.picks.map((p) => p.name)).toEqual(["Ari", "Maya"]);
    expect(previewOption(board, null)).toBe(board);
  });
});

describe("waiting for replies", () => {
  const now = Date.parse("2026-12-19T12:00:00Z");
  const offer = (creatorName: string, over: object = {}) => ({ id: creatorName, creatorId: creatorName, creatorName, status: "sent", sentAt: "2026-12-19T10:00:00Z", ...over });
  const campaign = (offers: object[]) => ({ offers }) as unknown as Parameters<typeof waitingLine>[0];

  it("says who was invited and when", () => {
    expect(waitingLine(campaign([offer("Ari"), offer("Maya"), offer("Jo")]), now)).toBe("Replies land here. Waiting to hear from Ari, Maya and Jo, last invited 2 hours ago.");
    expect(timeAgo("2026-12-19T11:59:40Z", now)).toBe("just now");
    expect(timeAgo("2026-12-19T11:59:00Z", now)).toBe("1 minute ago");
    expect(timeAgo("2026-12-16T12:00:00Z", now)).toBe("3 days ago");
  });

  it("leaves out anyone who answered or was never sent anything", () => {
    expect(waitingLine(campaign([offer("Ari", { status: "said_yes" }), offer("Maya", { status: "draft", sentAt: null }), offer("Jo")]), now)).toContain("from Jo, last");
    expect(waitingLine(campaign([offer("Ari", { status: "booked" })]), now)).toBeNull();
  });
});
