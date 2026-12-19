import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { brandExport } from "@/db/schema";
import type { BrandView, OfferStatus } from "@/contracts";
import { loadState, lineupFor } from "../state";

/**
 * Builds the brand view from an allowlist of fields. Creator fees, notes,
 * messages and cost reserves never leave this function. The brand sees one
 * total price. Standby creators are not shown.
 */
export async function buildBrandView(sessionId: string, campaignId: string, approvedBy = "Talent manager"): Promise<BrandView> {
  const s = await loadState(getDb(), sessionId, campaignId);
  const lineup = await lineupFor(s);
  const picks = lineup.best?.picks ?? lineup.gap?.lineup?.picks ?? [];
  const statusFor = (creatorId: string): BrandView["creators"][number]["status"] => {
    const o = s.current.find((x) => x.creatorId === creatorId);
    const st = (o?.status ?? "draft") as OfferStatus;
    if (st === "booked") return "Booked";
    if (st === "said_yes" || st === "negotiating" || st === "interested") return "Terms pending";
    return "Proposed";
  };
  const creators = picks.map((p) => {
    const c = s.creators.find((x) => x.id === p.creatorId)!;
    const o = s.current.find((x) => x.creatorId === p.creatorId);
    const slot = s.slots.find((x) => x.id === p.slotId)!;
    const sample = s.evidence.find((e) => e.creatorId === c.id && e.kind === "work_sample");
    const reuse = o?.terms.reuse ?? s.camp.baseTerms.reuse;
    const rights = reuse
      ? reuse.channels.length
        ? `${reuse.days ?? "?"} days ${reuse.territory ?? ""} ${reuse.channels.join(", ")}`.replace(/\s+/g, " ")
        : "No reuse"
      : "To be confirmed";
    return {
      name: c.name,
      handle: c.handle,
      bio: c.bio,
      platform: slot.platform as BrandView["creators"][number]["platform"],
      deliverable: slot.deliverable,
      workSampleUrl: sample?.url ?? null,
      postDate: o?.terms.postDate ?? slot.postDate,
      rights: `${rights}${(o?.terms.adsAllowed ?? s.camp.baseTerms.adsAllowed) ? ", paid ads included" : ", no paid ads"}`,
      status: statusFor(p.creatorId),
    };
  });
  const totalCents = picks.reduce((sum, p) => sum + p.feeCents, 0) + s.camp.fixedCostsCents;
  return {
    campaignName: s.camp.name,
    generatedAt: new Date().toISOString(),
    approvedBy,
    stale: false,
    totalPrice: { amountCents: totalCents, currency: "USD" },
    creators,
  };
}

export async function approveBrandExport(sessionId: string, campaignId: string) {
  const view = await buildBrandView(sessionId, campaignId);
  await getDb().insert(brandExport).values({ campaignId, data: view, approvedBy: view.approvedBy });
  return view;
}

export async function latestBrandExport(sessionId: string, campaignId: string): Promise<BrandView | null> {
  await loadState(getDb(), sessionId, campaignId); // ownership check
  const [row] = await getDb().select().from(brandExport).where(eq(brandExport.campaignId, campaignId)).orderBy(desc(brandExport.createdAt)).limit(1);
  if (!row) return null;
  return { ...(row.data as BrandView), stale: row.stale };
}
