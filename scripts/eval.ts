/**
 * Scores a reply reader against labelled replies.
 *
 *   npm run eval                                  rules reader, both practice files
 *   npm run eval -- --reader adaption --limit 100 Adaption's hosted model (needs ADAPTION_API_KEY)
 *   npm run eval -- --reader gemini --limit 100   Gemini on the first 100 (free tier, needs GEMINI_API_KEY)
 *   npm run eval -- --reader claude --limit 100   Claude on the first 100 (costs money)
 *   --skip N --sample M   skip the first N rows, then score M picked at random (same pick every time)
 *   --concurrency N   requests at once (default 2 for Gemini's free tier, 8 for Claude)
 *   npm run eval -- --file data/practice.jsonl --misses /tmp/misses.jsonl
 *
 * Reports macro F1 over intents, recall per intent, exact term match, review
 * rate, false yeses and speed. Uses the same reader code as the app.
 */
import "./env";
import { readFileSync, writeFileSync } from "node:fs";
import type { Intent, Terms, TermEdit } from "@/contracts";
import { interpretReply, type ReplyContext } from "@/server/ai/replyReader";
import { REUSE_FEE_CENTS } from "@/db/northline";
import { GEMINI_PRICES, geminiModel, geminiUsage } from "@/server/ai/gemini";
import { adaptionModel, adaptionUsage } from "@/server/ai/adaption";

type Row = {
  id: string;
  scenario: string;
  channel: string;
  message: string;
  offer: {
    brand: string;
    deliverable: string;
    feeCents: number;
    postDate: string;
    reuseDays: number;
    reuseChannels: string[];
    adsAllowed: boolean;
    exclusivity: string;
    revisions: number;
    alreadySaidYes: boolean;
  };
  answer: { intents: Intent[]; edits: TermEdit[]; questions: unknown[]; suggestedNotes: unknown[]; needsReview: boolean };
};

const INTENTS: Intent[] = ["interested", "counter", "question", "rights_limit", "ambiguous", "decline", "opt_out", "withdrawal"];
/** Reading a no or an unclear reply as a yes is the mistake that costs most. */
const NOT_A_YES: Intent[] = ["decline", "withdrawal", "opt_out", "ambiguous"];

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function contextFor(r: Row): ReplyContext {
  const o = r.offer;
  const terms: Terms = {
    currency: "USD",
    lineItems: [
      { label: "Post", amountCents: o.feeCents - REUSE_FEE_CENTS },
      { label: "Reuse", amountCents: REUSE_FEE_CENTS },
    ],
    deliverable: o.deliverable,
    postDate: o.postDate,
    revisions: o.revisions,
    reuse: { channels: o.reuseChannels, territory: "US", startDate: o.postDate, days: o.reuseDays },
    adsAllowed: o.adsAllowed,
    exclusivity: o.exclusivity,
    approver: null,
    editsAllowed: null,
    disclosure: null,
    cancellation: null,
    paymentTrigger: null,
  };
  return {
    messageId: r.id,
    offerId: r.id,
    offerVersion: 1,
    text: r.message,
    channel: r.channel,
    terms,
    feeCents: o.feeCents,
    brandName: o.brand.split(",")[0].trim(),
    alreadySaidYes: o.alreadySaidYes,
  };
}

const norm = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x).toLowerCase()).sort().join("|") : String(v).toLowerCase().trim());
const termKey = (edits: { field: string; value: unknown }[]) => edits.map((e) => `${e.field}=${norm(e.value)}`).sort().join("; ");
const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : "n/a");

async function pool<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

function adaptionCost() {
  const { calls, inputTokens, outputTokens, dollars } = adaptionUsage;
  const usd = (n: number, digits: number) => "USD " + n.toFixed(digits);
  return { model: adaptionModel(), calls, inputTokens, outputTokens, dollars: usd(dollars, 4), perReply: calls ? usd(dollars / calls, 5) : undefined };
}

function geminiCost() {
  const price = GEMINI_PRICES[geminiModel()];
  const dollars = price ? (geminiUsage.inputTokens * price[0] + geminiUsage.outputTokens * price[1]) / 1e6 : null;
  const usd = (n: number, digits: number) => "USD " + n.toFixed(digits);
  return {
    model: geminiModel(),
    ...geminiUsage,
    dollars: dollars == null ? "unknown price for this model" : usd(dollars, 4),
    perReply: dollars == null || !geminiUsage.calls ? undefined : usd(dollars / geminiUsage.calls, 5),
  };
}

/** A repeatable shuffle (mulberry32), so a sample can be scored again by another reader. */
function shuffled<T>(items: T[], seed: number): T[] {
  let t = seed >>> 0;
  const rand = () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

async function main() {
  const reader = (arg("reader") ?? "rules") as "rules" | "claude" | "adaption" | "gemini";
  if (!["rules", "claude", "adaption", "gemini"].includes(reader)) throw new Error(`Unknown reader "${reader}". Use rules, adaption, gemini or claude.`);
  if (reader === "gemini" && !process.env.GEMINI_API_KEY) throw new Error("Set GEMINI_API_KEY in .env.local first.");
  if (reader === "adaption" && !process.env.ADAPTION_API_KEY) throw new Error("Set ADAPTION_API_KEY in .env.local first.");
  // The free tier limits requests per minute, so a rate-limited call waits and retries.
  process.env.SLATE_AI_RETRIES ??= reader === "rules" || reader === "claude" ? "2" : "6";
  const concurrency = Number(arg("concurrency") ?? ({ rules: 1, gemini: 2, adaption: 2, claude: 8 } as const)[reader]);
  const files = arg("file")?.split(",") ?? ["data/practice.jsonl", "data/practice-more.jsonl"];
  const limit = Number(arg("limit") ?? Infinity);
  let rows: Row[] = files.flatMap((f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Row));
  // --skip N drops the first N rows (already scored); --sample N then picks N at random, the same N every time.
  rows = rows.slice(Number(arg("skip") ?? 0));
  const sample = arg("sample");
  if (sample) rows = shuffled(rows, Number(arg("seed") ?? 1)).slice(0, Number(sample));
  rows = rows.slice(0, limit);

  let done = 0;
  const results = await pool(rows, concurrency, async (r) => {
    const t0 = performance.now();
    const got = await interpretReply(contextFor(r), 1, { reader });
    if (reader !== "rules" && ++done % 25 === 0) console.error(`${done} of ${rows.length} read`);
    return { r, got, ms: performance.now() - t0 };
  });

  const tp: Record<string, number> = {}, fp: Record<string, number> = {}, fn: Record<string, number> = {};
  let intentExact = 0, termExact = 0, withTerms = 0, withTermsExact = 0, reviewAgree = 0, reviewPred = 0, reviewTrue = 0, reviewCaught = 0;
  let falseYes = 0, notYes = 0, fellBack = 0;
  const misses: object[] = [];
  for (const { r, got } of results) {
    const want = new Set(r.answer.intents), have = new Set(got.intents);
    for (const i of INTENTS) {
      if (want.has(i) && have.has(i)) tp[i] = (tp[i] ?? 0) + 1;
      else if (have.has(i)) fp[i] = (fp[i] ?? 0) + 1;
      else if (want.has(i)) fn[i] = (fn[i] ?? 0) + 1;
    }
    const intentsOk = want.size === have.size && [...want].every((i) => have.has(i));
    const termsOk = termKey(r.answer.edits) === termKey(got.edits);
    const review = got.reviewReasons.length > 0;
    if (intentsOk) intentExact++;
    if (termsOk) termExact++;
    if (r.answer.edits.length) {
      withTerms++;
      if (termsOk) withTermsExact++;
    }
    if (review === r.answer.needsReview) reviewAgree++;
    if (review) reviewPred++;
    if (r.answer.needsReview) {
      reviewTrue++;
      if (review) reviewCaught++;
    }
    if (r.answer.intents.some((i) => NOT_A_YES.includes(i))) {
      notYes++;
      if (have.has("interested") && !review) falseYes++;
    }
    if (reader !== "rules" && got.source !== reader) fellBack++;
    if (!intentsOk || !termsOk || review !== r.answer.needsReview) {
      misses.push({
        id: r.id,
        message: r.message,
        alreadySaidYes: r.offer.alreadySaidYes,
        want: { intents: r.answer.intents, terms: termKey(r.answer.edits), review: r.answer.needsReview },
        got: { intents: got.intents, terms: termKey(got.edits), review: got.reviewReasons },
      });
    }
  }

  const n = results.length;
  const f1 = (i: Intent) => {
    const p = tp[i] ?? 0;
    return p ? (2 * p) / (2 * p + (fp[i] ?? 0) + (fn[i] ?? 0)) : 0;
  };
  const present = INTENTS.filter((i) => (tp[i] ?? 0) + (fn[i] ?? 0) > 0);
  const macroF1 = present.reduce((s, i) => s + f1(i), 0) / present.length;
  const ms = results.map((x) => x.ms).sort((a, b) => a - b);
  const q = (p: number) => ms[Math.min(ms.length - 1, Math.floor(p * ms.length))];

  const report = {
    reader,
    files,
    messages: n,
    macroF1: Number(macroF1.toFixed(3)),
    intentSetExact: pct(intentExact, n),
    recall: Object.fromEntries(present.map((i) => [i, pct(tp[i] ?? 0, (tp[i] ?? 0) + (fn[i] ?? 0))])),
    f1: Object.fromEntries(present.map((i) => [i, Number(f1(i).toFixed(3))])),
    termExactAll: pct(termExact, n),
    termExactWhenChanged: pct(withTermsExact, withTerms),
    reviewRate: { reader: pct(reviewPred, n), labels: pct(reviewTrue, n), agree: pct(reviewAgree, n), caught: pct(reviewCaught, reviewTrue) },
    falseYes: `${falseYes} of ${notYes}`,
    fellBackToRules: reader === "rules" ? undefined : fellBack,
    speedMs: { p50: Math.round(q(0.5)), p95: Math.round(q(0.95)) },
    cost: reader === "gemini" ? geminiCost() : reader === "adaption" ? adaptionCost() : undefined,
  };
  console.log(JSON.stringify(report, null, 2));
  const out = arg("out");
  if (out) writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
  const missFile = arg("misses");
  if (missFile) writeFileSync(missFile, misses.map((m) => JSON.stringify(m)).join("\n") + "\n");
  console.error(`${misses.length} of ${n} messages had a miss${missFile ? `; written to ${missFile}` : ""}.`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
