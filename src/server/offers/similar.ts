import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { campaign, interpretation, message, offer } from "@/db/schema";
import { findSimilarReplies, type SimilarExample } from "@/server/ai/similarReplies";
import { notFound } from "../errors";

export type SimilarRepliesResponse = {
  interpretationId: string;
  examples: SimilarExample[];
  /** "none" when search is not set up or failed: the list is then empty. */
  source: "adaption" | "none";
};

/** Past labelled replies like the one behind this reading, for the manager. Reads only. */
export async function similarForInterpretation(sessionId: string, interpretationId: string, k = 3): Promise<SimilarRepliesResponse> {
  const db = getDb();
  const [row] = await db
    .select({ id: interpretation.id, text: message.text, campaignId: offer.campaignId })
    .from(interpretation)
    .innerJoin(message, eq(message.id, interpretation.messageId))
    .innerJoin(offer, eq(offer.id, interpretation.offerId))
    .where(eq(interpretation.id, interpretationId));
  if (!row) throw notFound("Interpretation");
  const [camp] = await db.select({ sessionId: campaign.sessionId }).from(campaign).where(eq(campaign.id, row.campaignId));
  if (!camp || camp.sessionId !== sessionId) throw notFound("Interpretation");
  const found = await findSimilarReplies(row.text, k);
  return { interpretationId: row.id, ...found };
}
