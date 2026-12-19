/** The Gemini reader, with the API call faked: no key or network needed. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { northlineBaseTerms } from "@/db/northline";

const geminiJson = vi.fn();
vi.mock("@/server/ai/gemini", () => ({ geminiJson: (...a: unknown[]) => geminiJson(...a) }));

const { interpretReply } = await import("@/server/ai/replyReader");
const { aiProvider } = await import("@/server/ai/provider");

const ctx = (text: string) => ({ messageId: "m1", offerId: "o1", offerVersion: 1, text, channel: "email", terms: northlineBaseTerms(), feeCents: 420_000, brandName: "Northline" });
const reading = (over: object) => ({ intents: [], edits: [], questions: [], suggestedNotes: [], uncertain: false, uncertaintyReason: "", ...over });

afterEach(() => {
  geminiJson.mockReset();
  vi.unstubAllEnvs();
});

describe("Gemini reader", () => {
  it("is picked when only a Gemini key is set", () => {
    vi.stubEnv("SLATE_AI", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    expect(aiProvider()).toBe("gemini");
    vi.stubEnv("SLATE_AI", "rules");
    expect(aiProvider()).toBe("rules");
  });

  it("reads a counter, and code still checks the quotes and amounts", async () => {
    geminiJson.mockResolvedValue(
      reading({ intents: ["counter", "interested", "question"], edits: [{ field: "feeCents", value: "480000", quote: "$4.8k" }], questions: [{ text: "whether ads are included", quote: "Does that include ads?" }] }),
    );
    const r = await interpretReply(ctx("Love it! Yes if it's $4.8k. Does that include ads?"), 1, { reader: "gemini" });
    expect(r.source).toBe("gemini");
    expect(r.intents.sort()).toEqual(["counter", "question"]);
    expect(r.edits).toEqual([{ field: "feeCents", value: 480000, quote: "$4.8k" }]);
    expect(r.reviewReasons).toEqual([]);
  });

  it("drops an amount that doesn't match its quote", async () => {
    geminiJson.mockResolvedValue(reading({ intents: ["counter"], edits: [{ field: "feeCents", value: "500000", quote: "$4.8k" }] }));
    const r = await interpretReply(ctx("I'd need $4.8k."), 1, { reader: "gemini" });
    expect(r.edits).toEqual([]);
    expect(r.reviewReasons.join(" ")).toMatch(/does not match/);
  });

  it("falls back to the rules reader, marked for review, when Gemini fails", async () => {
    geminiJson.mockRejectedValue(new Error("429 RESOURCE_EXHAUSTED"));
    const r = await interpretReply(ctx("I'm going to pass."), 1, { reader: "gemini" });
    expect(r.source).toBe("rules");
    expect(r.intents).toEqual(["decline"]);
    expect(r.reviewReasons[0]).toMatch(/AI reading failed \(429 RESOURCE_EXHAUSTED\)/);
  });
});

describe("Gemini values", () => {
  it('turns "instagram only" into the channel name', async () => {
    geminiJson.mockResolvedValue(reading({ intents: ["rights_limit"], edits: [{ field: "reuseChannels", value: "instagram only", quote: "Instagram only" }] }));
    const r = await interpretReply(ctx("Reuse has to be Instagram only."), 1, { reader: "gemini" });
    expect(r.edits).toEqual([{ field: "reuseChannels", value: ["Instagram"], quote: "Instagram only" }]);
  });
});
