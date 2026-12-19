import { PatchCampaignRequest } from "@/contracts";
import { getCampaign, patchCampaign } from "@/server/campaigns";
import { body, route, sessionId, type Ctx } from "@/server/http";

export const GET = route(async (_req: Request, ctx: Ctx<{ id: string }>) => getCampaign(await sessionId(), (await ctx.params).id));

export const PATCH = route(async (req: Request, ctx: Ctx<{ id: string }>) =>
  patchCampaign(await sessionId(), (await ctx.params).id, await body(req, PatchCampaignRequest)),
);
