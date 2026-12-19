/** Which reader reads replies and briefs. */
export type AiReader = "claude" | "adaption" | "gemini" | "rules";
export type ModelReader = Exclude<AiReader, "rules">;

const MODELS: ModelReader[] = ["claude", "adaption", "gemini"];

/**
 * The models to try, in order. Each one with a key is used, Claude first,
 * then Adaption, then Gemini; if one fails the next one tries, and the rules
 * reader is the last resort. SLATE_AI puts one model first, or "rules" uses
 * no model at all (tests do this so they never call a model).
 */
export function modelChain(): ModelReader[] {
  const pick = process.env.SLATE_AI;
  if (pick === "rules") return [];
  const hasKey: Record<ModelReader, boolean> = {
    claude: Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),
    adaption: Boolean(process.env.ADAPTION_API_KEY),
    gemini: Boolean(process.env.GEMINI_API_KEY),
  };
  const available = MODELS.filter((m) => hasKey[m]);
  if (pick && (MODELS as string[]).includes(pick)) return [pick as ModelReader, ...available.filter((m) => m !== pick)];
  return available;
}

/** The reader tried first. */
export function aiProvider(): AiReader {
  return modelChain()[0] ?? "rules";
}
