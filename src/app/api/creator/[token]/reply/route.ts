import { ReplyRequest } from "@/contracts";
import { creatorReply } from "@/server/offers/ledger";
import { body, route, type Ctx } from "@/server/http";

/** Saves the raw reply first, then reads it. The AI never records a yes. */
export const POST = route(async (req: Request, ctx: Ctx<{ token: string }>) => creatorReply((await ctx.params).token, await body(req, ReplyRequest)));
