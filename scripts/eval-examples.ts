/**
 * Does showing the reader similar labelled replies help? Reads a seeded
 * sample of practice replies with Adaption's reader, with and without the
 * examples block from src/server/ai/similarReplies.ts.
 *
 *   npx tsx scripts/eval-examples.ts [--sample 100] [--seed 1] [--k 3] [--concurrency 2] [--max-dollars 0.8] [--out report.json]
 *
 * Needs ADAPTION_API_KEY and SLATE_ADAPTION_EXAMPLES_DATASET. A reply is
 * never its own example: "self" drops the same row and any row with the same
 * words; "scenario" also drops the other wordings of the same practice
 * scenario, which are near-copies with the same label.
 *
 * The reader's prompt, schema and checks are the app's (SYSTEM, userPrompt,
 * verifyReading). ModelReading and fromModel are not exported from
 * replyReader.ts, so minimal copies are below.
 */
import "./env";
import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { EditField, Intent, type TermEdit } from "@/contracts";
import { adaptionJson, adaptionModel, adaptionUsage } from "@/server/ai/adaption";
import { SYSTEM, userPrompt, verifyReading } from "@/server/ai/replyReader";
import type { RawReading } from "@/server/ai/replyRules";
import { examplesBlock, excludeSelf, findSimilarReplies, searchModel, type SimilarExample } from "@/server/ai/similarReplies";
import { shuffled } from "./train";
import { contextFor, pool, type Row } from "./practice";

// ---------- copied from replyReader.ts (not exported there) ----------

const ModelReading = z.object({
  intents: z.array(Intent),
  edits: z.array(z.object({ field: EditField, value: z.string(), quote: z.string() })),
  questions: z.array(z.object({ text: z.string(), quote: z.string() })),
  suggestedNotes: z.array(z.object({ text: z.string(), quote: z.string() })),
  uncertain: z.boolean(),
  uncertaintyReason: z.string(),
});

const CHANNEL_NAMES: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" };

function normalizeValue(field: z.infer<typeof EditField>, raw: string): TermEdit["value"] | undefined {
  const s = raw.trim();
  switch (field) {
    case "feeCents":
    case "reuseDays":
    case "revisions": {
      const n = Number(s.replace(/[$,\s]/g, ""));
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
    }
    case "adsAllowed":
      return s === "true" ? true : s === "false" ? false : undefined;
    case "postDate":
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
    case "reuseChannels":
      return s
        .split(/,\s*|\s+and\s+/)
        .map((c) => c.replace(/\b(only|just|on)\b/gi, "").trim())
        .filter(Boolean)
        .map((c) => CHANNEL_NAMES[c.toLowerCase()] ?? c);
    default:
      return s;
  }
}

function fromModel(out: z.infer<typeof ModelReading>): RawReading {
  const reviewReasons = out.uncertain ? [out.uncertaintyReason || "The model was unsure."] : [];
  const edits: TermEdit[] = [];
  for (const e of out.edits) {
    const v = normalizeValue(e.field, e.value);
    if (v === undefined) {
      reviewReasons.push(`Could not read the ${e.field} value "${e.value}".`);
      continue;
    }
    edits.push({ field: e.field, value: v, quote: e.quote });
  }
  return { intents: out.intents, edits, questions: out.questions, suggestedNotes: out.suggestedNotes, reviewReasons };
}

// ---------- scoring (as scripts/eval.ts) ----------

const INTENTS: Intent[] = ["interested", "counter", "question", "rights_limit", "ambiguous", "decline", "opt_out", "withdrawal"];
const norm = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x).toLowerCase()).sort().join("|") : String(v).toLowerCase().trim());
const termKey = (edits: { field: string; value: unknown }[]) => edits.map((e) => `${e.field}=${norm(e.value)}`).sort().join("; ");
const pct = (n: number, d: number) => (d ? Number(((100 * n) / d).toFixed(1)) : null);
const quantile = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]) : null;
};

type Got = { intents: Intent[]; edits: TermEdit[]; review: boolean; ms: number; failed: boolean };

function score(rows: Row[], got: Got[]) {
  const tp: Record<string, number> = {}, fp: Record<string, number> = {}, fn: Record<string, number> = {};
  let intentExact = 0, termExact = 0, withTerms = 0, withTermsExact = 0, reviewAgree = 0;
  rows.forEach((r, i) => {
    const g = got[i];
    const want = new Set(r.answer.intents), have = new Set(g.intents);
    for (const x of INTENTS) {
      if (want.has(x) && have.has(x)) tp[x] = (tp[x] ?? 0) + 1;
      else if (have.has(x)) fp[x] = (fp[x] ?? 0) + 1;
      else if (want.has(x)) fn[x] = (fn[x] ?? 0) + 1;
    }
    if (want.size === have.size && [...want].every((x) => have.has(x))) intentExact++;
    const termsOk = termKey(r.answer.edits) === termKey(g.edits);
    if (termsOk) termExact++;
    if (r.answer.edits.length) {
      withTerms++;
      if (termsOk) withTermsExact++;
    }
    if (g.review === r.answer.needsReview) reviewAgree++;
  });
  const present = INTENTS.filter((x) => (tp[x] ?? 0) + (fn[x] ?? 0) > 0);
  const f1 = (x: Intent) => {
    const p = tp[x] ?? 0;
    return p ? (2 * p) / (2 * p + (fp[x] ?? 0) + (fn[x] ?? 0)) : 0;
  };
  const n = rows.length;
  return {
    macroF1: Number((present.reduce((s, x) => s + f1(x), 0) / (present.length || 1)).toFixed(3)),
    intentSetExactPct: pct(intentExact, n),
    termExactAllPct: pct(termExact, n),
    termExactWhenChangedPct: pct(withTermsExact, withTerms),
    reviewAgreePct: pct(reviewAgree, n),
    f1: Object.fromEntries(present.map((x) => [x, Number(f1(x).toFixed(3))])),
    readerMs: { p50: quantile(got.map((g) => g.ms), 0.5), p95: quantile(got.map((g) => g.ms), 0.95) },
    failed: got.filter((g) => g.failed).length,
  };
}

// ---------- run ----------

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  if (!process.env.ADAPTION_API_KEY || !process.env.SLATE_ADAPTION_EXAMPLES_DATASET) {
    throw new Error("Set ADAPTION_API_KEY and SLATE_ADAPTION_EXAMPLES_DATASET in .env.local (run scripts/index-replies.ts first).");
  }
  // Other jobs share the rate limit, so a 429 waits and retries.
  process.env.SLATE_AI_RETRIES ??= "8";
  const files = arg("file")?.split(",") ?? ["data/practice.jsonl", "data/practice-more.jsonl"];
  const n = Number(arg("sample") ?? 100);
  const k = Number(arg("k") ?? 3);
  const concurrency = Number(arg("concurrency") ?? 2);
  const maxDollars = Number(arg("max-dollars") ?? 0.8);
  const all: (Row & { scenario: string })[] = files.flatMap((f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
  const rows = shuffled(all, Number(arg("seed") ?? 1)).slice(0, n);

  const overBudget = () => adaptionUsage.dollars > maxDollars;
  const spent = () => Number(adaptionUsage.dollars.toFixed(4));

  // 1. One search per reply (up to four candidates), shared by both exclusion rules.
  let done = 0;
  const searchMs: number[] = [];
  const candidates = await pool(rows, concurrency, async (r) => {
    if (overBudget()) return { examples: [] as SimilarExample[], source: "none" as const };
    const t0 = performance.now();
    const found = await findSimilarReplies(r.message, 10);
    searchMs.push(performance.now() - t0);
    if (++done % 25 === 0) console.error(`${done} of ${rows.length} searched`);
    return found;
  });
  const searchDollars = spent();
  const pick = (i: number, scenario: boolean) => {
    const r = rows[i];
    const drop = excludeSelf({ id: r.id, message: r.message, scenario: scenario ? r.scenario : undefined });
    return candidates[i].examples.filter((e) => !drop(e)).slice(0, k);
  };
  const sets = {
    without: rows.map(() => [] as SimilarExample[]),
    withExamplesExcludingSelf: rows.map((_, i) => pick(i, false)),
    withExamplesExcludingScenario: rows.map((_, i) => pick(i, true)),
  };

  // 2. The reader, once per variant.
  const read = async (r: Row, examples: SimilarExample[]): Promise<Got> => {
    const ctx = contextFor(r);
    const block = examplesBlock(examples);
    const user = block ? `${userPrompt(ctx)}\n${block}` : userPrompt(ctx);
    const t0 = performance.now();
    let reading: RawReading;
    let failed = false;
    try {
      if (overBudget()) throw new Error("over budget");
      reading = fromModel(await adaptionJson(ModelReading, SYSTEM, user));
    } catch {
      failed = true;
      reading = { intents: [], edits: [], questions: [], suggestedNotes: [], reviewReasons: ["reader failed"] };
    }
    const ms = performance.now() - t0;
    const v = verifyReading(reading, ctx, 1);
    return { intents: v.intents, edits: v.edits, review: v.reviewReasons.length > 0, ms, failed };
  };

  const variants: Record<string, unknown> = {};
  for (const [name, exs] of Object.entries(sets)) {
    const before = adaptionUsage.dollars;
    done = 0;
    const got = await pool(rows.map((r, i) => [r, exs[i]] as const), concurrency, async ([r, e]) => {
      const g = await read(r, e);
      if (++done % 25 === 0) console.error(`${name}: ${done} of ${rows.length} read`);
      return g;
    });
    variants[name] = {
      ...score(rows, got),
      repliesWithExamples: exs.filter((e) => e.length).length,
      avgExamples: Number((exs.reduce((s, e) => s + e.length, 0) / rows.length).toFixed(2)),
      readerDollars: Number((adaptionUsage.dollars - before).toFixed(4)),
    };
    console.error(`${name} done; spent USD ${spent()} so far.`);
  }

  const report = {
    sample: rows.length,
    seed: Number(arg("seed") ?? 1),
    k,
    readerModel: adaptionModel(),
    searchModel: searchModel(),
    searchMode: process.env.SLATE_ADAPTION_SEARCH_MODE || "vector",
    search: {
      repliesWithCandidates: candidates.filter((c) => c.examples.length).length,
      avgCandidates: Number((candidates.reduce((s, c) => s + c.examples.length, 0) / rows.length).toFixed(2)),
      ms: { p50: quantile(searchMs, 0.5), p95: quantile(searchMs, 0.95) },
      dollars: searchDollars,
      dollarsPerSearch: rows.length ? Number((searchDollars / rows.length).toFixed(5)) : null,
    },
    variants,
    totalDollars: spent(),
    stoppedAtBudget: overBudget(),
  };
  console.log(JSON.stringify(report, null, 2));
  const out = arg("out");
  if (out) writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
