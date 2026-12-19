/** The training-data mapping in scripts/train.ts: practice rows to prompt/completion pairs. No network. */
import { describe, expect, it } from "vitest";
import { SYSTEM, userPrompt } from "@/server/ai/replyReader";
import { contextFor } from "../scripts/practice";
import { prepareRows, toModelReading, toTrainingExample, type LabelledRow } from "../scripts/train";

const offer = {
  brand: "Brightwell, skincare",
  deliverable: "1 Instagram Reel",
  feeCents: 440000,
  postDate: "2027-02-14",
  reuseDays: 30,
  reuseChannels: ["Instagram"],
  adsAllowed: true,
  exclusivity: "None",
  revisions: 2,
  alreadySaidYes: false,
};
const none = { edits: [], questions: [], suggestedNotes: [], needsReview: false };

const counter: LabelledRow = {
  id: "a",
  scenario: "s1",
  channel: "email",
  offer,
  message: "Can we do $4.8k, Instagram and TikTok only, no ads?",
  answer: {
    ...none,
    intents: ["counter", "rights_limit"],
    edits: [
      { field: "feeCents", value: 480000, quote: "$4.8k" },
      { field: "reuseChannels", value: ["Instagram", "TikTok"], quote: "Instagram and TikTok only" },
      { field: "adsAllowed", value: false, quote: "no ads" },
    ],
  },
};
const voice: LabelledRow = { id: "b", scenario: "s2", channel: "voice", offer, message: "I'd want fifteen hundred, or fifty, for this one", answer: { ...none, intents: ["counter"], needsReview: true } };
const question: LabelledRow = {
  id: "c",
  scenario: "s3",
  channel: "text",
  offer,
  message: "will you be sending the product?",
  answer: { ...none, intents: ["question"], questions: [{ text: "whether the product will be sent", quote: "will you be sending the product?" }] },
};
const unsureMachine: LabelledRow = { id: "d", scenario: "s4", channel: "text", offer, message: "hmm ok", answer: { ...none, intents: ["ambiguous"], needsReview: true }, source: "adaption", reviewReasons: ["The reply is ambiguous."] };

describe("toTrainingExample", () => {
  it("uses the live reader's prompt and the reader's output shape with string values", () => {
    const ex = toTrainingExample(counter);
    expect(ex.prompt).toBe(`${SYSTEM}\n\n${userPrompt(contextFor(counter))}`);
    expect(ex.prompt).toContain('<reply channel="email">\nCan we do $4.8k');
    expect(JSON.parse(ex.completion)).toEqual({
      intents: ["counter", "rights_limit"],
      edits: [
        { field: "feeCents", value: "480000", quote: "$4.8k" },
        { field: "reuseChannels", value: "Instagram, TikTok", quote: "Instagram and TikTok only" },
        { field: "adsAllowed", value: "false", quote: "no ads" },
      ],
      questions: [],
      suggestedNotes: [],
      uncertain: false,
      uncertaintyReason: "",
    });
  });

  it("marks needsReview as uncertain with a reason", () => {
    expect(toModelReading(voice)).toMatchObject({ uncertain: true, uncertaintyReason: expect.stringContaining("similar numbers") });
    expect(toModelReading(unsureMachine).uncertaintyReason).toBe("The reply is ambiguous.");
    expect(toModelReading(question).questions).toEqual([{ text: "whether the product will be sent", quote: "will you be sending the product?" }]);
  });
});

describe("prepareRows", () => {
  it("drops unsure machine labels, keeps unsure human ones, and dedupes by message with humans first", () => {
    const machineCopy: LabelledRow = { ...question, id: "e", source: "adaption", answer: { ...question.answer, intents: ["interested"] } };
    const p = prepareRows([machineCopy, counter, voice, question, unsureMachine], { holdout: 0, seed: 1 });
    expect(p.skippedUnsure).toBe(1);
    expect(p.duplicates).toBe(1);
    expect(p.train.map((r) => r.id).sort()).toEqual(["a", "b", "c"]);
  });

  it("sets aside the same seeded holdout every time, from human labels", () => {
    const rows = [counter, voice, question, { ...unsureMachine, answer: { ...unsureMachine.answer, needsReview: false } }];
    const a = prepareRows(rows, { holdout: 2, seed: 7 });
    const b = prepareRows(rows, { holdout: 2, seed: 7 });
    expect(a.holdout.map((r) => r.id)).toEqual(b.holdout.map((r) => r.id));
    expect(a.holdout.every((r) => !r.source)).toBe(true);
    expect(a.train).toHaveLength(2);
    expect(a.train.some((r) => a.holdout.includes(r))).toBe(false);
  });
});
