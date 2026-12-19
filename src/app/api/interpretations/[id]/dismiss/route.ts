import { z } from "zod";
import { dismissReview } from "@/server/offers/ledger";
import { body, route, sessionId, type Ctx } from "@/server/http";

/** Clears a "Needs review" item without changing the offer. */
export const POST = route(async (req: Request, ctx: Ctx<{ id: string }>) => {
  const { note } = await body(req, z.object({ note: z.string().min(1) }));
  return dismissReview(await sessionId(), (await ctx.params).id, note);
});
