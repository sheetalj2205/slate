import { ProcessReplyRequest } from "@/contracts";
import { processReply } from "@/server/offers/ledger";
import { body, route, sessionId } from "@/server/http";

/**
 * SDK processReply: a creator's reply that reached the agency's own inbox.
 * { campaignId, creatorId, text, channel, eventKey }. It is read and checked
 * like any reply. It can never confirm or book.
 */
export const POST = route(async (req: Request) => processReply(await sessionId(), await body(req, ProcessReplyRequest)));
