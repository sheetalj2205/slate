import { getSaveOptions } from "@/server/save/plans";
import { route, sessionId, type Ctx } from "@/server/http";

/** Ways to save the deal when a spot is open: { situation, usedCents, leftCents, options }. Saves nothing. */
export const GET = route(async (_req: Request, ctx: Ctx<{ id: string }>) => getSaveOptions(await sessionId(), (await ctx.params).id));
