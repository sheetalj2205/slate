/** The Adaption reader and the order models are tried in, with the network faked. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { northlineBaseTerms } from "@/db/northline";

const geminiJson = vi.fn();
vi.mock("@/server/ai/gemini", () => ({ geminiJson: (...a: unknown[]) => geminiJson(...a) }));

const { interpretReply } = await import("@/server/ai/replyReader");
const { modelChain } = await import("@/server/ai/provider");

const ctx = (text: string) => ({ messageId: "m1", offerId: "o1", offerVersion: 1, text, channel: "email", terms: northlineBaseTerms(), feeCents: 420_000, brandName: "Northline" });
const reading = (over: object) => ({ intents: [], edits: [], questions: [], suggestedNotes: [], uncertain: false, uncertaintyReason: "", ...over });
const reply = (out: object, status = 200) =>
  new Response(JSON.stringify({ status: "completed", output_text: JSON.stringify(out), usage: { input_tokens: 900, output_tokens: 100, cost: 0.0002 } }), { status });

function keys(k: { claude?: boolean; adaption?: boolean; gemini?: boolean }, pick = "") {
  vi.stubEnv("SLATE_AI", pick);
  vi.stubEnv("ANTHROPIC_API_KEY", k.claude ? "x" : "");
  vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "");
  vi.stubEnv("ADAPTION_API_KEY", k.adaption ? "test-adaption-key" : "");
  vi.stubEnv("GEMINI_API_KEY", k.gemini ? "x" : "");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  geminiJson.mockReset();
});

describe("which models are tried", () => {
  it("uses each model with a key: Claude, then Adaption, then Gemini", () => {
    keys({ adaption: true, gemini: true });
    expect(modelChain()).toEqual(["adaption", "gemini"]);
    keys({ claude: true, adaption: true, gemini: true });
    expect(modelChain()).toEqual(["claude", "adaption", "gemini"]);
    keys({ adaption: true, gemini: true }, "gemini");
    expect(modelChain()).toEqual(["gemini", "adaption"]);
    keys({ adaption: true, gemini: true }, "rules");
    expect(modelChain()).toEqual([]);
  });
});

describe("Adaption reader", () => {
  it("asks for strict JSON with the key, and code checks the answer", async () => {
    keys({ adaption: true });
    const fetchMock = vi.fn(async () =>
      reply(reading({ intents: ["counter", "question"], edits: [{ field: "feeCents", value: "480000", quote: "$4.8k" }], questions: [{ text: "whether ads are included", quote: "Does that include ads?" }] })),
    );
    vi.stubGlobal("fetch", fetchMock);
    const r = await interpretReply(ctx("Yes if it's $4.8k. Does that include ads?"), 1);
    expect(r.source).toBe("adaption");
    expect(r.intents.sort()).toEqual(["counter", "question"]);
    expect(r.edits).toEqual([{ field: "feeCents", value: 480000, quote: "$4.8k" }]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.prod.adaptionlabs.ai/api/v1/responses");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-adaption-key");
    const body = JSON.parse(init.body as string);
    expect(body.text.format).toMatchObject({ type: "json_schema", strict: true });
    expect(body.text.format.schema.$schema).toBeUndefined();
  });

  it("hands over to Gemini when Adaption fails", async () => {
    keys({ adaption: true, gemini: true });
    vi.stubEnv("SLATE_AI_RETRIES", "1");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    geminiJson.mockResolvedValue(reading({ intents: ["decline"] }));
    const r = await interpretReply(ctx("I'm going to pass."), 1);
    expect(r.source).toBe("gemini");
    expect(r.intents).toEqual(["decline"]);
  });

  it("uses the rules reader, marked for review, when every model fails", async () => {
    keys({ adaption: true, gemini: true });
    vi.stubEnv("SLATE_AI_RETRIES", "1");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    geminiJson.mockRejectedValue(new Error("429 RESOURCE_EXHAUSTED"));
    const r = await interpretReply(ctx("I'm going to pass."), 1);
    expect(r.source).toBe("rules");
    expect(r.reviewReasons[0]).toMatch(/AI reading failed \(Adaption returned 503; 429 RESOURCE_EXHAUSTED\)/);
  });
});
