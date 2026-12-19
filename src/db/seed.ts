import { eq } from "drizzle-orm";
import type { DbOrTx } from "./client";
import { session } from "./schema";
import { CRM_CREATORS, CRM_DEALS, NORTHLINE_DEAL_ID } from "./crm";
import { importDeal } from "@/server/crm";

export type ResetStart = "crm" | "imported";

/**
 * Wipes one judge's demo. "crm" starts at the pretend CRM with nothing
 * imported; "imported" also imports the Northline deal. The same input always
 * gives the same clean demo.
 */
export async function resetSession(
  db: DbOrTx,
  sessionId: string,
  start: ResetStart = "imported",
): Promise<{ sessionId: string; campaignId: string | null }> {
  return db.transaction(async (tx) => {
    await tx.delete(session).where(eq(session.id, sessionId)); // cascades to everything in the session
    await tx.insert(session).values({ id: sessionId });
    if (start === "crm") return { sessionId, campaignId: null };
    const deal = CRM_DEALS.find((d) => d.id === NORTHLINE_DEAL_ID)!;
    const campaignId = await importDeal(tx, sessionId, deal, CRM_CREATORS);
    return { sessionId, campaignId };
  });
}
