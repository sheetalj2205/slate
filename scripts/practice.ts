/** Shared by the eval and relabel scripts: practice rows and how to read them. */
import type { Intent, Terms, TermEdit } from "@/contracts";
import type { ReplyContext } from "@/server/ai/replyReader";
import { REUSE_FEE_CENTS } from "@/db/northline";

export type Row = {
  id: string;
  scenario: string;
  channel: string;
  message: string;
  offer: {
    brand: string;
    deliverable: string;
    feeCents: number;
    postDate: string;
    reuseDays: number;
    reuseChannels: string[];
    adsAllowed: boolean;
    exclusivity: string;
    revisions: number;
    alreadySaidYes: boolean;
  };
  answer: { intents: Intent[]; edits: TermEdit[]; questions: unknown[]; suggestedNotes: unknown[]; needsReview: boolean };
};

export function contextFor(r: Row): ReplyContext {
  const o = r.offer;
  const terms: Terms = {
    currency: "USD",
    lineItems: [
      { label: "Post", amountCents: o.feeCents - REUSE_FEE_CENTS },
      { label: "Reuse", amountCents: REUSE_FEE_CENTS },
    ],
    deliverable: o.deliverable,
    postDate: o.postDate,
    revisions: o.revisions,
    reuse: { channels: o.reuseChannels, territory: "US", startDate: o.postDate, days: o.reuseDays },
    adsAllowed: o.adsAllowed,
    exclusivity: o.exclusivity,
    approver: null,
    editsAllowed: null,
    disclosure: null,
    cancellation: null,
    paymentTrigger: null,
  };
  return {
    messageId: r.id,
    offerId: r.id,
    offerVersion: 1,
    text: r.message,
    channel: r.channel,
    terms,
    feeCents: o.feeCents,
    brandName: o.brand.split(",")[0].trim(),
    alreadySaidYes: o.alreadySaidYes,
  };
}

/** Runs fn over items, at most size at a time, keeping order. */
export async function pool<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}
