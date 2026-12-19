import { SavePlanRequest } from "@/contracts";
import { createSavePlan } from "@/server/save/plans";
import { body, route, sessionId, type Ctx } from "@/server/http";

/** The manager picks an option and approves its one message: { plan, link }. Nothing is booked here. */
export const POST = route(async (req: Request, ctx: Ctx<{ id: string }>) =>
  createSavePlan(await sessionId(), (await ctx.params).id, await body(req, SavePlanRequest)),
);
