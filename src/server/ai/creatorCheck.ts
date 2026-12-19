import { z } from "zod";
import { adaptionJson, adaptionModel, adaptionRequest, strictSchema } from "./adaption";

/**
 * Creator background check: before an invite, Adaption searches the web for the
 * creator's recent brand deals, any competitor of this brand they promoted, and
 * recent controversies. Code keeps only links that came back from the search,
 * so the model cannot invent a source.
 */

export const CreatorCheck = z.object({
  summary: z.string(),
  recentBrands: z.array(z.object({ name: z.string(), when: z.string().nullable().optional(), sourceUrl: z.string() })),
  competitorConflicts: z.array(z.object({ brand: z.string(), reason: z.string(), sourceUrl: z.string() })),
  risks: z.array(z.object({ text: z.string(), sourceUrl: z.string() })),
  sources: z.array(z.object({ title: z.string(), url: z.string() })),
  foundAnything: z.boolean(),
  checkedAt: z.string(),
  source: z.enum(["adaption", "none"]),
});
export type CreatorCheck = z.infer<typeof CreatorCheck>;

export type CreatorCheckInput = {
  name: string;
  handle?: string | null;
  platform?: string | null;
  brand: string;
  category?: string | null;
};

/** What the model is asked to fill in. Every finding must name a search result URL. */
const Findings = z.object({
  summary: z.string(),
  recentBrands: z.array(z.object({ name: z.string(), when: z.string().nullable(), sourceUrl: z.string() })),
  competitorConflicts: z.array(z.object({ brand: z.string(), reason: z.string(), sourceUrl: z.string() })),
  risks: z.array(z.object({ text: z.string(), sourceUrl: z.string() })),
});
type Findings = z.infer<typeof Findings>;

type Found = { title: string; url: string; summary?: string };

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_SOURCES = 8;
const cache = new Map<string, { at: number; value: CreatorCheck }>();

/** Clears the 24-hour cache. For tests. */
export function resetCreatorCheckCache() {
  cache.clear();
}

const RULES = `Rules:
- Report only facts stated in the web search results. Never guess or use memory.
- Every item needs a sourceUrl copied exactly from a search result. If you have no URL for a fact, leave the fact out.
- recentBrands: brands the creator worked with or was sponsored by in roughly the last 12 months. "when" is a date or period if the source gives one, else null.
- competitorConflicts: only brands that compete with the campaign's brand (same product category). Say in "reason" what the brand sells and when the creator promoted it.
- risks: recent controversies, scandals, or public complaints about the creator. Not opinions, not ordinary criticism of videos.
- If the results are about a different person, or nothing relevant turns up, return empty lists and say so in the summary.
- summary: two or three plain sentences for a brand manager. Do not mention anything that is not in the lists.`;

const SEARCH_INSTRUCTIONS = `You check a social media creator for a brand manager before the brand invites them to a paid campaign. Search the web, then answer in the JSON format.\n${RULES}`;

const SUMMARISE_INSTRUCTIONS = `You check a social media creator for a brand manager before the brand invites them to a paid campaign. You get web search results that were already collected. Answer in the JSON format using only those results.\n${RULES}`;

function describe(input: CreatorCheckInput) {
  const who = [input.name, input.handle ? `(handle ${input.handle})` : null, input.platform ? `on ${input.platform}` : null].filter(Boolean).join(" ");
  const brand = input.category ? `${input.brand} (category: ${input.category})` : input.brand;
  // The model does not know today's date, and "recent" depends on it.
  const today = new Date().toISOString().slice(0, 10);
  return `Today is ${today}.\nCreator: ${who}\nCampaign brand: ${brand}\nFind this creator's recent brand deals and sponsorships, any competitor of ${input.brand} they promoted recently, and any recent controversies.`;
}

/** The URL form used to compare links: no hash, no "www.", no trailing slash. */
function normalise(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const path = u.pathname.replace(/\/+$/, "");
    return `${host}${path}${u.search}`;
  } catch {
    return null;
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const str = (v: unknown) => (typeof v === "string" ? v : undefined);

/** Every link the search returned: results, action sources and message citations. */
function collectSources(output: unknown[] | undefined): Map<string, Found> {
  const found = new Map<string, Found>();
  const add = (url: unknown, title: unknown, summary?: unknown) => {
    const u = str(url);
    const key = u ? normalise(u) : null;
    if (!u || !key) return;
    const had = found.get(key);
    found.set(key, { url: had?.url ?? u, title: had?.title || str(title) || u, summary: had?.summary ?? str(summary) });
  };
  for (const item of output ?? []) {
    if (!isObj(item)) continue;
    if (item.type === "web_search_call") {
      for (const r of Array.isArray(item.results) ? item.results : []) if (isObj(r)) add(r.url, r.title, r.summary);
      const sources = isObj(item.action) && Array.isArray(item.action.sources) ? item.action.sources : [];
      for (const s of sources) if (isObj(s)) add(s.url, s.title);
    }
    if (item.type === "message" && Array.isArray(item.content)) {
      for (const c of item.content) {
        if (!isObj(c) || !Array.isArray(c.annotations)) continue;
        for (const a of c.annotations) if (isObj(a) && a.type === "url_citation") add(a.url, a.title);
      }
    }
  }
  return found;
}

/** The model's JSON, or null if it is not valid. Tolerates a ```json fence. */
function parseFindings(text: string | undefined): Findings | null {
  if (!text) return null;
  const bare = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const parsed = Findings.safeParse(JSON.parse(bare));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Keeps findings whose link was in the search results, using the search's own copy of the URL. */
function keepCited(input: CreatorCheckInput, f: Findings, found: Map<string, Found>): CreatorCheck {
  const cited = new Set<string>();
  const link = (url: string) => {
    const key = normalise(url);
    const hit = key ? found.get(key) : undefined;
    if (!hit || !key) return null;
    cited.add(key);
    return hit.url;
  };
  const seen = new Set<string>();
  const firstTime = (k: string) => (seen.has(k) ? false : (seen.add(k), true));

  const recentBrands = f.recentBrands.flatMap((b) => {
    const sourceUrl = link(b.sourceUrl);
    const name = b.name.trim();
    return sourceUrl && name && firstTime(`b:${name.toLowerCase()}`) ? [{ name, when: b.when?.trim() || null, sourceUrl }] : [];
  });
  const competitorConflicts = f.competitorConflicts.flatMap((c) => {
    const sourceUrl = link(c.sourceUrl);
    const brand = c.brand.trim();
    return sourceUrl && brand && firstTime(`c:${brand.toLowerCase()}`) ? [{ brand, reason: c.reason.trim(), sourceUrl }] : [];
  });
  const risks = f.risks.flatMap((r) => {
    const sourceUrl = link(r.sourceUrl);
    const text = r.text.trim();
    return sourceUrl && text ? [{ text, sourceUrl }] : [];
  });

  // Cited links first, then the rest of what was searched.
  const order = [...cited, ...[...found.keys()].filter((k) => !cited.has(k))];
  const sources = order.slice(0, MAX_SOURCES).map((k) => ({ title: found.get(k)!.title, url: found.get(k)!.url }));

  const foundAnything = recentBrands.length + competitorConflicts.length + risks.length > 0;
  return CreatorCheck.parse({
    summary: foundAnything && f.summary.trim() ? f.summary.trim() : nothingFoundText(input),
    recentBrands,
    competitorConflicts,
    risks,
    sources,
    foundAnything,
    checkedAt: new Date().toISOString(),
    source: "adaption",
  });
}

function nothingFoundText(input: CreatorCheckInput) {
  return `A web search found no recent brand deals, competitor promotions or controversies for ${input.name}${input.handle ? ` (${input.handle})` : ""}. That does not prove there are none.`;
}

function couldNotRun(input: CreatorCheckInput, why: string): CreatorCheck {
  return {
    summary: `The background check for ${input.name} could not run (${why}). Nothing was checked.`,
    recentBrands: [],
    competitorConflicts: [],
    risks: [],
    sources: [],
    foundAnything: false,
    checkedAt: new Date().toISOString(),
    source: "none",
  };
}

async function runCheck(input: CreatorCheckInput): Promise<CreatorCheck> {
  // One call: the search and the JSON answer together. tool_choice "required"
  // matters: with a JSON format and no forced tool, the model skips the search.
  const data = await adaptionRequest(
    {
      model: adaptionModel(),
      instructions: SEARCH_INSTRUCTIONS,
      input: describe(input),
      tools: [{ type: "web_search", search_context_size: "medium" }],
      tool_choice: "required",
      max_output_tokens: 4000,
      reasoning: { effort: "low" },
      text: { format: { type: "json_schema", name: "creator_check", schema: strictSchema(Findings), strict: true } },
    },
    90_000,
  );
  if (data.status !== "completed") throw new Error(`search ended as ${data.incomplete_details?.reason ?? data.status ?? "unknown"}`);
  const found = collectSources(data.output);
  if (!found.size) return keepCited(input, { summary: "", recentBrands: [], competitorConflicts: [], risks: [] }, found);

  // If the answer was not valid JSON, a second call without tools summarises
  // only what the search already found.
  const findings =
    parseFindings(data.output_text) ??
    (await adaptionJson(
      Findings,
      SUMMARISE_INSTRUCTIONS,
      `${describe(input)}\n\nSearch results:\n${[...found.values()].map((r, i) => `[${i + 1}] ${r.title}\n${r.url}\n${r.summary ?? ""}`).join("\n\n")}`,
    ));
  return keepCited(input, findings, found);
}

/** Never throws: a failed check comes back as source "none" with an honest summary. */
export async function checkCreator(input: CreatorCheckInput): Promise<CreatorCheck> {
  const key = [input.name, input.handle ?? "", input.brand].map((s) => s.trim().toLowerCase()).join("|");
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < DAY_MS) return hit.value;
  if (!process.env.ADAPTION_API_KEY) return couldNotRun(input, "no Adaption API key is set");
  try {
    const value = await runCheck(input);
    cache.set(key, { at: Date.now(), value });
    return value;
  } catch (err) {
    console.warn("creator check failed:", err instanceof Error ? err.message : err);
    return couldNotRun(input, "the web search did not answer");
  }
}
