/**
 * The SDK (against a stand-in fetch), API keys and processReply (on a real
 * Postgres). The example in sdk/example.ts runs against the live app.
 */
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import { offer as offerTable, session as sessionTable } from "@/db/schema";
import { getCampaign } from "@/server/campaigns";
import { approveOffer, createOffer, processReply } from "@/server/offers/ledger";
import { createApiKey, sessionForApiKey } from "@/server/apiKeys";
import { ApiFailure } from "@/server/errors";
import { Slate, SlateError } from "../sdk/slate";

const SESSION = "00000000-0000-4000-8000-0000000000a1";
let n = 0;
const ek = () => `sdk-test-${Date.now()}-${n++}`;

afterAll(async () => {
  await getDb().delete(sessionTable).where(eq(sessionTable.id, SESSION));
  await closeDb();
});

/** Records each request and answers with the given status and body. */
function fakeFetch(status = 200, body: unknown = { ok: true }) {
  const calls: Array<{ url: string; method: string; headers: Record<string, string>; body: unknown }> = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, method: init.method!, headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(init.body as string) : undefined });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe("SDK client", () => {
  it("is a thin wrapper: one route per method, with the key as a bearer token", async () => {
    const f = fakeFetch();
    const slate = new Slate({ apiKey: "slk_test", baseUrl: "http://slate.test/", fetch: f.impl });
    await slate.importCampaign({ crmDealId: "NL-2027-014" });
    await slate.optimize("c1");
    await slate.whatIf("c1", { creatorId: "m", feeCents: 500_000 });
    await slate.saveOptions("c1");
    await slate.status("c1");
    await slate.processReply({ campaignId: "c1", creatorId: "m", text: "Sounds great!" });
    expect(f.calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "POST http://slate.test/api/campaigns/import",
      "POST http://slate.test/api/campaigns/c1/lineup",
      "POST http://slate.test/api/campaigns/c1/what-if",
      "GET http://slate.test/api/campaigns/c1/save-options",
      "GET http://slate.test/api/campaigns/c1",
      "POST http://slate.test/api/replies",
    ]);
    expect(f.calls.every((c) => c.headers.authorization === "Bearer slk_test")).toBe(true);
    expect(f.calls[5].body).toMatchObject({ campaignId: "c1", creatorId: "m", text: "Sounds great!", channel: "email" });
    expect((f.calls[5].body as { eventKey: string }).eventKey).toMatch(/^sdk-/);
  });

  it("turns API errors into SlateError with the shared code and latest state", async () => {
    const f = fakeFetch(409, { error: { code: "stale_version", message: "Offer is at version 2." }, latest: { latestVersion: 2 } });
    const slate = new Slate({ apiKey: "slk_test", fetch: f.impl });
    const err = await slate.approveOffer("o1", { expectedVersion: 1 }).catch((e) => e);
    expect(err).toBeInstanceOf(SlateError);
    expect(err).toMatchObject({ status: 409, code: "stale_version", message: "Offer is at version 2.", latest: { latestVersion: 2 } });
  });

  it("refuses a key that is not a Slate key", () => {
    expect(() => new Slate({ apiKey: "sk-something-else" })).toThrow(/slk_/);
  });
});

describe("API keys and processReply", () => {
  it("a key acts for its own session only; an unknown key acts for none", async () => {
    await resetSession(getDb(), SESSION);
    const { apiKey } = await createApiKey(SESSION);
    expect(apiKey).toMatch(/^slk_/);
    expect(await sessionForApiKey(apiKey)).toBe(SESSION);
    expect(await sessionForApiKey("slk_not-a-real-key")).toBeNull();
  });

  it("reads an emailed reply like any other, and never confirms or books", async () => {
    const campaignId = (await resetSession(getDb(), SESSION)).campaignId!;
    const view = await getCampaign(SESSION, campaignId);
    const maya = view.creators.find((c) => c.name === "Maya")!.id;
    const ari = view.creators.find((c) => c.name === "Ari")!.id;
    const slotId = view.slots[1].id;

    // No offer yet: nothing to attach the reply to
    await expect(processReply(SESSION, { campaignId, creatorId: maya, text: "Sounds great!", channel: "email", eventKey: ek() })).rejects.toMatchObject({ status: 404 });

    const draft = await createOffer(SESSION, { campaignId, creatorId: maya, slotId, kind: "firm" });
    const sent = await approveOffer(SESSION, draft.id, { eventKey: ek(), expectedVersion: 1 });
    const r = await processReply(SESSION, { campaignId, creatorId: maya, text: "Yes if it's $4.8k. Does that include ads?", channel: "email", eventKey: ek() });
    expect(r.offerId).toBe(sent.offer.id);
    expect(r.interpretation.intents).toEqual(expect.arrayContaining(["counter", "question"]));
    expect(r.status).toBe("negotiating");

    const yes = await processReply(SESSION, { campaignId, creatorId: maya, text: "Yes, I confirm. Book me!", channel: "email", eventKey: ek() });
    expect(["interested", "negotiating"]).toContain(yes.status);
    const [row] = await getDb().select().from(offerTable).where(eq(offerTable.id, sent.offer.id));
    expect(row.status).not.toBe("said_yes");
    expect(row.saidYesAt).toBeNull();

    // Another session's key cannot reach this campaign
    await expect(processReply("00000000-0000-4000-8000-0000000000a2", { campaignId, creatorId: ari, text: "Hi", channel: "email", eventKey: ek() })).rejects.toBeInstanceOf(ApiFailure);
  });
});
