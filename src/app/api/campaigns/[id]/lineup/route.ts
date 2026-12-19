import { getLineup } from "@/server/campaigns";
import { route, sessionId, type Ctx } from "@/server/http";

/** Recalculates the lineup from the current state: { invite, best, standby, cheapest, gap }. */
export const POST = route(async (_req: Request, ctx: Ctx<{ id: string }>) => getLineup(await sessionId(), (await ctx.params).id));
