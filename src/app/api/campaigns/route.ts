import { CreateCampaignRequest } from "@/contracts";
import { createCampaign, listCampaigns } from "@/server/campaigns";
import { body, route, sessionId } from "@/server/http";

export const GET = route(async () => listCampaigns(await sessionId()));

export const POST = route(async (req: Request) => {
  const { briefText } = await body(req, CreateCampaignRequest);
  return createCampaign(await sessionId(), briefText);
});
