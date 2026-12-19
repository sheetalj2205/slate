import { ImportRequest } from "@/contracts";
import { importCampaign } from "@/server/crm";
import { body, route, sessionId } from "@/server/http";

/**
 * "Optimize with Slate": { crmDealId } from the pretend CRM, or { deal, creators }
 * from the SDK. Returns the campaign; brief.missing lists details to fill in once.
 * Importing the same deal again returns the same campaign.
 */
export const POST = route(async (req: Request) => importCampaign(await sessionId(), await body(req, ImportRequest)));
