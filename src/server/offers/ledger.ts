import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { DbOrTx, Tx } from "@/db/client";
import { getDb } from "@/db/client";
import { brandExport, campaign, creator, event, interpretation, message, note, offer, outbox, savePlan, suppression, evidence } from "@/db/schema";
import type { CreatorOfferView, Interpretation, LineItem, OfferStatus, Terms, TermEdit } from "@/contracts";
import { FINAL_CHOICE_NOTICE } from "@/contracts";
import { formatCents } from "@/lib/money";
import { ApiFailure, conflict, invalid, notFound, stale } from "../errors";
import { interpretReply } from "../ai/replyReader";
import { memoryFor } from "../creatorMemory";
import { campaignCreatorKeys, missingTerms, toOfferView, getCampaignRow, TERMINAL, type OfferRow } from "../state";
import { REUSE_FEE_CENTS } from "@/db/northline";
import { alertReplyAfterCommit } from "../notify/slack";

const LINK_HOURS = 72;
const REMINDER_HOURS = 24;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Runs fn once per event key. A repeat returns the first result. */
export async function once<T>(
  tx: Tx,
  key: string,
  meta: { campaignId: string | null; offerId?: string | null; actor: string; type: string; reason?: string },
  fn: () => Promise<T>,
): Promise<T> {
  const uniqueKey = `${meta.type}:${key}`;
  const [prior] = await tx.select().from(event).where(eq(event.uniqueKey, uniqueKey));
  if (prior) return prior.result as T;
  const result = await fn();
  await tx.insert(event).values({
    campaignId: meta.campaignId,
    offerId: meta.offerId ?? null,
    uniqueKey,
    actor: meta.actor,
    type: meta.type,
    reason: meta.reason ?? null,
    result: result as object,
  });
  return result;
}

/** Locks the campaign row so approvals and bookings run one at a time. */
async function lockCampaign(tx: Tx, campaignId: string) {
  const [c] = await tx.select().from(campaign).where(eq(campaign.id, campaignId)).for("update");
  if (!c) throw notFound("Campaign");
  return c;
}

export async function markExportsStale(tx: DbOrTx, campaignId: string) {
  await tx.update(brandExport).set({ stale: true }).where(eq(brandExport.campaignId, campaignId));
}

export function feeLineItems(feeCents: number, terms: Terms): LineItem[] {
  const reuse = terms.reuse && terms.reuse.channels.length && (terms.reuse.days ?? 0) > 0 ? Math.min(REUSE_FEE_CENTS, feeCents) : 0;
  return reuse ? [{ label: "Post", amountCents: feeCents - reuse }, { label: "Reuse", amountCents: reuse }] : [{ label: "Post", amountCents: feeCents }];
}

function applyEdits(terms: Terms, edits: TermEdit[]): Terms {
  const t: Terms = structuredClone(terms);
  for (const e of edits) {
    if (e.field === "postDate") t.postDate = String(e.value);
    if (e.field === "adsAllowed") t.adsAllowed = Boolean(e.value);
    if (e.field === "exclusivity") t.exclusivity = String(e.value);
    if (e.field === "revisions") t.revisions = Number(e.value);
    if (e.field === "deliverable") t.deliverable = String(e.value);
    if (e.field === "reuseDays" && t.reuse) t.reuse = { ...t.reuse, days: Number(e.value) };
    if (e.field === "reuseChannels" && t.reuse) t.reuse = { ...t.reuse, channels: e.value as string[] };
  }
  return t;
}

// ---------- Manager: create and approve ----------

export async function createOffer(
  sessionId: string,
  input: { campaignId: string; creatorId: string; slotId: string; kind: "firm" | "interest_check"; previousOfferId?: string; lineItems?: LineItem[]; termOverrides?: Partial<Terms> },
) {
  const camp0 = await getCampaignRow(getDb(), sessionId, input.campaignId);
  // Lock the campaign so two tabs inviting the same creator at once can't both pass the open-offer check.
  return getDb().transaction(async (db) => {
    const camp = await lockCampaign(db, camp0.id);
    const [cr] = await db.select().from(creator).where(and(eq(creator.id, input.creatorId), eq(creator.sessionId, sessionId)));
    if (!cr) throw notFound("Creator");
    const keys = campaignCreatorKeys(camp);
    if (keys && !keys.includes(cr.key)) throw invalid(`${cr.name} is not on this deal's roster.`);

    let threadId: string = crypto.randomUUID();
    let version = 1;
    let terms: Terms = structuredClone(camp.baseTerms);
    let feeCents = cr.quoteCents ?? 0;
    let slotId = input.slotId;

    if (input.previousOfferId) {
      const [prev] = await db.select().from(offer).where(and(eq(offer.id, input.previousOfferId), eq(offer.campaignId, camp.id)));
      if (!prev) throw notFound("Previous offer");
      const thread = await db.select().from(offer).where(eq(offer.threadId, prev.threadId));
      if (thread.some((v) => v.status === "booked")) throw conflict("conflict", `${cr.name} is already booked. A booked offer can't be replaced.`);
      threadId = prev.threadId;
      const [{ max }] = await db.select({ max: sql<number>`max(${offer.version})` }).from(offer).where(eq(offer.threadId, prev.threadId));
      version = Number(max) + 1;
      terms = structuredClone(prev.terms);
      feeCents = prev.feeCents;
      slotId = prev.slotId;
      // Start from the creator's latest reading: their counter and rights edits.
      const interps = await db.select().from(interpretation).where(eq(interpretation.offerId, prev.id));
      for (const i of interps.filter((x) => !x.resolved)) {
        const fee = i.data.edits.find((e) => e.field === "feeCents");
        if (fee) feeCents = Number(fee.value);
        terms = applyEdits(terms, i.data.edits);
      }
    } else {
      const [existing] = await db
        .select()
        .from(offer)
        .where(and(eq(offer.campaignId, camp.id), eq(offer.creatorId, cr.id), inArray(offer.status, ["draft", "sent", "interested", "negotiating", "said_yes", "booked", "standby"])));
      if (existing) throw conflict("conflict", `${cr.name} already has an open offer. Create a new version instead.`, { offerId: existing.id });
    }

    if (input.termOverrides) terms = { ...terms, ...input.termOverrides };
    terms.deliverable ??= null;
    if (!terms.deliverable) {
      const s = (await db.query.slot.findFirst({ where: (t, { eq: e }) => e(t.id, slotId) }))!;
      if (!s) throw notFound("Slot");
      terms.deliverable = s.deliverable;
    }
    if (input.lineItems?.length) {
      terms.lineItems = input.lineItems;
      feeCents = input.lineItems.reduce((s, l) => s + l.amountCents, 0);
    } else {
      terms.lineItems = feeLineItems(feeCents, terms);
    }
    const [row] = await db
      .insert(offer)
      .values({ campaignId: camp.id, slotId, creatorId: cr.id, threadId, version, kind: input.kind, status: "draft", terms, feeCents })
      .returning();
    return toOfferView(row, cr.name);
  });
}

export async function approveOffer(sessionId: string, offerId: string, input: { eventKey: string; expectedVersion: number; message?: string }) {
  const db = getDb();
  const [o0] = await db.select().from(offer).where(eq(offer.id, offerId));
  if (!o0) throw notFound("Offer");
  await getCampaignRow(db, sessionId, o0.campaignId);

  return db.transaction(async (tx) => {
    await lockCampaign(tx, o0.campaignId);
    return once(tx, input.eventKey, { campaignId: o0.campaignId, offerId, actor: "manager", type: "offer.approve" }, async () => {
      const [o] = await tx.select().from(offer).where(eq(offer.id, offerId));
      const versions = await tx.select().from(offer).where(eq(offer.threadId, o.threadId));
      const latest = Math.max(...versions.map((v) => v.version));
      if (o.version !== input.expectedVersion || o.version !== latest) throw stale(`Offer is at version ${latest}. Reload and review it.`, { latestVersion: latest });
      if (o.status !== "draft") throw conflict("conflict", `Offer is already ${o.status}.`);
      if (versions.some((v) => v.id !== o.id && v.status === "booked")) throw conflict("conflict", "This creator is already booked. A booked offer can't be replaced.");
      const missing = missingTerms(o.terms);
      if (o.kind === "firm" && missing.length) throw invalid(`Fill in these terms before sending: ${missing.join(", ")}.`);
      const [cr] = await tx.select().from(creator).where(eq(creator.id, o.creatorId));
      const supp = await tx.select().from(suppression).where(eq(suppression.creatorId, o.creatorId));
      if (supp.length) throw conflict("conflict", `${cr.name} opted out of contact.`);
      const contracts = await tx.select().from(evidence).where(and(eq(evidence.creatorId, o.creatorId), eq(evidence.kind, "contract")));
      void contracts; // eligibility is rechecked by the lineup; contracts are shown on the card

      // Supersede earlier versions. Their links stop working for confirmation.
      for (const v of versions) {
        if (v.id !== o.id && !TERMINAL.includes(v.status as OfferStatus)) {
          await tx.update(offer).set({ status: "superseded" }).where(eq(offer.id, v.id));
          await tx.update(outbox).set({ status: "cancelled", cancelReason: "Offer replaced by a new version" }).where(and(eq(outbox.offerId, v.id), eq(outbox.status, "queued")));
        }
      }
      await tx.update(interpretation).set({ resolved: true }).where(inArray(interpretation.offerId, versions.map((v) => v.id)));

      const token = randomBytes(24).toString("base64url");
      const now = new Date();
      const expiresAt = new Date(now.getTime() + LINK_HOURS * 3600_000);
      await tx.update(offer).set({ status: "sent", tokenHash: hashToken(token), sentAt: now, expiresAt, needsReview: false }).where(eq(offer.id, o.id));

      const link = `/o/${token}`;
      const intro =
        input.message ??
        (o.kind === "interest_check"
          ? `Hi ${cr.name}, would you be interested in a ${o.terms.deliverable} for this campaign? No commitment yet.`
          : `Hi ${cr.name}, here is offer ${String(o.version).padStart(2, "0")}: ${o.terms.deliverable} for ${formatCents(o.feeCents)}.`);
      await tx.insert(outbox).values([
        { campaignId: o.campaignId, offerId: o.id, creatorId: o.creatorId, kind: "invite", body: `${intro} Review it here: ${link}. ${FINAL_CHOICE_NOTICE}`, deliveryKey: `invite:${o.id}` },
        {
          campaignId: o.campaignId,
          offerId: o.id,
          creatorId: o.creatorId,
          kind: "reminder",
          body: `Hi ${cr.name}, a reminder about your offer: ${link}. ${FINAL_CHOICE_NOTICE}`,
          deliveryKey: `reminder:${o.id}`,
          sendAfter: new Date(now.getTime() + REMINDER_HOURS * 3600_000),
        },
      ]);
      await markExportsStale(tx, o.campaignId);
      const [updated] = await tx.select().from(offer).where(eq(offer.id, o.id));
      return { offer: toOfferView(updated, cr.name), link };
    });
  });
}

// ---------- Creator: view, reply, confirm ----------

async function offerByToken(db: DbOrTx, token: string): Promise<OfferRow> {
  const [o] = await db.select().from(offer).where(eq(offer.tokenHash, hashToken(token)));
  if (!o) throw new ApiFailure(404, "forbidden", "This link is not valid.");
  return o;
}

function termChanges(a: Terms, b: Terms, feeA: number, feeB: number) {
  const out: Array<{ field: string; from: string; to: string }> = [];
  if (feeA !== feeB) out.push({ field: "Creator fee", from: formatCents(feeA), to: formatCents(feeB) });
  const show = (v: unknown) => (v == null ? "unknown" : typeof v === "object" ? JSON.stringify(v) : String(v));
  for (const k of ["postDate", "deliverable", "revisions", "adsAllowed", "exclusivity", "reuse"] as const) {
    if (show(a[k]) !== show(b[k])) out.push({ field: k, from: show(a[k]), to: show(b[k]) });
  }
  return out;
}

export async function creatorView(token: string): Promise<CreatorOfferView> {
  const db = getDb();
  const o = await offerByToken(db, token);
  const [cr] = await db.select().from(creator).where(eq(creator.id, o.creatorId));
  const [camp] = await db.select().from(campaign).where(eq(campaign.id, o.campaignId));
  if (o.expiresAt && o.expiresAt < new Date() && !["said_yes", "booked", "standby"].includes(o.status)) {
    throw new ApiFailure(410, "expired_link", "This offer link has expired.");
  }
  const sample = (await db.select().from(evidence).where(and(eq(evidence.creatorId, cr.id), eq(evidence.kind, "work_sample"))))[0];
  const versions = o.version > 1 || o.status === "superseded" ? await db.select().from(offer).where(eq(offer.threadId, o.threadId)) : [o];
  let staleInfo: CreatorOfferView["stale"] = null;
  if (o.status === "superseded") {
    const cur = versions.reduce((a, b) => (b.version > a.version ? b : a));
    staleInfo = { currentVersion: cur.version, changes: termChanges(o.terms, cur.terms, o.feeCents, cur.feeCents) };
  }
  // Version 2 and later: what changed, and the manager's words that came with it.
  const prev = versions.filter((v) => v.version < o.version).reduce<OfferRow | null>((a, b) => (!a || b.version > a.version ? b : a), null);
  let managerMessage: string | null = null;
  if (prev) {
    const [invite] = await db.select({ body: outbox.body }).from(outbox).where(and(eq(outbox.offerId, o.id), eq(outbox.kind, "invite")));
    managerMessage = invite?.body.split(" Review it here:")[0].trim() || null;
  }
  const [last] = await db
    .select({ text: message.text, at: message.createdAt })
    .from(message)
    .where(and(eq(message.offerId, o.id), eq(message.offerVersion, o.version)))
    .orderBy(desc(message.createdAt))
    .limit(1);
  return {
    offer: toOfferView(o, cr.name),
    brandName: camp.brief.brand.value ?? camp.name,
    matchReason: sample ? `Your ${sample.title.toLowerCase()} fits ${camp.brief.brand.value ?? "this brand"}'s ${camp.brief.category.value ?? ""} brief.` : "Your audience fits this brief.",
    workSample: sample ? { title: sample.title, url: sample.url ?? "" } : null,
    notice: FINAL_CHOICE_NOTICE,
    canConfirm: o.kind === "firm" && ["sent", "interested", "negotiating"].includes(o.status) && missingTerms(o.terms).length === 0,
    changedFrom: prev ? { version: prev.version, changes: termChanges(prev.terms, o.terms, prev.feeCents, o.feeCents) } : null,
    managerMessage,
    lastMessage: last ? { text: last.text, sentAt: last.at.toISOString() } : null,
    stale: staleInfo,
  };
}

function nextStatus(current: OfferStatus, intents: Interpretation["intents"]): { status: OfferStatus; needsReview: boolean } {
  if (TERMINAL.includes(current)) return { status: current, needsReview: false };
  // Only a lasting fact was shared: nothing changes, and the note card asks the manager.
  if (intents.length === 0) return { status: current, needsReview: false };
  if (intents.includes("withdrawal")) return { status: "withdrawn", needsReview: true };
  if (intents.includes("opt_out") || intents.includes("decline")) {
    // A booked creator saying no is a withdrawal: the manager must review it.
    if (current === "booked") return { status: "withdrawn", needsReview: true };
    return { status: "declined", needsReview: false };
  }
  if (current === "booked" || current === "said_yes" || current === "standby") return { status: current, needsReview: true };
  if (intents.some((i) => i === "counter" || i === "rights_limit" || i === "question")) return { status: "negotiating", needsReview: true };
  if (intents.includes("ambiguous")) return { status: current, needsReview: true };
  if (intents.includes("interested")) return { status: current === "sent" ? "interested" : current, needsReview: false };
  return { status: current, needsReview: true };
}

export async function creatorReply(token: string, input: { text: string; channel: string; eventKey: string }) {
  return replyToOffer(await offerByToken(getDb(), token), input);
}

/**
 * A creator's reply that reached the agency some other way, such as email in
 * its CRM (SDK processReply). It goes to the creator's current offer through
 * the same path as a reply on the link, so it can never confirm or book.
 */
export async function processReply(sessionId: string, input: { campaignId: string; creatorId: string; text: string; channel: string; eventKey: string }) {
  const db = getDb();
  await getCampaignRow(db, sessionId, input.campaignId);
  const offers = await db.select().from(offer).where(and(eq(offer.campaignId, input.campaignId), eq(offer.creatorId, input.creatorId)));
  const latest = new Map<string, OfferRow>();
  for (const o of offers) if (!latest.has(o.threadId) || latest.get(o.threadId)!.version < o.version) latest.set(o.threadId, o);
  const open = [...latest.values()].filter((o) => o.status !== "draft" && !TERMINAL.includes(o.status as OfferStatus));
  if (!open.length) throw notFound("An open offer for this creator in this campaign");
  const current = open.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  return { offerId: current.id, ...(await replyToOffer(current, input)) };
}

async function replyToOffer(o: OfferRow, input: { text: string; channel: string; eventKey: string }) {
  const db = getDb();
  if (o.expiresAt && o.expiresAt < new Date() && !["said_yes", "booked", "standby"].includes(o.status)) {
    // Keep the reply for the manager to review, but refuse the action.
    await keepExpiredReply(o, input);
    throw new ApiFailure(410, "expired_link", "This offer link has expired. Your message was saved for the manager.");
  }

  // 1. Save the raw message first so nothing is lost if the AI fails.
  const uniqueKey = `reply:${input.eventKey}`;
  let [msg] = await db.insert(message).values({ offerId: o.id, offerVersion: o.version, text: input.text, channel: input.channel, uniqueKey }).onConflictDoNothing().returning();
  if (!msg) {
    [msg] = await db.select().from(message).where(eq(message.uniqueKey, uniqueKey));
    const [prior] = await db.select().from(interpretation).where(eq(interpretation.messageId, msg.id));
    if (prior) return { interpretationId: prior.id, interpretation: prior.data, status: (await db.select().from(offer).where(eq(offer.id, o.id)))[0].status };
  }

  // 2. Read it (outside the transaction: the model can be slow).
  const versions = await db.select().from(offer).where(eq(offer.threadId, o.threadId));
  const currentVersion = Math.max(...versions.map((v) => v.version));
  const [camp] = await db.select().from(campaign).where(eq(campaign.id, o.campaignId));
  const creatorNotes = await memoryFor(db, o.creatorId);
  const reading = await interpretReply(
    { messageId: msg.id, offerId: o.id, offerVersion: o.version, text: input.text, channel: input.channel, terms: o.terms, feeCents: o.feeCents, brandName: camp.brief.brand.value ?? camp.name, alreadySaidYes: o.saidYesAt != null, creatorNotes },
    currentVersion,
  );

  // 3. Save the reading and update the offer in one transaction.
  const result = await db.transaction(async (tx) => {
    await lockCampaign(tx, o.campaignId);
    const [i] = await tx.insert(interpretation).values({ messageId: msg.id, offerId: o.id, data: reading }).returning();
    if (reading.suggestedNotes.length) {
      await tx.insert(note).values(reading.suggestedNotes.map((n) => ({ creatorId: o.creatorId, campaignId: o.campaignId, interpretationId: i.id, text: n.text, quote: n.quote })));
    }
    const [fresh] = await tx.select().from(offer).where(eq(offer.id, o.id));
    let status = fresh.status as OfferStatus;
    if (o.version === currentVersion && fresh.status !== "superseded") {
      const next = nextStatus(status, reading.intents);
      const needsReview = next.needsReview || reading.reviewReasons.length > 0;
      status = next.status;
      await tx.update(offer).set({ status, needsReview }).where(eq(offer.id, o.id));
      if (status === "withdrawn") {
        await tx.execute(sql`update allocation set active = false, released_at = now() where offer_id = ${o.id} and active`);
      }
    }
    // Any reply cancels the queued reminder.
    await tx.update(outbox).set({ status: "cancelled", cancelReason: "Creator replied" }).where(and(eq(outbox.offerId, o.id), eq(outbox.kind, "reminder"), eq(outbox.status, "queued")));
    if (reading.intents.includes("opt_out")) {
      await tx.insert(suppression).values({ creatorId: o.creatorId, scope: "all", reason: `Asked to stop contact: "${input.text.slice(0, 200)}"` });
      await tx.update(outbox).set({ status: "cancelled", cancelReason: "Creator opted out" }).where(and(eq(outbox.creatorId, o.creatorId), eq(outbox.status, "queued")));
    }
    if (status === "declined" || status === "withdrawn") {
      await tx.update(outbox).set({ status: "cancelled", cancelReason: `Offer ${status}` }).where(and(eq(outbox.offerId, o.id), eq(outbox.status, "queued")));
    }
    await markExportsStale(tx, o.campaignId);
    await tx.insert(event).values({ campaignId: o.campaignId, offerId: o.id, uniqueKey: `reply.read:${msg.id}`, actor: "creator", type: "reply.read", reason: reading.intents.join(","), result: { interpretationId: i.id } });
    return { interpretationId: i.id, interpretation: reading, status };
  });
  // 4. After the commit, tell the manager on Slack without holding up the reply.
  alertReplyAfterCommit({ offerId: o.id, interpretationId: result.interpretationId, reading: result.interpretation, text: input.text });
  return result;
}

/** Saves a reply that came in on an expired link, with a reading that asks the manager to look. Never changes the offer's terms or status. */
async function keepExpiredReply(o: OfferRow, input: { text: string; channel: string; eventKey: string }) {
  await getDb().transaction(async (tx) => {
    await lockCampaign(tx, o.campaignId);
    const uniqueKey = `reply:${input.eventKey}`;
    let [msg] = await tx.insert(message).values({ offerId: o.id, offerVersion: o.version, text: input.text, channel: input.channel, uniqueKey }).onConflictDoNothing().returning();
    if (!msg) [msg] = await tx.select().from(message).where(eq(message.uniqueKey, uniqueKey));
    const [prior] = await tx.select().from(interpretation).where(eq(interpretation.messageId, msg.id));
    if (prior) return;
    const reading: Interpretation = {
      messageId: msg.id,
      offerId: o.id,
      offerVersion: o.version,
      intents: [],
      edits: [],
      questions: [],
      suggestedNotes: [],
      reviewReasons: ["This reply came after the offer link expired. Read it, then send a new offer if you still want this creator."],
      source: "rules",
    };
    await tx.insert(interpretation).values({ messageId: msg.id, offerId: o.id, data: reading });
    await tx.update(offer).set({ needsReview: true }).where(eq(offer.id, o.id));
    await markExportsStale(tx, o.campaignId);
  });
}

export async function creatorConfirm(token: string, input: { offerVersion: number; eventKey: string }) {
  const db = getDb();
  const o0 = await offerByToken(db, token);
  return db.transaction(async (tx) => {
    await lockCampaign(tx, o0.campaignId);
    return once(tx, input.eventKey, { campaignId: o0.campaignId, offerId: o0.id, actor: "creator", type: "offer.confirm" }, async () => {
      const [o] = await tx.select().from(offer).where(eq(offer.id, o0.id));
      if (o.expiresAt && o.expiresAt < new Date()) throw new ApiFailure(410, "expired_link", "This offer link has expired.");
      if (o.status === "superseded" || o.version !== input.offerVersion) {
        throw stale("This offer has been updated. Review the new version before confirming.");
      }
      if (o.kind !== "firm") throw invalid("This is an interest check, not an offer. Wait for the full offer to confirm.");
      if (!["sent", "interested", "negotiating"].includes(o.status)) throw conflict("conflict", `This offer is ${o.status} and cannot be confirmed.`);
      const missing = missingTerms(o.terms);
      if (missing.length) throw invalid(`These terms are still open: ${missing.join(", ")}.`);
      const now = new Date();
      await tx.update(offer).set({ status: "said_yes", saidYesAt: now }).where(eq(offer.id, o.id));
      // A save plan that sent this offer now has the creator's yes.
      await tx.update(savePlan).set({ status: "agreed", answeredAt: now }).where(and(eq(savePlan.offerId, o.id), eq(savePlan.status, "waiting")));
      await tx.update(outbox).set({ status: "cancelled", cancelReason: "Creator confirmed" }).where(and(eq(outbox.offerId, o.id), eq(outbox.kind, "reminder"), eq(outbox.status, "queued")));
      await markExportsStale(tx, o.campaignId);
      return {
        receipt: {
          offerId: o.id,
          version: o.version,
          feeCents: o.feeCents,
          terms: o.terms,
          confirmedAt: now.toISOString(),
          status: "said_yes" as const,
          notice: FINAL_CHOICE_NOTICE,
        },
      };
    });
  });
}

// ---------- Manager: corrections ----------

export async function correctInterpretation(sessionId: string, interpretationId: string, input: { intents?: Interpretation["intents"]; edits?: TermEdit[]; note: string }) {
  const db = getDb();
  const [i] = await db.select().from(interpretation).where(eq(interpretation.id, interpretationId));
  if (!i) throw notFound("Interpretation");
  const [o] = await db.select().from(offer).where(eq(offer.id, i.offerId));
  await getCampaignRow(db, sessionId, o.campaignId);
  const data: Interpretation = { ...i.data, intents: input.intents ?? i.data.intents, edits: input.edits ?? i.data.edits, reviewReasons: [] };
  // A correction can never create consent: it only changes the reading.
  await db.update(interpretation).set({ data, correctionNote: input.note }).where(eq(interpretation.id, i.id));
  await db.insert(event).values({ campaignId: o.campaignId, offerId: o.id, uniqueKey: `interp.correct:${i.id}:${Date.now()}`, actor: "manager", type: "interpretation.correct", reason: input.note, result: data });
  return { interpretationId: i.id, interpretation: data };
}

export async function dismissReview(sessionId: string, interpretationId: string, note: string) {
  const db = getDb();
  const [i] = await db.select().from(interpretation).where(eq(interpretation.id, interpretationId));
  if (!i) throw notFound("Interpretation");
  const [o] = await db.select().from(offer).where(eq(offer.id, i.offerId));
  await getCampaignRow(db, sessionId, o.campaignId);
  await db.update(interpretation).set({ resolved: true, correctionNote: note }).where(eq(interpretation.id, i.id));
  const open = await db.select().from(interpretation).where(and(eq(interpretation.offerId, o.id), eq(interpretation.resolved, false), ne(interpretation.id, i.id)));
  if (!open.length) await db.update(offer).set({ needsReview: false }).where(eq(offer.id, o.id));
  return { ok: true };
}
