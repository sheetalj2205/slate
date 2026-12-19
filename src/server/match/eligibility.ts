import type { BriefInput, CreatorInput } from "./types";

export type EligibilityResult = {
  status: "eligible" | "blocked" | "review";
  reasons: string[];
  warnings: string[];
};

function overlaps(aStart: string | null, aEnd: string | null, bStart: string | null, bEnd: string | null): boolean | null {
  // null means "cannot tell"
  if (!aEnd || !bStart) return null;
  const aS = aStart ?? "0000-01-01";
  const bE = bEnd ?? bStart;
  return aS <= bE && bStart <= aEnd;
}

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Blocks only proven conflicts: opt-out, overlapping exclusivity, fee below a
 * firm minimum. Missing information goes to review, never to a block.
 */
export function checkEligibility(
  creator: CreatorInput,
  brief: BriefInput,
  opts: { offerFeeCents?: number | null; platforms?: string[] } = {},
): EligibilityResult {
  const reasons: string[] = [];
  const warnings: string[] = [];
  let blocked = false;
  let review = false;

  if (creator.optedOut) {
    blocked = true;
    reasons.push("Opted out of contact.");
  }

  if (opts.platforms && !creator.platforms.some((p) => opts.platforms!.includes(p))) {
    blocked = true;
    reasons.push(`Not on ${opts.platforms.join(" or ")}.`);
  }

  const keywords = brief.categoryKeywords.map(norm);
  for (const ev of creator.evidence) {
    if (ev.kind !== "contract" && ev.kind !== "restriction") continue;
    const cats = ev.categories.map(norm);
    const sameCategory = cats.some((c) => keywords.includes(c));
    if (!sameCategory) continue;
    const sameTerritory = !ev.territory || !brief.audienceMarket || norm(ev.territory) === norm(brief.audienceMarket);
    if (!sameTerritory) continue;

    if (ev.kind === "restriction") {
      blocked = true;
      reasons.push(`Restriction: ${ev.title} (source: ${ev.source}).`);
      continue;
    }
    if (!ev.endDate) {
      review = true;
      reasons.push(`Exclusivity "${ev.title}" has no end date. Check before inviting (source: ${ev.source}).`);
      continue;
    }
    const o = overlaps(ev.startDate ?? null, ev.endDate, brief.startDate, brief.endDate);
    if (o === null) {
      review = true;
      reasons.push(`Cannot tell whether "${ev.title}" overlaps the campaign dates (source: ${ev.source}).`);
    } else if (o) {
      blocked = true;
      reasons.push(`Active exclusivity: ${ev.title} until ${ev.endDate} (source: ${ev.source}).`);
    } else {
      warnings.push(`Past exclusivity "${ev.title}" ended ${ev.endDate}. Not a conflict.`);
    }
  }

  if (opts.offerFeeCents != null && creator.minFeeCents != null && opts.offerFeeCents < creator.minFeeCents) {
    blocked = true;
    reasons.push("Offer is below the creator's minimum fee.");
  }

  if (creator.audienceMarketShare == null) warnings.push("Audience market share unknown. Scored as zero.");
  if (!creator.evidence.some((e) => e.kind === "work_sample")) warnings.push("No work sample on file. Compare manually.");

  return { status: blocked ? "blocked" : review ? "review" : "eligible", reasons, warnings };
}
