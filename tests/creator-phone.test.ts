import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CreatorOfferView } from "@/contracts";
import { changeMessage, changeRows, numbersToCheck, TAP, termRows } from "@/components/creatorMessages";
import { normalizeIntents } from "@/server/ai/replyReader";
import { readReplyByRules } from "@/server/ai/replyRules";

const example = (name: string) => CreatorOfferView.parse(JSON.parse(readFileSync(`docs/examples/${name}.json`, "utf8")));
const { offer } = example("06-creator-get");

function read(text: string, saidYes = false) {
  const r = readReplyByRules(text, { currentFeeCents: offer.feeCents });
  return { ...r, intents: normalizeIntents(r.intents, r.edits, saidYes).sort() };
}

describe("what the phone buttons send", () => {
  it("is read as what the button says", () => {
    expect(read(TAP.interested)).toMatchObject({ intents: ["interested"], reviewReasons: [] });
    expect(read(TAP.decline)).toMatchObject({ intents: ["decline"], reviewReasons: [] });
    expect(read(TAP.stop).intents).toContain("opt_out");
    expect(read(TAP.dropOut, true).intents).toEqual(["withdrawal"]);
  });

  it("turns price, date and rights into words the reader gets right", () => {
    const text = changeMessage({ feeDollars: "4,800", postDate: "2027-02-14", reuseDays: "14", noAds: true, note: "Does that work?" });
    expect(text).toBe("My price would be $4,800. I'd like to post on February 14, 2027 instead. Only 14 days of reuse. No paid ads. Does that work?");
    const r = read(text);
    expect(r.intents).toEqual(["counter", "question", "rights_limit"]);
    expect(Object.fromEntries(r.edits.map((e) => [e.field, e.value]))).toEqual({ feeCents: 480_000, postDate: "2027-02-14", reuseDays: 14, adsAllowed: false });
  });

  it("sends nothing when nothing was filled in", () => {
    expect(changeMessage({ feeDollars: "", postDate: "", reuseDays: "", noAds: false, note: "  " })).toBe("");
  });
});

describe("test 05: spoken numbers", () => {
  it("asks the creator to check any number that is easy to mishear", () => {
    expect(numbersToCheck("I could do it for fifteen hundred")).toEqual(["$1,500"]);
    expect(numbersToCheck("Yes for $4,800")).toEqual(["$4,800"]);
    expect(numbersToCheck("maybe fifty")).toEqual(["fifty"]);
    expect(numbersToCheck("fifteen, no, fifty")).toEqual(["fifteen", "fifty"]);
    expect(numbersToCheck("Sounds great")).toEqual([]);
  });
});

describe("terms in plain words", () => {
  it("shows every term, and says when one is still open", () => {
    const rows = Object.fromEntries(termRows(offer.terms));
    expect(Object.keys(rows)).toHaveLength(11);
    expect(rows["Reuse"]).toBe("Organic social, US, 30 days from Feb 12");
    expect(rows["Paid ads"]).toBe("Not included");
    expect(Object.fromEntries(termRows({ ...offer.terms, reuse: null }))["Reuse"]).toBe("Not agreed yet");
    expect(Object.fromEntries(termRows({ ...offer.terms, reuse: { ...offer.terms.reuse!, channels: [] } }))["Reuse"]).toBe("No reuse");
  });

  it("test 04: an old link shows what changed, without raw data", () => {
    const reuse = JSON.stringify(offer.terms.reuse);
    const rows = changeRows([
      ...example("10-creator-get-old-link").stale!.changes,
      { field: "postDate", from: "2027-02-12", to: "2027-02-14" },
      { field: "adsAllowed", from: "false", to: "true" },
      { field: "reuse", from: reuse, to: JSON.stringify({ ...offer.terms.reuse, days: 14 }) },
    ]);
    expect(rows).toEqual([
      ["Total fee", "$4,200", "$4,800"],
      ["Post on", "Feb 12", "Feb 14"],
      ["Paid ads", "Not included", "Allowed"],
      ["Reuse", "Organic social, US, 30 days from Feb 12", "Organic social, US, 14 days from Feb 12"],
    ]);
  });
});
