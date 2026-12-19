import { CorrectRequest } from "@/contracts";
import { correctInterpretation } from "@/server/offers/ledger";
import { body, route, sessionId, type Ctx } from "@/server/http";

/** The manager corrects a reading with a note. A correction cannot create consent. */
export const POST = route(async (req: Request, ctx: Ctx<{ id: string }>) =>
  correctInterpretation(await sessionId(), (await ctx.params).id, await body(req, CorrectRequest)),
);
