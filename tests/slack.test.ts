/** Slack alerts for the manager, with the network faked. One test runs the real reply flow on the test database. */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import type { Interpretation } from "@/contracts";
import { composeReplyAlert, notifyReply, readingLine, settleSlackAlerts, type ReplyAlert } from "@/server/notify/slack";

const reading = (over: Partial<Interpretation> = {}): ReplyAlert["reading"] => ({ intents: [], edits: [], questions: [], reviewReasons: [], ...over });
const alert = (over: Partial<ReplyAlert> = {}): ReplyAlert => ({
  campaign: { id: "camp-1", name: "Northline Spring Run" },
  creator: { name: "Maya", handle: "@maya.miles" },
  feeCents: 420_000,
  reading: reading(),
  status: "sent",
  needsReview: false,
  text: "Sounds good",
  ...over,
});
const counter = alert({
  reading: reading({
    intents: ["counter", "question"],
    edits: [{ field: "feeCents", value: 480_000, quote: "$4.8k" }],
    questions: [{ text: "Does that include ads?", quote: "Does that include ads?" }],
    reviewReasons: [],
  }),
  status: "negotiating",
  needsReview: true,
  text: "Yes if it's $4.8k. Does that include ads?",
});

const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const adaptionPosted = () =>
  json({
    status: "completed",
    output_text: "posted",
    usage: { cost: 0.003 },
    output: [
      { type: "mcp_list_tools", server_label: "slack", tools: [], error: null },
      { type: "mcp_call", server_label: "slack", name: "slack_post_message", arguments: "{}", output: '{"ok":true}', error: null, status: "completed" },
    ],
  });

function env(e: { channel?: string; webhook?: string; adaption?: boolean }) {
  vi.stubEnv("SLATE_SLACK_CHANNEL", e.channel ?? "");
  vi.stubEnv("SLACK_WEBHOOK_URL", e.webhook ?? "");
  vi.stubEnv("ADAPTION_API_KEY", e.adaption ? "test-adaption-key" : "");
  vi.stubEnv("SLATE_APP_URL", "https://slate.test");
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  env({});
  fetchMock = vi.fn(async () => {
    throw new Error("unexpected network call");
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the message", () => {
  it("counter: new fee next to the old one, the question, the quote, review and link", () => {
    expect(readingLine(counter)).toBe('Counter: $4,800 (was $4,200), asks "Does that include ads?"');
    vi.stubEnv("SLATE_APP_URL", "https://slate.test/");
    const text = composeReplyAlert(counter);
    expect(text).toBe(
      [
        "*Maya* (@maya.miles) replied on *Northline Spring Run*",
        'Counter: $4,800 (was $4,200), asks "Does that include ads?"',
        "> Yes if it's $4.8k. Does that include ads?",
        "Needs your review. Status: Terms pending.",
        "Open in Slate: https://slate.test/campaigns/camp-1",
      ].join("\n"),
    );
  });

  it("yes, decline, withdrawal and opt-out each get their own line", () => {
    expect(readingLine(alert({ reading: reading({ intents: ["interested"] }), status: "interested" }))).toBe("Yes: interested at $4,200");
    expect(readingLine(alert({ reading: reading({ intents: ["decline"] }) }))).toBe("Declined: passed on the offer");
    expect(readingLine(alert({ reading: reading({ intents: ["withdrawal"] }) }))).toBe("Withdrew: pulled out of the deal");
    expect(readingLine(alert({ reading: reading({ intents: ["decline", "opt_out"] }) }))).toBe("Opted out: asked not to be contacted again");
    const no = composeReplyAlert(alert({ reading: reading({ intents: ["decline"] }), status: "declined", text: "I'm going to pass." }));
    expect(no).toContain("No review needed. Status: Declined.");
    expect(no).toContain("> I'm going to pass.");
  });

  it("review: names the first reason and counts the rest", () => {
    const a = alert({
      reading: reading({ intents: ["ambiguous"], reviewReasons: ["The reply could mean yes or no.", "An amount could not be read."] }),
      needsReview: true,
      text: "maybe?\nnot sure",
    });
    const text = composeReplyAlert(a);
    expect(text).toContain("Unclear: Slate could not tell what the creator means");
    expect(text).toContain("Needs your review: The reply could mean yes or no. (+1 more)");
    expect(text).toContain("> maybe?\n> not sure");
  });
});

describe("sending", () => {
  it("does nothing when Slack is not configured", async () => {
    const r = await notifyReply(counter);
    expect(r).toMatchObject({ sent: false, via: "none", skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does nothing for a reply that does not matter (only a note)", async () => {
    env({ webhook: "https://hooks.slack.test/x" });
    const r = await notifyReply(alert());
    expect(r).toMatchObject({ sent: false, via: "none", skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts through Adaption's Slack connector and checks the mcp_call", async () => {
    env({ channel: "#deals", adaption: true });
    fetchMock.mockResolvedValueOnce(adaptionPosted());
    const r = await notifyReply(counter);
    expect(r).toMatchObject({ sent: true, via: "adaption", costUsd: 0.003 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.prod.adaptionlabs.ai/api/v1/responses");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-adaption-key");
    const body = JSON.parse(String(init.body));
    expect(body.tools).toEqual([{ type: "mcp", server_label: "slack", require_approval: "never" }]);
    expect(body.instructions).toContain("#deals");
    expect(body.input).toContain(composeReplyAlert(counter));
    expect(body.reasoning).toEqual({ effort: "low" });
  });

  it("says clearly when Slack is not connected in Adaption", async () => {
    env({ channel: "#deals", adaption: true });
    fetchMock.mockResolvedValueOnce(json({ error: { message: "Requested tools are not available: slack (not_connected)", type: "invalid_request_error" } }, 400));
    const r = await notifyReply(counter);
    expect(r.sent).toBe(false);
    expect(r).toMatchObject({ via: "adaption" });
    if (!r.sent) expect(r.error).toMatch(/Slack is not connected in Adaption.*Settings, Connectors, Slack.*not_connected/);
  });

  it("falls back to the webhook when Adaption does not post", async () => {
    env({ channel: "#deals", adaption: true, webhook: "https://hooks.slack.test/x" });
    fetchMock
      .mockResolvedValueOnce(json({ status: "completed", output_text: "I could not find that channel.", output: [{ type: "mcp_call", server_label: "slack", name: "slack_post_message", output: '{"ok":false,"error":"channel_not_found"}', error: null, status: "completed" }] }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    const r = await notifyReply(counter);
    expect(r).toMatchObject({ sent: true, via: "webhook" });
    if (r.sent) expect(r.adaptionError).toContain("channel_not_found");
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("https://hooks.slack.test/x");
    expect(JSON.parse(String(init.body))).toEqual({ text: composeReplyAlert(counter) });
  });

  it("uses only the webhook when no channel is set", async () => {
    env({ webhook: "https://hooks.slack.test/x" });
    fetchMock.mockResolvedValueOnce(new Response("ok", { status: 200 }));
    expect(await notifyReply(counter)).toMatchObject({ sent: true, via: "webhook" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("never throws: network errors and bad answers come back as sent: false", async () => {
    env({ channel: "#deals", adaption: true, webhook: "https://hooks.slack.test/x" });
    fetchMock.mockRejectedValueOnce(new Error("socket hang up")).mockResolvedValueOnce(new Response("no_service", { status: 404 }));
    const r = await notifyReply(counter);
    expect(r).toMatchObject({ sent: false, via: "webhook" });
    if (!r.sent) expect(r.error).toMatch(/socket hang up.*Then: Slack webhook returned 404: no_service/);

    env({ channel: "#deals", adaption: true });
    fetchMock.mockResolvedValueOnce(new Response("not json", { status: 200 }));
    const r2 = await notifyReply(counter);
    expect(r2).toMatchObject({ sent: false, via: "adaption" });
    if (!r2.sent) expect(r2.error).toContain("did not call the Slack tool");

    env({ channel: "#deals" });
    const r3 = await notifyReply(counter);
    expect(r3).toMatchObject({ sent: false, via: "adaption" });
    if (!r3.sent) expect(r3.error).toContain("ADAPTION_API_KEY is not set");
  });
});

describe("after a reply is saved", () => {
  const SESSION = "00000000-0000-4000-8000-0000000051ac";
  afterAll(async () => {
    const { getDb, closeDb } = await import("@/db/client");
    const { session } = await import("@/db/schema");
    await getDb().delete(session).where(eq(session.id, SESSION));
    await closeDb();
  });

  it("the reply saves, then the alert goes out and is recorded as an event", async () => {
    const { getDb } = await import("@/db/client");
    const { resetSession } = await import("@/db/seed");
    const { event } = await import("@/db/schema");
    const { getCampaign } = await import("@/server/campaigns");
    const { approveOffer, createOffer, creatorReply } = await import("@/server/offers/ledger");
    vi.stubEnv("SLATE_AI", "rules");
    const campaignId = (await resetSession(getDb(), SESSION)).campaignId!;
    const view = await getCampaign(SESSION, campaignId);
    const maya = view.creators.find((c) => c.name === "Maya")!;
    const slotId = view.slots.find((s) => s.platform === "instagram")!.id;
    const draft = await createOffer(SESSION, { campaignId, creatorId: maya.id, slotId, kind: "firm" });
    const sent = await approveOffer(SESSION, draft.id, { eventKey: `slack-test-${Date.now()}`, expectedVersion: 1 });
    const token = sent.link.split("/o/")[1];

    env({ webhook: "https://hooks.slack.test/x" });
    fetchMock.mockResolvedValueOnce(new Response("ok", { status: 200 }));
    const r = await creatorReply(token, { text: "Yes if it's $4.8k. Does that include ads?", channel: "text", eventKey: `slack-test-${Date.now()}` });
    expect(r.status).toBe("negotiating");
    await settleSlackAlerts();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const posted = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body)).text as string;
    expect(posted).toContain("*Maya* (@maya.miles) replied on");
    expect(posted).toContain("Counter: $4,800 (was $4,200)");
    expect(posted).toContain(`https://slate.test/campaigns/${campaignId}`);
    const [ev] = await getDb().select().from(event).where(and(eq(event.offerId, draft.id), eq(event.type, "slack.sent")));
    expect(ev).toMatchObject({ uniqueKey: `slack.sent:${r.interpretationId}`, actor: "system", reason: "via webhook" });
  });
});
