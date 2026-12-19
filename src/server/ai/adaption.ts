import { z } from "zod";

/**
 * Adaption's hosted models, called through its Responses API. There is no
 * TypeScript SDK, so this is a plain HTTPS call.
 *
 * SLATE_ADAPTION_MODEL picks the model: a hosted model id, or "stack:<slug>"
 * for an inference stack made in the Adaption app.
 */
const URL = "https://api.prod.adaptionlabs.ai/api/v1/responses";
export const adaptionModel = () => process.env.SLATE_ADAPTION_MODEL || "glm-5.3-flash";

/** What runs since the process started have cost, from Adaption's own usage.cost (USD). */
export const adaptionUsage = { calls: 0, inputTokens: 0, outputTokens: 0, dollars: 0 };

export type ResponsesReply = {
  status?: string;
  output_text?: string;
  /** Items such as "web_search_call" and "message", left loose: callers read what they need. */
  output?: unknown[];
  incomplete_details?: { reason?: string } | null;
  error?: { message?: string } | null;
  usage?: { input_tokens?: number; output_tokens?: number; cost?: number };
};

/** One structured call: instructions plus user text in, a value checked by the Zod schema out. */
export async function adaptionJson<T extends z.ZodType>(schema: T, system: string, user: string): Promise<z.infer<T>> {
  const data = await adaptionRequest({
    model: adaptionModel(),
    instructions: system,
    input: user,
    max_output_tokens: 3000,
    reasoning: { effort: "low" },
    text: { format: { type: "json_schema", name: "reading", schema: strictSchema(schema), strict: true } },
  });
  if (data.status !== "completed" || !data.output_text) {
    throw new Error(`Adaption returned no reading (${data.incomplete_details?.reason ?? data.status ?? "unknown"})`);
  }
  return schema.parse(JSON.parse(data.output_text));
}

/** A Zod schema as the JSON schema Adaption's strict format takes. */
export function strictSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

/**
 * One raw Responses API call, with retries on network errors, 429 and 5xx, and
 * the cost added to adaptionUsage. Throws on any other error status.
 */
export async function adaptionRequest(request: Record<string, unknown>, timeoutMs = 25_000): Promise<ResponsesReply> {
  const body = JSON.stringify(request);
  // Same budget as the other models: a slow call must not block the reply. The
  // eval allows more retries with SLATE_AI_RETRIES.
  const attempts = Math.max(1, Number(process.env.SLATE_AI_RETRIES ?? 2));
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1000 * 2 ** (i - 1)));
    let res: Response;
    try {
      res = await fetch(URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.ADAPTION_API_KEY}`, "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      last = e;
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      last = new Error(`Adaption returned ${res.status}`);
      // Wait as long as Adaption asks (capped), on top of the backoff above.
      const wait = Number(res.headers.get("retry-after"));
      if (wait > 0 && i < attempts - 1) await new Promise((r) => setTimeout(r, Math.min(wait, 20) * 1000));
      continue;
    }
    const data = (await res.json().catch(() => ({}))) as ResponsesReply;
    if (!res.ok) throw new Error(`Adaption returned ${res.status}: ${data.error?.message ?? "no details"}`);
    adaptionUsage.calls++;
    adaptionUsage.inputTokens += data.usage?.input_tokens ?? 0;
    adaptionUsage.outputTokens += data.usage?.output_tokens ?? 0;
    adaptionUsage.dollars += data.usage?.cost ?? 0;
    return data;
  }
  throw last instanceof Error ? last : new Error("Adaption could not be reached");
}
