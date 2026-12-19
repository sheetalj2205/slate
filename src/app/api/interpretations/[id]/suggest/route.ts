import { suggestResponse } from "@/server/offers/counterSuggest";
import { route, sessionId, type Ctx } from "@/server/http";

/** Suggests how to answer a counter or rights limit. Saves and sends nothing. */
export const POST = route(async (_req: Request, ctx: Ctx<{ id: string }>) => suggestResponse(await sessionId(), (await ctx.params).id));
