/**
 * Creator memory: saved notes reach the reply reader, are never suggested
 * again, and flag replies that go against them. Pure checks need no database;
 * the last block uses the test Postgres (DATABASE_URL from .env.test).
 * No model is called: tests run with SLATE_AI=rules and no keys.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { RawReading } from "@/server/ai/replyRules";
import type { ReplyContext } from "@/server/ai/replyReader";
import { SYSTEM, userPrompt, verifyReading } from "@/server/ai/replyReader";
import { dropKnownNotes, memoryConflicts, memoryFor } from "@/server/creatorMemory";
import { northlineBaseTerms } from "@/db/northline";
import { closeDb, getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import * as schema from "@/db/schema";
import { getCampaign } from "@/server/campaigns";
import { approveOffer, createOffer, creatorReply } from "@/server/offers/ledger";

// Watch what the ledger passes to the reader, without changing what it does.
const seen = vi.hoisted(() => ({ contexts: [] as ReplyContext[] }));
vi.mock("@/server/ai/replyReader", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/server/ai/replyReader")>();
  return {
    ...real,
    interpretReply: (ctx: ReplyContext, ...rest: unknown[]) => {
      seen.contexts.push(ctx);
      return (real.interpretReply as (...a: unknown[]) => unknown)(ctx, ...rest);
    },
  };
});

const ctx = (text: string, extra: Partial<ReplyContext> = {}): ReplyContext => ({
  messageId: "m1",
  offerId: "o1",
  offerVersion: 2,
  text,
  channel: "email",
  terms: northlineBaseTerms(),
  feeCents: 420_000,
  brandName: "Northline",
  alreadySaidYes: true,
  ...extra,
});

const reading = (r: Partial<RawReading>): RawReading => ({ intents: [], edits: [], questions: [], suggestedNotes: [], reviewReasons: [], ...r });

describe("reader prompt", () => {
  // Captured from the reader before creator memory existed. Training data and
  // evals are built from this prompt, so it must not change without notes.
  const BEFORE =
    '<offer>\nBrand: Northline\nCreator already said yes to this offer: yes\nCurrent offer version: 2\nCreator fee: $4,200 ()\nDeliverable: unknown; post date: 2027-02-12; revisions: 1\nReuse: organic social, US, 30 days\nPaid ads: excluded; exclusivity: None\n</offer>\n<reply channel="email">\nOnly 30 days, no ads.\nThanks!\n</reply>';

  it("is byte-for-byte unchanged when the creator has no notes", () => {
    const text = "Only 30 days, no ads.\nThanks!";
    expect(userPrompt(ctx(text))).toBe(BEFORE);
    expect(userPrompt(ctx(text, { creatorNotes: [] }))).toBe(BEFORE);
    expect(userPrompt(ctx(text, { creatorNotes: undefined }))).toBe(BEFORE);
  });

  it("adds the memory block between the offer and the reply when notes exist", () => {
    const p = userPrompt(ctx("Sure, what dates?", { creatorNotes: [{ text: "Never does paid ads", quote: "I never do paid ads" }, { text: "Instagram only", quote: null }] }));
    expect(p).toContain(
      '</offer>\n<creator_memory>\nWhat we already know about this creator (confirmed by the manager):\n- Never does paid ads (they said: "I never do paid ads")\n- Instagram only\n</creator_memory>\n<reply channel="email">',
    );
    expect(p.endsWith('<reply channel="email">\nSure, what dates?\n</reply>')).toBe(true);
  });

  it("tells the model the reply's own words decide, in one appended system line", () => {
    const last = SYSTEM.split("\n").at(-1)!;
    expect(last).toMatch(/^Known facts about the creator.*the reply's own words decide/);
    expect(SYSTEM.split("\n").at(-2)).toMatch(/^Set uncertain to true when/);
  });
});

describe("dedupe against memory", () => {
  const memory = [{ text: "Never does paid ads." }];

  it("drops a suggested note the memory has, ignoring case, spacing and punctuation", () => {
    const out = dropKnownNotes(
      [
        { text: "never  does PAID ads", quote: "I never do paid ads" },
        { text: "Prefers email over DMs", quote: "email me" },
      ],
      memory,
    );
    expect(out).toEqual([{ text: "Prefers email over DMs", quote: "email me" }]);
  });

  it("keeps everything when memory is empty", () => {
    const notes = [{ text: "Never does paid ads", quote: "x" }];
    expect(dropKnownNotes(notes, [])).toBe(notes);
    expect(dropKnownNotes(notes, undefined)).toBe(notes);
  });

  it("a reply that only repeats a known fact suggests nothing and is not ambiguous", () => {
    const text = "Reminder: I never do paid ads.";
    const r = verifyReading(reading({ suggestedNotes: [{ text: "Never does paid ads", quote: "I never do paid ads" }] }), ctx(text, { offerVersion: 1, creatorNotes: memory }), 1);
    expect(r.suggestedNotes).toEqual([]);
    expect(r.intents).toEqual([]);
    expect(r.reviewReasons).toEqual([]);
  });
});

describe("contradictions with memory", () => {
  const ads = { field: "adsAllowed" as const, value: true, quote: "paid ads are fine" };
  const channels = (v: string[]) => ({ field: "reuseChannels" as const, value: v, quote: "Instagram and TikTok" });

  it("flags a reply that allows ads when memory says no paid ads", () => {
    for (const text of ["Never does paid ads", "No paid ads", "Doesn't do ads", "Won’t allow paid ads", "does not run ads"]) {
      expect(memoryConflicts([ads], [{ text }])).toEqual([`This reply conflicts with what we know about the creator: "${text}"`]);
    }
  });

  it("does not flag ads when the memory does not rule them out, or the edit turns ads off", () => {
    expect(memoryConflicts([ads], [{ text: "Doesn't mind paid ads" }])).toEqual([]);
    expect(memoryConflicts([ads], [{ text: "Happy to run ads" }])).toEqual([]);
    expect(memoryConflicts([{ ...ads, value: false }], [{ text: "Never does paid ads" }])).toEqual([]);
  });

  it("flags reuse channels outside an 'only' note", () => {
    expect(memoryConflicts([channels(["Instagram", "TikTok"])], [{ text: "Instagram only" }])).toEqual([`This reply conflicts with what we know about the creator: "Instagram only"`]);
    expect(memoryConflicts([channels(["YouTube"])], [{ text: "Only posts on Instagram and TikTok" }])).toHaveLength(1);
  });

  it("does not flag channels inside the note, or a note that is not a limit", () => {
    expect(memoryConflicts([channels(["Instagram"])], [{ text: "Instagram only" }])).toEqual([]);
    expect(memoryConflicts([channels(["TikTok"])], [{ text: "Not only Instagram: also does TikTok" }])).toEqual([]);
    expect(memoryConflicts([channels(["TikTok"])], [{ text: "Grew up on Instagram" }])).toEqual([]);
  });

  it("verifyReading adds the review reason and keeps the edit", () => {
    const text = "Paid ads are fine this time.";
    const r = verifyReading(
      reading({ intents: ["rights_limit"], edits: [{ field: "adsAllowed", value: true, quote: "Paid ads are fine" }] }),
      ctx(text, { offerVersion: 1, creatorNotes: [{ text: "Never does paid ads", quote: "I never do paid ads" }] }),
      1,
    );
    expect(r.edits).toHaveLength(1);
    expect(r.reviewReasons).toEqual(['This reply conflicts with what we know about the creator: "Never does paid ads"']);
  });

  it("verifyReading without memory is unchanged", () => {
    const text = "Paid ads are fine this time.";
    const r = verifyReading(reading({ intents: ["rights_limit"], edits: [{ field: "adsAllowed", value: true, quote: "Paid ads are fine" }] }), ctx(text, { offerVersion: 1 }), 1);
    expect(r.reviewReasons).toEqual([]);
  });
});

describe("memoryFor (database)", () => {
  const SESSION = "00000000-0000-4000-8000-0000000000c7";

  afterAll(async () => {
    await getDb().delete(schema.session).where(eq(schema.session.id, SESSION));
    await closeDb();
  });

  it("returns only saved notes, most recently saved first, capped, and the ledger passes them to the reader", async () => {
    const db = getDb();
    const campaignId = (await resetSession(db, SESSION)).campaignId!;
    const view = await getCampaign(SESSION, campaignId);
    const [maya, ari] = ["Maya", "Ari"].map((n) => view.creators.find((c) => c.name === n)!);
    const at = (m: number) => new Date(Date.UTC(2026, 0, 1, 0, m));
    await db.insert(schema.note).values([
      { creatorId: maya.id, campaignId, text: "Instagram only", quote: "Instagram only", status: "saved", decidedAt: at(1) },
      { creatorId: maya.id, campaignId, text: "Never does paid ads", quote: "I never do paid ads", status: "saved", decidedAt: at(5) },
      { creatorId: maya.id, campaignId, text: "Suggested, not saved", status: "suggested" },
      { creatorId: maya.id, campaignId, text: "Dismissed", status: "dismissed", decidedAt: at(9) },
      { creatorId: ari.id, campaignId, text: "Another creator's note", status: "saved", decidedAt: at(7) },
    ]);

    const memory = await memoryFor(db, maya.id);
    expect(memory.map((m) => m.text)).toEqual(["Never does paid ads", "Instagram only"]);
    expect(memory[0]).toMatchObject({ quote: "I never do paid ads", savedAt: at(5).toISOString() });
    expect(await memoryFor(db, maya.id, 1)).toHaveLength(1);

    // A reply on Maya's offer reads with her memory.
    const slotId = view.slots.find((s) => s.platform === "instagram")!.id;
    const draft = await createOffer(SESSION, { campaignId, creatorId: maya.id, slotId, kind: "firm" });
    const sent = await approveOffer(SESSION, draft.id, { eventKey: `cm-${Date.now()}`, expectedVersion: 1 });
    seen.contexts.length = 0;
    await creatorReply(sent.link.split("/o/")[1], { text: "Sounds great!", channel: "text", eventKey: `cm-reply-${Date.now()}` });
    expect(seen.contexts).toHaveLength(1);
    expect(seen.contexts[0].creatorNotes?.map((n) => n.text)).toEqual(["Never does paid ads", "Instagram only"]);
  });
});
