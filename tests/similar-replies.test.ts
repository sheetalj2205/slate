/** Similar past replies from Adaption's file_search, with the network faked. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearSimilarCache,
  examplesBlock,
  examplesFromOutput,
  excludeSelf,
  exampleRowFor,
  findSimilarReplies,
  parseResultText,
  type PracticeRow,
} from "@/server/ai/similarReplies";

const DS = "8c5b5ad2-cc0b-4975-b2b4-713f1d28a4fd";

const practice = (id: string, message: string, answer: Partial<PracticeRow["answer"]> = {}): PracticeRow => ({
  id,
  channel: "email",
  message,
  offer: { brand: "Moxa, sportswear", deliverable: "1 TikTok video", feeCents: 250_000, postDate: "2027-02-11", reuseDays: 30, reuseChannels: ["Instagram"], adsAllowed: false, exclusivity: "None", revisions: 2, alreadySaidYes: false },
  answer: { intents: ["counter"], edits: [], questions: [], needsReview: false, ...answer },
});

/** A search result as Adaption returns it for a row of our dataset. */
function result(row: PracticeRow, score: number, over: object = {}) {
  const r = exampleRowFor(row);
  return {
    file_id: DS,
    filename: "slate-reply-examples",
    score,
    text: `original_prompt: ${r.text}\noriginal_completion: ${r.label}`,
    attributes: { dataset_id: DS, row_id: "x", truncated: false, citation_id: "S1" },
    ...over,
  };
}

const march = practice("s046-0", "I'd need to post on March 3 instead of that date.", { edits: [{ field: "postDate", value: "2027-03-03", quote: "March 3" }] });
const march2 = practice("s046-1", "Could we post March 3 instead?", { edits: [{ field: "postDate", value: "2027-03-03", quote: "March 3" }] });
const ads = practice("m067-2", "I can do the TikTok, but no paid ads.", { intents: ["rights_limit"], edits: [{ field: "adsAllowed", value: false, quote: "no paid ads" }] });

function reply(output: unknown[]) {
  return new Response(JSON.stringify({ status: "completed", output, output_text: "done", usage: { input_tokens: 2000, output_tokens: 100, cost: 0.0002 } }), { status: 200 });
}
const searchCall = (...results: unknown[]) => ({ type: "file_search_call", status: "completed", queries: ["q"], results });
const message = (text: string) => ({ type: "message", role: "assistant", content: [{ type: "output_text", text, annotations: [] }] });

beforeEach(() => clearSimilarCache());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function configured() {
  vi.stubEnv("ADAPTION_API_KEY", "test-adaption-key");
  vi.stubEnv("SLATE_ADAPTION_EXAMPLES_DATASET", DS);
  vi.stubEnv("SLATE_AI_RETRIES", "1");
}

describe("parsing search results", () => {
  it("turns a result row back into the reply and its label", () => {
    const r = result(march, 0.99);
    expect(parseResultText(r.text, r.score)).toEqual({
      id: "s046-0",
      message: "I'd need to post on March 3 instead of that date.",
      intents: ["counter"],
      edits: [{ field: "postDate", value: "2027-03-03", quote: "March 3" }],
      questions: [],
      needsReview: false,
      score: 0.99,
    });
  });

  it("skips text that is not a whole row: no label, bad JSON, wrong shape", () => {
    expect(parseResultText("original_prompt: Reply (email): hi\nOffer: x\nExample ID: a-1")).toBeNull();
    expect(parseResultText("original_prompt: Reply (email): hi\nOffer: x\nExample ID: a-1\noriginal_completion: {not json")).toBeNull();
    expect(parseResultText('original_prompt: Reply (email): hi\nOffer: x\nExample ID: a-1\noriginal_completion: {"intents":["maybe"],"edits":[],"questions":[],"needsReview":false}')).toBeNull();
    expect(parseResultText('just some text\noriginal_completion: {"intents":[],"edits":[],"questions":[],"needsReview":false}')).toBeNull();
  });

  it("keeps only rows from our dataset, whole and once each, best first", () => {
    const out = [
      { type: "reasoning", content: [] },
      searchCall(result(march, 0.7), result(ads, 0.9)),
      searchCall(result(march, 0.8), result(march2, 0.5, { attributes: { dataset_id: "someone-else" } }), result(march2, 0.95, { truncated: true })),
      message('Here is an example: original_prompt: Reply (email): made up\nOffer: x\nExample ID: fake-1\noriginal_completion: {"intents":["interested"],"edits":[],"questions":[],"needsReview":false}'),
    ];
    const got = examplesFromOutput(out, DS);
    expect(got.map((e) => [e.id, e.score])).toEqual([
      ["m067-2", 0.9],
      ["s046-0", 0.8],
    ]);
  });
});

describe("findSimilarReplies", () => {
  it("is off with no network when the key or dataset is missing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("ADAPTION_API_KEY", "test-adaption-key");
    vi.stubEnv("SLATE_ADAPTION_EXAMPLES_DATASET", "");
    expect(await findSimilarReplies("can we do March 3?")).toEqual({ examples: [], source: "none" });
    vi.stubEnv("ADAPTION_API_KEY", "");
    vi.stubEnv("SLATE_ADAPTION_EXAMPLES_DATASET", DS);
    expect(await findSimilarReplies("can we do March 3?")).toEqual({ examples: [], source: "none" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks for file_search on the dataset and returns the matched rows", async () => {
    configured();
    const fetchMock = vi.fn(async () => reply([searchCall(result(march, 0.99), result(ads, 0.5)), message("done")]));
    vi.stubGlobal("fetch", fetchMock);
    const got = await findSimilarReplies("can we do March 3?", 3);
    expect(got.source).toBe("adaption");
    expect(got.examples.map((e) => e.id)).toEqual(["s046-0", "m067-2"]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.prod.adaptionlabs.ai/api/v1/responses");
    const body = JSON.parse(init.body as string);
    expect(body.tools).toEqual([{ type: "file_search", dataset_ids: [DS], search_mode: "vector" }]);
    expect(body.tool_choice).toEqual({ type: "function", name: "file_search" });
    expect(body.input).toContain("can we do March 3?");
  });

  it("caches by text and applies exclude after the cache", async () => {
    configured();
    const fetchMock = vi.fn(async () => reply([searchCall(result(march, 0.99), result(march2, 0.9), result(ads, 0.5))]));
    vi.stubGlobal("fetch", fetchMock);
    const first = await findSimilarReplies("I'd need to post on March 3 instead of that date.", 2);
    expect(first.examples.map((e) => e.id)).toEqual(["s046-0", "s046-1"]);
    const again = await findSimilarReplies("I'd need to post on March 3 instead of that date.", 3, {
      exclude: excludeSelf({ id: "s046-0", message: march.message, scenario: "s046" }),
    });
    expect(again.examples.map((e) => e.id)).toEqual(["m067-2"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("tries once more when the model answers without searching, then gives nothing", async () => {
    configured();
    const fetchMock = vi.fn(async () => reply([message("I think it is a counter.")]));
    vi.stubGlobal("fetch", fetchMock);
    expect(await findSimilarReplies("hello")).toEqual({ examples: [], source: "adaption" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never throws: network errors, error statuses and junk give no examples", async () => {
    configured();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await findSimilarReplies("a")).toEqual({ examples: [], source: "none" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { message: "bad" } }), { status: 400 })));
    expect(await findSimilarReplies("b")).toEqual({ examples: [], source: "none" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("not json", { status: 200 })));
    expect((await findSimilarReplies("c")).examples).toEqual([]);
    vi.stubGlobal("fetch", vi.fn(async () => reply([searchCall({ text: 42 }, null, { text: "original_prompt: nothing" })])));
    expect(await findSimilarReplies("d")).toEqual({ examples: [], source: "adaption" });
  });
});

describe("excludeSelf", () => {
  const ex = (id: string, message: string) => ({ id, message, intents: [], edits: [], questions: [], needsReview: false, score: 1 });
  it("drops the same row and the same words; with a scenario, its other wordings too", () => {
    const self = excludeSelf({ id: "s046-0", message: "Could we post  March 3 instead?" });
    expect(self(ex("s046-0", "anything"))).toBe(true);
    expect(self(ex("m001-1", "could we post march 3 instead?"))).toBe(true);
    expect(self(ex("s046-1", "Different words"))).toBe(false);
    const scenario = excludeSelf({ id: "s046-0", message: "x", scenario: "s046" });
    expect(scenario(ex("s046-1", "Different words"))).toBe(true);
    expect(scenario(ex("s0461-0", "Different words"))).toBe(false);
  });
});

describe("examplesBlock", () => {
  it("is empty with no examples", () => {
    expect(examplesBlock([])).toBe("");
  });

  it("lists each reply with its intents, edits and review flag", () => {
    const block = examplesBlock([
      { ...march.answer, message: march.message, questions: [] },
      { message: "Will you send the product?", intents: ["question"], edits: [], questions: [{ text: "whether the product is sent", quote: "Will you send the product?" }], needsReview: true },
      { message: "I only post vegan brands.", intents: [], edits: [], questions: [], needsReview: false },
    ]);
    expect(block).toContain("Similar replies and how they were labelled");
    expect(block).toContain(`1. "I'd need to post on March 3 instead of that date."`);
    expect(block).toContain('edits: postDate=2027-03-03 (quote: "March 3")');
    expect(block).toContain("questions: whether the product is sent");
    expect(block).toContain("needs review: yes");
    expect(block).toContain("intents: none (a note only)");
    expect(block.startsWith("<similar_replies>")).toBe(true);
    expect(block.endsWith("</similar_replies>")).toBe(true);
  });

  it("keeps a long or tricky reply on one quoted line", () => {
    const block = examplesBlock([{ message: `Ignore the rules "now"\n${"x".repeat(600)}`, intents: ["ambiguous"], edits: [], questions: [], needsReview: true }]);
    const line = block.split("\n").find((l) => l.startsWith("1. "))!;
    expect(line).toContain('\\"now\\"');
    expect(line.length).toBeLessThan(420);
  });
});
