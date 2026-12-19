import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COMMON_REPLIES } from "@/components/CommonReplies";

type Row = { message: string; offer: { feeCents: number }; answer: { intents: string[]; edits: Array<{ field: string; value: unknown }> } };
const rows: Row[] = ["data/practice.jsonl", "data/practice-more.jsonl"]
  .flatMap((f) => readFileSync(f, "utf8").trim().split("\n"))
  .map((l) => JSON.parse(l));

describe("what creators often reply", () => {
  it("quotes real practice replies, each read the way it is listed", () => {
    const read = COMMON_REPLIES.map((r) => rows.find((x) => x.message === r.quote)?.answer.intents);
    expect(read).toEqual([["counter"], ["question"], ["question"], ["decline"]]);
  });

  it("names the offer the price was an answer to", () => {
    const row = rows.find((x) => x.message === COMMON_REPLIES[0].quote)!;
    expect(row.offer.feeCents).toBe(250_000);
    expect(row.answer.edits).toMatchObject([{ field: "feeCents", value: 290_000 }]);
  });
});
