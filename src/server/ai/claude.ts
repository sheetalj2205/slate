import Anthropic from "@anthropic-ai/sdk";

/** Model name comes from SLATE_MODEL so it can change without a code change. */
export const SLATE_MODEL = process.env.SLATE_MODEL || "claude-opus-5-5";

import { aiProvider } from "./provider";

/** Claude reads replies and briefs when it is the chosen reader (see provider.ts). */
export function claudeEnabled(): boolean {
  return aiProvider() === "claude";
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
