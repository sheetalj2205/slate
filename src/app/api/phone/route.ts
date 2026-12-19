import { optionalSessionId, route } from "@/server/http";
import { phoneView } from "@/server/phone";

/** For the demo phone window: invited creators by deal, each with their private link. */
export const GET = route(async () => phoneView(await optionalSessionId()));
