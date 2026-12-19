import { WhatIfRequest } from "@/contracts";
import { whatIf } from "@/server/campaigns";
import { body, route, sessionId, type Ctx } from "@/server/http";

/** Try one creator at a different fee: { best, totalCents, gap }. Saves and sends nothing. */
export const POST = route(async (req: Request, ctx: Ctx<{ id: string }>) =>
  whatIf(await sessionId(), (await ctx.params).id, await body(req, WhatIfRequest)),
);
