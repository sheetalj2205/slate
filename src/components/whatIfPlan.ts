import type { CampaignView, Lineup, WhatIfResponse } from "@/contracts";
import { formatCents } from "@/lib/money";
import type { Person } from "./campaignPlan";
import { listNames } from "./replyPlan";

const STEP = 10_000;

/** Creators whose price is still open. Someone booked, gone, left out or blocked has nothing to try. */
export function canTry(p: Person): boolean {
  if (p.feeCents === null || p.excluded || p.score.eligibility.status === "blocked") return false;
  return !p.offer || ["draft", "sent", "interested", "negotiating", "said_yes"].includes(p.offer.status);
}

/** Start with someone who asked for a different price, then with the first pick. */
export function firstToTry(people: Person[], picks: Person[]): Person | null {
  return people.find((p) => p.offer && p.offer.status !== "draft" && p.feeCents !== p.offer.feeCents) ?? people.find((p) => picks.some((x) => x.id === p.id)) ?? people[0] ?? null;
}

/** From the lowest price on the table to well above it, in steps of $100. */
export function priceRange(p: Person): { min: number; max: number; step: number } {
  const now = p.feeCents ?? 0;
  const low = Math.min(now, p.offer?.feeCents ?? now);
  return { min: Math.floor(low / STEP) * STEP, max: Math.ceil(Math.max(low * 1.4, now * 1.1) / 50_000) * 50_000, step: STEP };
}

/** Creators who stay keep their place, and a newcomer takes the place that opened up. */
export function keepPlaces(real: Lineup | null, next: Lineup): Lineup {
  if (!real) return next;
  const fresh = next.picks.filter((p) => !real.picks.some((r) => r.creatorId === p.creatorId));
  const placed = real.picks.flatMap((r) => next.picks.find((p) => p.creatorId === r.creatorId) ?? fresh.shift() ?? []);
  return { ...next, picks: [...placed, ...fresh] };
}

/** One sentence on what this price would do to the lineup. */
export function whatIfSummary(person: { id: string; name: string }, real: Lineup | null, result: WhatIfResponse, capCents: number | null): string {
  const { best, gap } = result;
  if (!best) return `No full lineup fits the budget at this price.${gap ? ` ${gap.explanation}` : ""}`;
  const names = listNames(keepPlaces(real, best).picks.map((p) => p.creatorName));
  const left = capCents === null ? "" : best.totalCents === capCents ? ", the whole budget" : `, with ${formatCents(capCents - best.totalCents)} left`;
  const cost = `${formatCents(best.totalCents)}${left}`;
  const was = !!real?.picks.some((p) => p.creatorId === person.id);
  const is = best.picks.some((p) => p.creatorId === person.id);
  if (was && !is) return `Slate would drop ${person.name} and pick ${names}. The new total is ${cost}.`;
  if (is) return `${person.name} ${was ? "stays" : "comes in"}. The total with ${names} is ${cost}.`;
  return `${person.name} is still a backup. The total with ${names} is ${cost}.`;
}

/** The private link in the newest invite a creator was sent. */
export function phonePath(campaign: CampaignView, offerId: string | undefined): string | null {
  return campaign.outbox.filter((m) => m.kind === "invite" && m.offerId === offerId).at(-1)?.body.match(/\/o\/[\w-]+/)?.[0] ?? null;
}
