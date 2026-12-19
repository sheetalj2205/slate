import type { BriefInput, CreatorInput } from "./types";

export type Factor = "audience" | "relevant_work" | "format" | "preferences";
export type ScoreReason = { factor: Factor; weight: number; score: number; reason: string };

/** Editable defaults from the spec. Not learned acceptance probabilities. */
export const DEFAULT_WEIGHTS: Record<Factor, number> = {
  audience: 0.35,
  relevant_work: 0.3,
  format: 0.2,
  preferences: 0.15,
};

const norm = (s: string) => s.trim().toLowerCase();

const FORMAT_FOR_PLATFORM: Record<string, string> = { instagram: "reel", tiktok: "tiktok_video", youtube: "short" };

/**
 * Scores each factor from 0 to 1 against a visible rubric. Missing optional
 * data scores zero and says so.
 */
export function scoreCreator(
  creator: CreatorInput,
  brief: BriefInput,
  platform: string | null,
): { fit: number; reasons: ScoreReason[] } {
  const weights = { ...DEFAULT_WEIGHTS };
  if (brief.contentOnly) {
    weights.relevant_work += weights.audience;
    weights.audience = 0;
  }
  const keywords = brief.categoryKeywords.map(norm);
  const reasons: ScoreReason[] = [];

  // Audience fit
  let audience = 0;
  let audienceReason: string;
  if (weights.audience === 0) {
    audienceReason = "Content-only job: audience weight moved to relevant work.";
  } else if (creator.audienceMarketShare == null) {
    audienceReason = "Audience market share unknown (scored 0).";
  } else if (norm(creator.audienceMarket) === norm(brief.audienceMarket)) {
    audience = Math.min(1, creator.audienceMarketShare / 100);
    audienceReason = `${creator.audienceMarketShare}% of audience in ${brief.audienceMarket}.`;
  } else {
    audienceReason = `Main audience is in ${creator.audienceMarket}, not ${brief.audienceMarket}.`;
  }
  reasons.push({ factor: "audience", weight: weights.audience, score: audience, reason: audienceReason });

  // Relevant work: best work sample by keyword overlap
  const samples = creator.evidence.filter((e) => e.kind === "work_sample");
  let work = 0;
  let workReason = "No work sample on file (scored 0).";
  for (const s of samples) {
    const hits = s.categories.map(norm).filter((c) => keywords.includes(c)).length;
    const score = keywords.length ? hits / keywords.length : 0;
    if (score > work || (score === work && work === 0)) {
      work = score;
      workReason = score > 0 ? `"${s.title}" covers ${s.categories.join(", ")}.` : `"${s.title}" is not about ${keywords.join(" or ")}.`;
    }
  }
  reasons.push({ factor: "relevant_work", weight: weights.relevant_work, score: work, reason: workReason });

  // Format experience
  const wanted = platform ? FORMAT_FOR_PLATFORM[platform] : null;
  let format = 0;
  let formatReason = "No matching format experience (scored 0).";
  if (wanted && samples.some((s) => s.format === wanted)) {
    format = 1;
    formatReason = `Has a published ${wanted.replace("_", " ")}.`;
  } else if (wanted && creator.formats.includes(wanted)) {
    format = 0.5;
    formatReason = `Lists ${wanted.replace("_", " ")} but no sample on file.`;
  }
  reasons.push({ factor: "format", weight: weights.format, score: format, reason: formatReason });

  // Creator preferences
  const prefs = creator.evidence.filter((e) => e.kind === "preference");
  let pref = 0;
  let prefReason = prefs.length ? "Saved preferences don't mention this category." : "No saved preferences (scored 0).";
  const match = prefs.find((p) => p.categories.map(norm).some((c) => keywords.includes(c)));
  if (match) {
    pref = 1;
    prefReason = `Prefers ${match.categories.join(", ")} work (source: ${match.source}).`;
  }
  reasons.push({ factor: "preferences", weight: weights.preferences, score: pref, reason: prefReason });

  const fit = reasons.reduce((sum, r) => sum + r.weight * r.score, 0);
  return { fit: Math.round(fit * 1000) / 1000, reasons };
}
