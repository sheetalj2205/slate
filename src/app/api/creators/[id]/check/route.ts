import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { creator } from "@/db/schema";
import { checkCreator } from "@/server/ai/creatorCheck";
import { notFound } from "@/server/errors";
import { body, route, sessionId, type Ctx } from "@/server/http";
import { getCampaignRow } from "@/server/state";

const CheckRequest = z.object({
  campaignId: z.string().min(1),
  /** Check a different (real, public) creator: the demo's creators are made up. */
  handle: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(1).max(100).optional(),
});

/** Web background check on a creator before inviting them: past brands, competitor deals, controversies. */
export const POST = route(async (req: Request, ctx: Ctx<{ id: string }>) => {
  const sid = await sessionId();
  const { id } = await ctx.params;
  const input = await body(req, CheckRequest);
  const db = getDb();
  const [c] = await db.select().from(creator).where(and(eq(creator.id, id), eq(creator.sessionId, sid)));
  if (!c) throw notFound("Creator");
  const camp = await getCampaignRow(db, sid, input.campaignId);
  return checkCreator({
    // A handle override without a name searches by the handle alone.
    name: input.name ?? (input.handle ? input.handle : c.name),
    handle: input.handle ?? c.handle,
    platform: c.platforms.join(", ") || null,
    brand: camp.brief.brand.value ?? camp.name,
    category: camp.brief.category.value,
  });
});
