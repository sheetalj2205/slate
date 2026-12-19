import Anthropic from "@anthropic-ai/sdk";

/** Model name comes from SLATE_MODEL so it can change without a code change. */
export const SLATE_MODEL = process.env.SLATE_MODEL || "claude-opus-5-5";

/**
 * Claude is used when credentials are configured and SLATE_AI is not "rules".
 * Tests and offline runs use the deterministic rules reader.
 */
export function claudeEnabled(): boolean {
  if (process.env.SLATE_AI === "rules") return false;
  if (process.env.SLATE_AI === "claude") return true;
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

let client: Anthropic | null = null;
export function getClaude(): Anthropic {
  // Short timeout and one retry: a slow model must not block the reply. The
  // caller saves the message first and falls back to review on failure.
  client ??= new Anthropic({ timeout: 25_000, maxRetries: 1 });
  return client;
}

export function effort(): "low" | "medium" | "high" {
  const e = process.env.SLATE_EFFORT;
  return e === "medium" || e === "high" ? e : "low";
}
