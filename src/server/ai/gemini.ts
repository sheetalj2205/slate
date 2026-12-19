import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { z } from "zod";

/** Model name comes from SLATE_GEMINI_MODEL so it can change without a code change. */
export const geminiModel = () => process.env.SLATE_GEMINI_MODEL || "gemini-helium";

/** Tokens used since the process started, so the eval can report what a run cost. */
export const geminiUsage = { calls: 0, inputTokens: 0, outputTokens: 0 };

/** Paid-tier dollars per 1M tokens (input, output including thinking), from Google's pricing page on Dec 18, 2026. */
export const GEMINI_PRICES: Record<string, [number, number]> = {
  "gemini-helium": [1.5, 7.5],
  "gemini-3.8-flash": [0.75, 3.75],
  "gemini-3.6-flash": [0.75, 3.75],
  "gemini-3.5-flash-lite": [0.3, 2.5],
  "gemini-3.1-flash-lite": [0.25, 1.5],
};

let client: GoogleGenAI | null = null;
function getGemini(): GoogleGenAI {
  // Same budget as Claude: a slow model must not block the reply. The caller
  // saves the message first and falls back to review on failure. The eval can
  // allow more retries for the free tier's rate limit with SLATE_AI_RETRIES.
  client ??= new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { timeout: 25_000, retryOptions: { attempts: Number(process.env.SLATE_AI_RETRIES ?? 2) } },
  });
  return client;
}

/** Gemini's JSON schema takes the schema itself, without the "$schema" tag. */
function jsonSchemaFor(schema: z.ZodType): unknown {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

/** One structured call: system prompt plus user text in, a value checked by the Zod schema out. */
export async function geminiJson<T extends z.ZodType>(schema: T, system: string, user: string): Promise<z.infer<T>> {
  const res = await getGemini().models.generateContent({
    model: geminiModel(),
    contents: user,
    config: {
      systemInstruction: system,
      responseMimeType: "application/json",
      responseJsonSchema: jsonSchemaFor(schema),
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });
  const u = res.usageMetadata;
  geminiUsage.calls++;
  geminiUsage.inputTokens += u?.promptTokenCount ?? 0;
  geminiUsage.outputTokens += (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0);
  const text = res.text;
  if (!text) throw new Error(`Gemini returned no reading (${res.candidates?.[0]?.finishReason ?? "no candidates"})`);
  return schema.parse(JSON.parse(text));
}
