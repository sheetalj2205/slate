import { ConfirmRequest } from "@/contracts";
import { creatorConfirm } from "@/server/offers/ledger";
import { body, route, type Ctx } from "@/server/http";

/** The creator's explicit yes to the exact current version. The manager still has to book. */
export const POST = route(async (req: Request, ctx: Ctx<{ token: string }>) => creatorConfirm((await ctx.params).token, await body(req, ConfirmRequest)));
