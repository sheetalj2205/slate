import type { CrmDeal, Terms } from "@/contracts";
import { formatCents } from "@/lib/money";
import { termRows } from "./creatorMessages";

/** Only a deal the brand agreed to can be opened in Slate. */
export const isAgreed = (d: Pick<CrmDeal, "stage">) => /^agreed\b/i.test(d.stage);
export const isFinished = (d: Pick<CrmDeal, "stage">) => /^(finished|completed)\b/i.test(d.stage);

/** Creators are already booked and posting. */
export const isLive = (d: Pick<CrmDeal, "stage">) => /^live\b/i.test(d.stage);

/** Live and finished deals have their creators, so nothing is left to pick. */
export const isFilled = (d: Pick<CrmDeal, "stage">) => isFinished(d) || isLive(d);

/** How far along a deal is, for the mark beside its stage. */
export function stageMark(d: Pick<CrmDeal, "stage">): "new" | "open" | "agreed" | "finished" {
  if (isFinished(d)) return "finished";
  if (isAgreed(d) || isLive(d)) return "agreed";
  return /^new\b/i.test(d.stage) ? "new" : "open";
}

/** One line on why a deal can't be opened in Slate yet. Null when it can. */
export function whyNot(d: Pick<CrmDeal, "stage" | "brand">): string | null {
  if (isAgreed(d)) return null;
  if (isLive(d)) return "This deal is already live, so there are no creators left to pick.";
  return isFinished(d) ? "This deal is finished, so there are no creators left to pick." : `You can open this deal in Slate once ${d.brand} agrees to it.`;
}

/** One entry for each video the brand wants. */
export const spotsOf = (d: Pick<CrmDeal, "deliverables">) =>
  d.deliverables.flatMap((x) => Array.from({ length: x.count }, (_, i) => ({ key: `${x.platform}-${x.deliverable}-${i}`, platform: x.platform, work: x.deliverable.replace(/^1 /, ""), postDate: x.postDate })));

export const budgetText = (d: Pick<CrmDeal, "capCents">) => (d.capCents === null ? "Not set" : formatCents(d.capCents));

const KEY_TERMS = ["Reuse", "Paid ads", "Exclusivity", "Rounds of changes", "Payment"];
/** The terms a manager checks before picking creators, in the same words as the creator's offer. */
export function keyTerms(d: CrmDeal): Array<[string, string]> {
  const terms: Terms = { currency: "USD", lineItems: [], deliverable: null, postDate: null, reuse: d.reuse, adsAllowed: d.adsAllowed, exclusivity: d.exclusivity, ...d.terms };
  const rows = termRows(terms).filter(([label]) => KEY_TERMS.includes(label));
  return d.fixedCostsCents ? [...rows, ["Other costs", formatCents(d.fixedCostsCents)]] : rows;
}
