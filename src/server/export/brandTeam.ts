import type { BrandTeamView, OfferStatus } from "@/contracts";
import { formatCents as fmt } from "@/lib/money";
import { getDb } from "@/db/client";
import { lineupFor, loadState } from "../state";

/**
 * The brand team's view of the same live campaign. Every field is picked from
 * an allowlist and every sentence is fixed wording from code. Creator fees,
 * messages, notes and cost reserves never enter this function's output.
 */
export async function buildBrandTeamView(sessionId: string, campaignId: string): Promise<BrandTeamView> {
  const s = await loadState(getDb(), sessionId, campaignId);
  const name = (id: string) => s.creators.find((c) => c.id === id)?.name ?? "A creator";
  const brand = s.camp.brief.brand.value ?? "The brand";
  const total = s.slots.length;
  const filled = s.allocations.length;
  const open = total - filled;
  const setAside = s.allocations.reduce((sum, a) => sum + a.amountCents, 0);
  const lineup = await lineupFor(s);

  const booked = s.allocations.map((a) => {
    const o = s.offers.find((x) => x.id === a.offerId)!;
    const slot = s.slots.find((x) => x.id === a.slotId);
    return { name: name(o.creatorId), deliverable: slot?.deliverable ?? o.terms.deliverable ?? "", postDate: o.terms.postDate ?? slot?.postDate ?? null };
  });

  const changes: string[] = [];
  const label: Partial<Record<OfferStatus, (n: string) => string>> = {
    booked: (n) => `${n} is booked.`,
    said_yes: (n) => `${n} said yes. The manager has not booked them yet.`,
    negotiating: (n) => `${n} asked for changes.`,
    declined: (n) => `${n} said no.`,
    withdrawn: (n) => `${n} can no longer post.`,
  };
  for (const o of [...s.current].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    const f = label[o.status as OfferStatus];
    if (f) changes.push(f(name(o.creatorId)));
  }
  for (const p of s.plans) {
    if (p.kind === "raise_budget" && (p.status === "agreed" || p.status === "done")) changes.push(`${brand} agreed to a total of ${fmt(p.option.newTotalCents)}.`);
    if (p.kind === "fewer_videos" && p.status === "done") changes.push(`Going ahead with ${total} video${total === 1 ? "" : "s"}.`);
    if (p.status === "declined") changes.push(`${brand} said no to a change of plan.`);
  }

  const risks: string[] = [];
  if (open > 0 && (filled > 0 || s.current.some((o) => o.status === "withdrawn"))) risks.push(`${open} of ${total} spot${total === 1 ? "" : "s"} still open.`);
  if (!lineup.best && lineup.gap?.overCapCents) risks.push(`Filling every spot is ${fmt(lineup.gap.overCapCents)} over the budget.`);
  if (!lineup.best && !lineup.gap?.overCapCents) risks.push("No complete lineup with the creators still in.");
  if (!s.camp.capConfirmed) risks.push("The budget is not confirmed.");
  if (s.camp.brief.missing.length) risks.push(`Details still missing: ${s.camp.brief.missing.join(", ")}.`);
  const reviews = s.current.filter((o) => o.needsReview).length;
  if (reviews) risks.push(`${reviews} creator repl${reviews === 1 ? "y needs" : "ies need"} the manager's review.`);

  const waitingOnBrand: string[] = [];
  for (const p of s.plans.filter((x) => x.status === "waiting" && x.option.needsYesFrom === "brand")) {
    if (p.kind === "raise_budget") waitingOnBrand.push(`Agree to ${fmt(p.option.newTotalCents)}, ${fmt(p.option.gapCents)} more, to keep all ${total} videos.`);
    if (p.kind === "fewer_videos") waitingOnBrand.push(`Agree to go ahead with ${filled} video${filled === 1 ? "" : "s"} for ${fmt(p.option.newTotalCents)}.`);
  }

  const totalCents = open === 0 ? setAside + s.camp.fixedCostsCents : lineup.best?.totalCents ?? setAside + s.camp.fixedCostsCents;
  const status =
    open === 0 ? `All ${total} booked` : waitingOnBrand.length ? "Waiting on the brand" : filled > 0 ? `${filled} of ${total} booked` : "Finding creators";

  return {
    campaign: s.camp.name,
    brand,
    status,
    booked,
    slotsFilled: filled,
    slotsTotal: total,
    totalCents,
    capCents: s.camp.capCents,
    changes,
    risks,
    waitingOnBrand,
    generatedAt: new Date().toISOString(),
  };
}
