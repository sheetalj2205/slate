/** The creator background check, with the network faked. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkCreator, resetCreatorCheckCache } from "@/server/ai/creatorCheck";

const input = { name: "Maya Chen", handle: "@mayamakes", platform: "YouTube", brand: "Northline", category: "outdoor jackets" };

const search = (results: { title: string; url: string }[]) => ({
  type: "web_search_call",
  status: "completed",
  action: { type: "search", query: "q", sources: results.map((r) => ({ type: "url", url: r.url })) },
  results: results.map((r, i) => ({ citation_id: `S${i + 1}`, title: r.title, url: r.url, summary: "a summary" })),
});

const reply = (output: unknown[], outputText: string, status = 200) =>
  new Response(JSON.stringify({ status: "completed", output, output_text: outputText, usage: { input_tokens: 7000, output_tokens: 200, cost: 0.0013 } }), { status });

const findings = (over: object = {}) => ({ summary: "Maya worked with Ridgeway and Peakwear this year.", recentBrands: [], competitorConflicts: [], risks: [], ...over });

beforeEach(() => {
  resetCreatorCheckCache();
  vi.stubEnv("ADAPTION_API_KEY", "test-adaption-key");
  vi.stubEnv("SLATE_AI_RETRIES", "1");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("creator check", () => {
  it("searches with the web tool and keeps findings whose links came back from the search", async () => {
    const results = [
      { title: "Maya x Ridgeway backpack", url: "https://www.example.com/ridgeway-collab/" },
      { title: "Peakwear spring campaign", url: "https://news.example.org/peakwear" },
    ];
    const answer = findings({
      recentBrands: [
        { name: "Ridgeway", when: "March 2026", sourceUrl: "https://example.com/ridgeway-collab" },
        { name: "Made Up Co", when: null, sourceUrl: "https://invented.example.net/fake" },
      ],
      competitorConflicts: [{ brand: "Peakwear", reason: "Sells outdoor jackets; sponsored video in April.", sourceUrl: "https://news.example.org/peakwear" }],
      risks: [{ text: "An invented scandal", sourceUrl: "https://not-in-results.example.com/x" }],
    });
    const fetchMock = vi.fn(async () => reply([search(results), { type: "message", content: [{ type: "output_text", annotations: [] }] }], JSON.stringify(answer)));
    vi.stubGlobal("fetch", fetchMock);

    const r = await checkCreator(input);
    expect(r.source).toBe("adaption");
    expect(r.foundAnything).toBe(true);
    // The search's own copy of the URL is kept, not the model's.
    expect(r.recentBrands).toEqual([{ name: "Ridgeway", when: "March 2026", sourceUrl: "https://www.example.com/ridgeway-collab/" }]);
    expect(r.competitorConflicts.map((c) => c.brand)).toEqual(["Peakwear"]);
    expect(r.risks).toEqual([]);
    expect(r.sources.map((s) => s.url)).toEqual(results.map((x) => x.url));
    expect(r.sources.some((s) => s.url.includes("invented"))).toBe(false);
    expect(new Date(r.checkedAt).toString()).not.toBe("Invalid Date");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.prod.adaptionlabs.ai/api/v1/responses");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-adaption-key");
    const body = JSON.parse(init.body as string);
    expect(body.tools).toEqual([{ type: "web_search", search_context_size: "medium" }]);
    expect(body.tool_choice).toBe("required");
    expect(body.text.format).toMatchObject({ type: "json_schema", strict: true });
    expect(body.input).toContain("Northline");
    expect(body.input).toContain(`Today is ${new Date().toISOString().slice(0, 10)}`);
  });

  it("accepts links found only in message citations", async () => {
    const message = { type: "message", content: [{ type: "output_text", annotations: [{ type: "url_citation", url: "https://cited.example.com/a", title: "Cited" }] }] };
    vi.stubGlobal("fetch", vi.fn(async () => reply([message], JSON.stringify(findings({ risks: [{ text: "Paused a sponsor after complaints", sourceUrl: "https://cited.example.com/a" }] })))));
    const r = await checkCreator(input);
    expect(r.risks).toHaveLength(1);
    expect(r.sources).toEqual([{ title: "Cited", url: "https://cited.example.com/a" }]);
  });

  it("says plainly when nothing was found, even if the model wrote a summary", async () => {
    const answer = findings({ recentBrands: [{ name: "Ghost Brand", when: null, sourceUrl: "https://made-up.example.com" }] });
    vi.stubGlobal("fetch", vi.fn(async () => reply([search([{ title: "Unrelated", url: "https://example.com/other" }])], JSON.stringify(answer))));
    const r = await checkCreator(input);
    expect(r.source).toBe("adaption");
    expect(r.foundAnything).toBe(false);
    expect(r.recentBrands).toEqual([]);
    expect(r.summary).toMatch(/found no recent brand deals/);
    expect(r.summary).not.toContain("Ridgeway");
  });

  it("summarises the found results in a second call when the first answer is not JSON", async () => {
    const results = [{ title: "Ridgeway collab", url: "https://example.com/ridgeway" }];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply([search(results)], "Here is what I found: Ridgeway."))
      .mockResolvedValueOnce(reply([], JSON.stringify(findings({ recentBrands: [{ name: "Ridgeway", when: null, sourceUrl: "https://example.com/ridgeway" }] }))));
    vi.stubGlobal("fetch", fetchMock);
    const r = await checkCreator(input);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const second = JSON.parse((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body as string);
    expect(second.tools).toBeUndefined();
    expect(second.input).toContain("https://example.com/ridgeway");
    expect(r.recentBrands.map((b) => b.name)).toEqual(["Ridgeway"]);
  });

  it("caches a result for the same creator and brand", async () => {
    const fetchMock = vi.fn(async () => reply([search([{ title: "A", url: "https://example.com/a" }])], JSON.stringify(findings())));
    vi.stubGlobal("fetch", fetchMock);
    const a = await checkCreator(input);
    const b = await checkCreator({ ...input, name: " maya chen " });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(b).toEqual(a);
    await checkCreator({ ...input, brand: "Peakwear" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns an honest could-not-run result when the call fails, and does not cache it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.fn(async () => {
      throw new Error("network down");
    });
    vi.stubGlobal("fetch", fetchMock);
    const r = await checkCreator(input);
    expect(r).toMatchObject({ source: "none", foundAnything: false, recentBrands: [], competitorConflicts: [], risks: [], sources: [] });
    expect(r.summary).toMatch(/could not run/);

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { message: "bad request" } }), { status: 400 })));
    expect((await checkCreator(input)).source).toBe("none");
    warn.mockRestore();
  });

  it("does not call the network without a key", async () => {
    vi.stubEnv("ADAPTION_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const r = await checkCreator(input);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(r.source).toBe("none");
    expect(r.summary).toMatch(/no Adaption API key/);
  });
});
