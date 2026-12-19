import { CreateOfferRequest } from "@/contracts";
import { createOffer } from "@/server/offers/ledger";
import { body, route, sessionId } from "@/server/http";

/** Creates a draft offer, or a new version when previousOfferId is given. Nothing is sent. */
export const POST = route(async (req: Request) => createOffer(await sessionId(), await body(req, CreateOfferRequest)));
