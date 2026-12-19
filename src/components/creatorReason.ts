import type { ScoredCreator } from "@/contracts";
import { listNames } from "./replyPlan";

export const FACTOR = { audience: "Audience", relevant_work: "Past work", format: "Video format", preferences: "What they like" };

const reasonOf = (s: ScoredCreator, factor: keyof typeof FACTOR) => s.reasons.find((r) => r.factor === factor);

/** Two short sentences on why this creator fits, from the same facts as the full score. Unknown wording is shown as it is. */
export function shortReason(s: ScoredCreator): string {
  const work = reasonOf(s, "relevant_work")?.reason ?? "";
  const audience = reasonOf(s, "audience")?.reason ?? "";
  const topics = work.match(/ covers (.+)\.$/)?.[1].split(", ");
  const share = audience.match(/^(\d+%) of audience in (.+)\.$/);
  return [
    topics ? `Past work covers ${listNames(topics)}.` : work.startsWith("No work sample") ? "No past work on file." : work,
    share ? `${share[1]} of their audience is in the ${share[2]}.` : audience.startsWith("Audience market share unknown") ? "We don't know where their audience is." : audience,
  ].filter(Boolean).join(" ");
}

/** A factor in points, so the four add up to the fit score: "25 of 35". */
export const points = (r: { score: number; weight: number }) => ({ got: Math.round(r.score * r.weight * 100), of: Math.round(r.weight * 100) });
