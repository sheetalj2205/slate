import { creatorView } from "@/server/offers/ledger";
import { route, type Ctx } from "@/server/http";

/** The creator's own offer only. An old link shows what changed and cannot confirm. */
export const GET = route(async (_req: Request, ctx: Ctx<{ token: string }>) => creatorView((await ctx.params).token));
