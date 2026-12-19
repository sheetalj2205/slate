import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { creator, event, interpretation, message, offer } from "@/db/schema";
import type { ActivityItem, ActivityView, Intent } from "@/contracts";
import { formatCents } from "@/lib/money";
import { getCampaignRow } from "./state";

const SAID: Record<Intent, string> = {
  interested: "is interested",
  counter: "asked for different terms",
  question: "asked a question",
  rights_limit: "limited reuse or ads",
  ambiguous: "replied without a clear yes or no",
  decline: "said no",
  opt_out: "asked for no more contact",
  withdrawal: "dropped out",
};
const MAX = 60;
const v = (n: number) => String(n).padStart(2, "0");

/**
 * A deal's history in plain words, built from the ledger itself (offers sent, creator messages,
 * confirmations, bookings, plans for the brand). Newest first. Creator team only.
 */
export async function activityView(sessionId: string, campaignId: string): Promise<ActivityView> {
  const db = getDb();
  const camp = await getCampaignRow(db, sessionId, campaignId);
  const offers = await db.select().from(offer).where(eq(offer.campaignId, camp.id));
  const names = new Map(
    offers.length ? (await db.select({ id: creator.id, name: creator.name }).from(creator).where(inArray(creator.id, [...new Set(offers.map((o) => o.creatorId))]))).map((c) => [c.id, c.name]) : [],
  );
  const byId = new Map(offers.map((o) => [o.id, o]));
  const nameOf = (offerId: string | null) => (offerId ? names.get(byId.get(offerId)?.creatorId ?? "") ?? null : null);
  const items: ActivityItem[] = [];

  items.push({ at: camp.createdAt.toISOString(), actor: "manager", creatorName: null, text: "Deal brought into Slate from the CRM", quote: null });

  for (const o of offers) {
    if (!o.sentAt) continue;
    const who = names.get(o.creatorId) ?? "A creator";
    const what = o.kind === "interest_check" ? `Interest check sent to ${who}` : o.version > 1 ? `New offer ${v(o.version)} sent to ${who}` : `Offer ${v(o.version)} sent to ${who}`;
    items.push({ at: o.sentAt.toISOString(), actor: "manager", creatorName: who, text: o.kind === "firm" ? `${what}: ${formatCents(o.feeCents)}` : what, quote: null });
  }

  if (offers.length) {
    const msgs = await db
      .select({ offerId: message.offerId, text: message.text, at: message.createdAt, data: interpretation.data })
      .from(message)
      .leftJoin(interpretation, eq(interpretation.messageId, message.id))
      .where(inArray(message.offerId, offers.map((o) => o.id)));
    for (const m of msgs) {
      const who = nameOf(m.offerId) ?? "A creator";
      const intents: Intent[] = m.data?.intents ?? [];
      const said = intents.filter((i) => i !== "ambiguous").map((i) => SAID[i]);
      items.push({
        at: m.at.toISOString(),
        actor: "creator",
        creatorName: who,
        text: said.length ? `${who} ${said.join(" and ")}` : `${who} replied`,
        quote: m.text.length > 280 ? `${m.text.slice(0, 277)}...` : m.text,
      });
    }
  }

  const events = await db.select().from(event).where(and(eq(event.campaignId, camp.id), inArray(event.type, ["offer.confirm", "campaign.book", "save.plan", "save.brand_answer", "interpretation.correct"])));
  for (const e of events) {
    const at = e.createdAt.toISOString();
    if (e.type === "offer.confirm") {
      const o = e.offerId ? byId.get(e.offerId) : undefined;
      const who = nameOf(e.offerId) ?? "A creator";
      items.push({ at, actor: "creator", creatorName: who, text: `${who} said yes${o ? ` to offer ${v(o.version)}, ${formatCents(o.feeCents)}` : ""}. Not booked yet`, quote: null });
    } else if (e.type === "campaign.book") {
      const booked = ((e.result as { booked?: Array<{ creatorName?: string }> } | null)?.booked ?? []).map((b) => b.creatorName).filter(Boolean) as string[];
      items.push({ at, actor: "manager", creatorName: null, text: booked.length ? `Booked ${booked.join(", ")}` : "Booked creators", quote: null });
    } else if (e.type === "save.plan") {
      items.push({ at, actor: "manager", creatorName: null, text: `Sent the brand a plan to save the deal${e.reason ? `: ${e.reason}` : ""}`, quote: null });
    } else if (e.type === "save.brand_answer") {
      items.push({ at, actor: "brand", creatorName: null, text: e.reason === "Brand agreed" ? "The brand agreed to the plan" : "The brand said no to the plan", quote: null });
    } else if (e.type === "interpretation.correct") {
      const who = nameOf(e.offerId);
      items.push({ at, actor: "manager", creatorName: who, text: `Corrected how Slate read ${who ? `${who}'s` : "a"} reply`, quote: null });
    }
  }

  items.sort((a, b) => b.at.localeCompare(a.at));
  return { items: items.slice(0, MAX) };
}
