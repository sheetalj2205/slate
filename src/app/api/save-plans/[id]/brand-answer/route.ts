import { BrandAnswerRequest } from "@/contracts";
import { recordBrandAnswer } from "@/server/save/plans";
import { body, route, sessionId, type Ctx } from "@/server/http";

/** The manager records the brand's answer. A yes raises the cap or drops the open spots. */
export const POST = route(async (req: Request, ctx: Ctx<{ id: string }>) =>
  recordBrandAnswer(await sessionId(), (await ctx.params).id, await body(req, BrandAnswerRequest)),
);
