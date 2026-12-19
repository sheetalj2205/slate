import { crmView } from "@/server/crm";
import { optionalSessionId, route } from "@/server/http";

/** The pretend CRM: agreed deals, creator roster, confirmed rates and limits. All made up. */
export const GET = route(async () => crmView(await optionalSessionId()));
