import { eq } from "drizzle-orm";
import type { DbOrTx } from "./client";
import { campaign, creator, evidence, session, slot } from "./schema";
import { NORTHLINE_BRIEF, NORTHLINE_CAMPAIGN, NORTHLINE_CREATORS, northlineBaseTerms } from "./northline";
import { readBriefByRules } from "@/server/ai/briefReader";

/**
 * Wipes one judge's demo and seeds the Northline campaign again. The same
 * input always gives the same clean demo.
 */
export async function resetSession(db: DbOrTx, sessionId: string): Promise<{ sessionId: string; campaignId: string }> {
  return db.transaction(async (tx) => {
    await tx.delete(session).where(eq(session.id, sessionId)); // cascades to everything in the session
    await tx.insert(session).values({ id: sessionId });

    for (const c of NORTHLINE_CREATORS) {
      const [row] = await tx
        .insert(creator)
        .values({
          sessionId,
          key: c.key,
          name: c.name,
          handle: c.handle,
          bio: c.bio,
          platforms: c.platforms,
          niches: c.niches,
          formats: c.formats,
          audienceMarket: c.audienceMarket,
          audienceMarketShare: c.audienceMarketShare,
          minFeeCents: c.minFeeCents,
          quoteCents: c.quoteCents,
        })
        .returning({ id: creator.id });
      if (c.evidence.length) {
        await tx.insert(evidence).values(
          c.evidence.map((e) => ({
            creatorId: row.id,
            kind: e.kind,
            title: e.title,
            url: e.url ?? null,
            format: e.format ?? null,
            categories: e.categories,
            territory: e.territory ?? null,
            channels: e.channels ?? null,
            startDate: e.startDate ?? null,
            endDate: e.endDate ?? null,
            source: e.source,
          })),
        );
      }
    }

    const brief = readBriefByRules(NORTHLINE_BRIEF);
    const [camp] = await tx
      .insert(campaign)
      .values({
        sessionId,
        name: NORTHLINE_CAMPAIGN.name,
        briefText: NORTHLINE_BRIEF,
        brief,
        capCents: NORTHLINE_CAMPAIGN.capCents,
        capConfirmed: NORTHLINE_CAMPAIGN.capConfirmed,
        fixedCostsCents: NORTHLINE_CAMPAIGN.fixedCostsCents,
        baseTerms: northlineBaseTerms(),
      })
      .returning({ id: campaign.id });
    await tx.insert(slot).values(
      NORTHLINE_CAMPAIGN.slots.map((s, i) => ({ campaignId: camp.id, position: i, platform: s.platform, deliverable: s.deliverable, postDate: s.postDate })),
    );
    return { sessionId, campaignId: camp.id };
  });
}
