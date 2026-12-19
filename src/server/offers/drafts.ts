import type { Interpretation } from "@/contracts";
import { FINAL_CHOICE_NOTICE } from "@/contracts";
import { formatCents } from "@/lib/money";

type OfferLike = { feeCents: number; terms: { postDate: string | null; reuse: { days: number | null; territory: string | null; channels: string[] } | null; adsAllowed: boolean | null; deliverable: string | null } };

/** Editable draft reply for the manager. Never sent without approval. */
export function draftReply(creatorName: string, o: OfferLike, i: Interpretation): string {
  const parts: string[] = [`Hi ${creatorName},`];
  const fee = i.edits.find((e) => e.field === "feeCents");
  const reuse = o.terms.reuse;
  if (i.intents.includes("decline") || i.intents.includes("opt_out")) {
    return `Hi ${creatorName}, thanks for letting us know. We've closed this offer${i.intents.includes("opt_out") ? " and won't contact you again" : ""}.`;
  }
  if (i.intents.includes("withdrawal")) {
    return `Hi ${creatorName}, thanks for telling us. We've paused your confirmation and the manager will follow up about next steps.`;
  }
  if (fee) {
    parts.push(
      `we can offer ${formatCents(Number(fee.value))} for the ${o.terms.deliverable ?? "post"}${reuse && reuse.days ? ` and ${reuse.days} days of ${reuse.territory ?? ""} ${reuse.channels.join(", ")} reuse` : ""}.`,
    );
  }
  if (!fee && i.intents.includes("question")) parts.push("thanks for your question.");
  if (i.questions.some((q) => /\bads?\b|paid|whitelist/i.test(q.text))) {
    parts.push(o.terms.adsAllowed ? "Paid ads are included." : !fee ? "Paid ads and access to your account are not included." : "That excludes paid ads and access to your account.");
  }
  if (fee && o.terms.postDate && !i.edits.some((e) => e.field === "postDate")) parts.push(`The ${o.terms.postDate} post date stays the same.`);
  if (i.intents.includes("ambiguous")) parts.push("just to check: would you like to go ahead with this offer, or pass?");
  if (i.intents.includes("interested") && !fee) parts.push("Great to hear. Please review the full terms and confirm if they work for you.");
  if (fee || i.intents.includes("rights_limit")) parts.push("Would you review the updated breakdown and confirm if it works?");
  parts.push(FINAL_CHOICE_NOTICE);
  return parts.join(" ");
}
