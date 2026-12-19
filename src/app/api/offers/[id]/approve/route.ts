import { ApproveOfferRequest } from "@/contracts";
import { approveOffer } from "@/server/offers/ledger";
import { body, route, sessionId, type Ctx } from "@/server/http";

/** The manager approves and sends an offer. Returns the creator's private link once. */
export const POST = route(async (req: Request, ctx: Ctx<{ id: string }>) =>
  approveOffer(await sessionId(), (await ctx.params).id, await body(req, ApproveOfferRequest)),
);
