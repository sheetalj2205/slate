/** Which reader reads replies and briefs. */
export type AiReader = "claude" | "gemini" | "rules";

/**
 * SLATE_AI picks the reader when set. Otherwise a Claude key means Claude, a
 * Gemini key means Gemini, and with neither the rules reader is used. Tests set
 * SLATE_AI=rules so they never call a model.
 */
export function aiProvider(): AiReader {
  const pick = process.env.SLATE_AI;
  if (pick === "rules" || pick === "claude" || pick === "gemini") return pick;
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return "claude";
  if (process.env.GEMINI_API_KEY) return "gemini";
  return "rules";
}
