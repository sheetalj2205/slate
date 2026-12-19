/**
 * Fine-tunes our own reply reader with Adaption's AutoScientist.
 *
 *   npx tsx scripts/train.ts prepare --in a.jsonl,b.jsonl --out train.jsonl [--holdout 200] [--seed 1]
 *   npx tsx scripts/train.ts upload --file train.jsonl --name slate-replies-v1
 *   npx tsx scripts/train.ts start --dataset <id> --model Qwen/Qwen3.5-9B --iterations 1 [--yes]
 *   npx tsx scripts/train.ts status [--run <id>]
 *   npx tsx scripts/train.ts download --run <id> --out dir
 *
 * prepare turns practice-format rows into prompt/completion pairs. The prompt
 * is what the live reader sends (instructions, then the offer and reply), and
 * the completion is the JSON the reader expects back, so a trained model can
 * be dropped in as a reader. start spends credits and only sends with --yes.
 */
import "./env";
import { createHash } from "node:crypto";
import { createWriteStream, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import type { Intent, TermEdit } from "@/contracts";
import { hasConfusableNumbers } from "@/lib/money";
import { SYSTEM, userPrompt } from "@/server/ai/replyReader";
import { contextFor, type Row } from "./practice";

const API = "https://api.prod.adaptionlabs.ai/api/v1";

/** A practice row, plus what scripts/relabel.ts adds to machine-labelled rows. */
export type LabelledRow = Row & { source?: string; reviewReasons?: string[] };

type Quoted = { text: string; quote: string };

/** The reader's ModelReading shape (see replyReader.ts): every edit value is a string. */
export type ModelReadingJson = {
  intents: Intent[];
  edits: { field: TermEdit["field"]; value: string; quote: string }[];
  questions: Quoted[];
  suggestedNotes: Quoted[];
  uncertain: boolean;
  uncertaintyReason: string;
};

export type TrainingExample = { prompt: string; completion: string };

/** Typed edit values back to the strings the reader's model writes ("480000", "true", "Instagram, TikTok"). */
export function editValueString(value: TermEdit["value"]): string {
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

/** Human labels carry no reason, so give the one the reader would need to explain itself. */
function reasonFor(row: LabelledRow): string {
  if (row.reviewReasons?.length) return row.reviewReasons.join(" ");
  if (row.answer.intents.includes("ambiguous")) return "The reply could mean yes or no.";
  if (row.channel === "voice" && hasConfusableNumbers(row.message)) return "The voice transcript mixes up similar numbers, so the amount is unclear.";
  return "The meaning, an amount or a date is unclear.";
}

const quoted = (items: unknown[]): Quoted[] =>
  items.map((x) => {
    const q = x as Partial<Quoted>;
    return { text: String(q.text ?? ""), quote: String(q.quote ?? "") };
  });

/** A practice answer in the reader's output shape. */
export function toModelReading(row: LabelledRow): ModelReadingJson {
  const a = row.answer;
  return {
    intents: [...a.intents],
    edits: a.edits.map((e) => ({ field: e.field, value: editValueString(e.value), quote: e.quote })),
    questions: quoted(a.questions),
    suggestedNotes: quoted(a.suggestedNotes),
    uncertain: a.needsReview,
    uncertaintyReason: a.needsReview ? reasonFor(row) : "",
  };
}

/** The exact text the live reader sends: its instructions, then the offer and reply. */
export const promptFor = (row: LabelledRow) => `${SYSTEM}\n\n${userPrompt(contextFor(row))}`;

/** One training pair per reply. */
export function toTrainingExample(row: LabelledRow): TrainingExample {
  return { prompt: promptFor(row), completion: JSON.stringify(toModelReading(row)) };
}

/** Human labels have no source; anything relabel.ts wrote names the model (or "rules"). */
export const isMachineLabel = (row: LabelledRow) => !!row.source && row.source !== "human";

/** A repeatable shuffle (mulberry32), so the same holdout comes out every time. */
export function shuffled<T>(items: T[], seed: number): T[] {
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

const messageKey = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export type Prepared = {
  train: LabelledRow[];
  holdout: LabelledRow[];
  skippedUnsure: number;
  duplicates: number;
};

/**
 * Drops machine labels the model was unsure about, dedupes by message (a
 * human label wins over a machine one), then sets aside a seeded random
 * holdout, taken from human labels when there are enough.
 */
export function prepareRows(rows: LabelledRow[], opts: { holdout: number; seed: number }): Prepared {
  let skippedUnsure = 0, duplicates = 0;
  const byMessage = new Map<string, LabelledRow>();
  for (const r of rows) {
    if (isMachineLabel(r) && r.answer.needsReview) {
      skippedUnsure++;
      continue;
    }
    const key = messageKey(r.message);
    const seen = byMessage.get(key);
    if (seen) {
      duplicates++;
      if (isMachineLabel(seen) && !isMachineLabel(r)) byMessage.set(key, r);
      continue;
    }
    byMessage.set(key, r);
  }
  const kept = [...byMessage.values()];
  const human = kept.filter((r) => !isMachineLabel(r));
  const pickFrom = human.length >= opts.holdout ? human : kept;
  const holdout = shuffled(pickFrom, opts.seed).slice(0, opts.holdout);
  const held = new Set(holdout);
  return { train: kept.filter((r) => !held.has(r)), holdout, skippedUnsure, duplicates };
}

export function intentCounts(rows: LabelledRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    if (!r.answer.intents.length) out["(note only)"] = (out["(note only)"] ?? 0) + 1;
    for (const i of r.answer.intents) out[i] = (out[i] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1]));
}

// ---------- command line ----------

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

function need(name: string): string {
  const v = arg(name);
  if (!v || v.startsWith("--")) throw new Error(`Give --${name}.`);
  return v;
}

const readJsonl = <T>(file: string): T[] =>
  readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l, i) => {
      try {
        return JSON.parse(l) as T;
      } catch {
        throw new Error(`${file} line ${i + 1} is not valid JSON.`);
      }
    });

const writeJsonl = (file: string, rows: unknown[]) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
};

function prepare() {
  const files = need("in").split(",").map((f) => f.trim()).filter(Boolean);
  const out = need("out");
  const holdoutN = Number(arg("holdout") ?? 200);
  const seed = Number(arg("seed") ?? 1);
  if (!Number.isInteger(holdoutN) || holdoutN < 0) throw new Error("--holdout must be a whole number.");
  const rows = files.flatMap((f) => readJsonl<LabelledRow>(f));
  const p = prepareRows(rows, { holdout: holdoutN, seed });
  const holdoutFile = arg("holdout-out") ?? join(dirname(out), `${basename(out, extname(out))}.holdout.jsonl`);
  writeJsonl(out, p.train.map(toTrainingExample));
  // Kept in the practice format so `npm run eval -- --file <holdout>` can score any reader on it.
  writeJsonl(holdoutFile, p.holdout);
  const machine = p.train.filter(isMachineLabel).length;
  console.log(
    JSON.stringify(
      {
        read: rows.length,
        skippedUnsureMachineLabels: p.skippedUnsure,
        duplicateMessages: p.duplicates,
        train: { rows: p.train.length, human: p.train.length - machine, machine, file: out },
        holdout: { rows: p.holdout.length, file: holdoutFile },
        trainIntents: intentCounts(p.train),
        trainNeedsReview: p.train.filter((r) => r.answer.needsReview).length,
      },
      null,
      2,
    ),
  );
}

// ---------- Adaption API ----------

function apiKey(): string {
  const key = process.env.ADAPTION_API_KEY;
  if (!key) throw new Error("Set ADAPTION_API_KEY in .env.local first.");
  return key;
}

async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${apiKey()}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  let data: unknown = text;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    /* not JSON: keep the text for the error message */
  }
  if (!res.ok) {
    const d = data as { error?: { message?: string } | string; detail?: unknown; message?: string };
    const detail = typeof d === "string" ? d : (typeof d.error === "string" ? d.error : d.error?.message) ?? d.message ?? JSON.stringify(d.detail ?? d);
    throw new Error(`Adaption ${init.method ?? "GET"} ${path} returned ${res.status}: ${String(detail).slice(0, 500)}`);
  }
  return data as T;
}

type DatasetStatus = {
  dataset_id: string;
  status: string;
  row_count?: number;
  progress?: { percent?: number } | null;
  error_data?: { message?: string; code?: string } | null;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fails fast on a file that is not prompt/completion JSONL, before anything is created. */
function checkTrainingFile(file: string): number {
  const rows = readJsonl<Partial<TrainingExample>>(file);
  rows.forEach((r, i) => {
    if (typeof r.prompt !== "string" || typeof r.completion !== "string") throw new Error(`${file} row ${i + 1} needs string prompt and completion fields. Run prepare first.`);
    try {
      JSON.parse(r.completion);
    } catch {
      throw new Error(`${file} row ${i + 1}: completion is not JSON.`);
    }
  });
  if (!rows.length) throw new Error(`${file} has no rows.`);
  return rows.length;
}

async function upload() {
  const file = need("file");
  const name = need("name");
  const rows = checkTrainingFile(file);
  const bytes = readFileSync(file);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  console.error(`Uploading ${rows} rows (${bytes.length} bytes) from ${file} in raw mode, so the labels stay as they are.`);

  // Raw mode keeps our rows as written; adapt mode (the default) would rewrite them.
  const created = await api<{ dataset_id: string; status: string; upload_instructions?: { url: string; method?: string; s3_key?: string } }>("/datasets", {
    method: "POST",
    body: {
      source: {
        name,
        file_format: "jsonl",
        processing_mode: "raw",
        column_mapping: { prompt: "prompt", completion: "completion" },
      },
    },
  });
  const up = created.upload_instructions;
  if (!up?.url) throw new Error(`Adaption made dataset ${created.dataset_id} but gave no upload URL.`);
  console.error(`Dataset ${created.dataset_id} created; sending the file.`);

  const put = await fetch(up.url, { method: up.method ?? "PUT", body: bytes, signal: AbortSignal.timeout(300_000) });
  if (!put.ok) throw new Error(`File upload for dataset ${created.dataset_id} returned ${put.status}: ${(await put.text()).slice(0, 300)}`);

  await api(`/datasets/${created.dataset_id}/upload/complete`, {
    method: "POST",
    body: { s3_key: up.s3_key, name, file_format: "jsonl", file_size_bytes: bytes.length, sha256 },
  });

  const deadline = Date.now() + Number(arg("wait-minutes") ?? 15) * 60_000;
  let last = "";
  for (;;) {
    const s = await api<DatasetStatus>(`/datasets/${created.dataset_id}/status`);
    const line = `${s.status}${s.progress?.percent != null ? ` ${s.progress.percent}%` : ""}`;
    if (line !== last) console.error(`status: ${line}`);
    last = line;
    if (s.status === "failed") throw new Error(`Dataset ${created.dataset_id} failed: ${s.error_data?.message ?? "no details"}${s.error_data?.code ? ` (${s.error_data.code})` : ""}`);
    if (s.status === "succeeded" || s.status === "awaiting_input") {
      console.log(JSON.stringify({ dataset_id: created.dataset_id, status: s.status, row_count: s.row_count, rows_sent: rows }, null, 2));
      if (s.status === "awaiting_input") throw new Error("Adaption is waiting for input on this dataset, which raw mode should not need. Check it in the Adaption app.");
      if (s.row_count != null && s.row_count !== rows) console.error(`Note: Adaption counted ${s.row_count} rows, but the file has ${rows}.`);
      return;
    }
    if (Date.now() > deadline) {
      console.log(JSON.stringify({ dataset_id: created.dataset_id, status: s.status, row_count: s.row_count }, null, 2));
      throw new Error(`Dataset ${created.dataset_id} is still ${s.status}. Check again later with GET /datasets/${created.dataset_id}/status.`);
    }
    await sleep(5000);
  }
}

type TrainableModel = { id: string; display_name?: string; methods?: string[]; training_types?: string[] };

type Run = {
  id: string;
  dataset_id?: string;
  model?: string;
  status: string;
  created_at?: string;
  completed_at?: string | null;
  iterations_completed?: number;
  max_iterations?: number;
  target_win_rate?: number;
  best_win_rate?: number | null;
  download_available?: boolean;
  error?: unknown;
};

async function start() {
  const dataset = need("dataset");
  const model = arg("model") ?? "Qwen/Qwen3.5-9B";
  const iterations = Number(arg("iterations") ?? 1);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > 5) throw new Error("--iterations must be 1 to 5.");

  const { models } = await api<{ models: TrainableModel[] }>("/autoscientist/models");
  const m = models.find((x) => x.id === model);
  if (!m) throw new Error(`Adaption does not train "${model}". Models: ${models.map((x) => x.id).join(", ")}`);
  if (m.methods && !m.methods.includes("sft")) throw new Error(`${model} does not support supervised fine-tuning (methods: ${m.methods.join(", ")}).`);

  const ds = await api<DatasetStatus>(`/datasets/${dataset}/status`);
  if (ds.status !== "succeeded") throw new Error(`Dataset ${dataset} is ${ds.status}, not ready to train on.`);

  const body: Record<string, unknown> = {
    dataset_id: dataset,
    model,
    training_method: "instruction",
    max_iterations: iterations,
    // The same key for the same request, so running this twice does not start two runs.
    idempotency_key: `slate-${createHash("sha256").update(`${dataset}|${model}|${iterations}`).digest("hex").slice(0, 24)}`,
  };
  // A raw upload comes back as original_prompt / original_completion, so the
  // mapping can be the upload's names ("plain"), those ("original"), or left
  // for Adaption to infer ("none").
  const mapping = arg("mapping") ?? "plain";
  if (mapping === "plain") body.column_mapping = { prompt: "prompt", completion: "completion" };
  else if (mapping === "original") body.column_mapping = { prompt: "original_prompt", completion: "original_completion" };
  else if (mapping !== "none") throw new Error("--mapping must be plain, original or none.");
  const dataFormat = arg("data-format");
  if (dataFormat) body.data_format = dataFormat;

  console.log(JSON.stringify({ model: { id: m.id, methods: m.methods, training_types: m.training_types }, dataset: { id: dataset, rows: ds.row_count }, body }, null, 2));
  if (!flag("yes")) {
    console.error("Not sent. This spends Adaption credits and Adaption gives no price or time estimate. Add --yes to start the run.");
    return;
  }
  const run = await api<Run>("/autoscientist", { method: "POST", body });
  console.log(JSON.stringify(summary(run), null, 2));
  console.error(`Started. Watch it with: npx tsx scripts/train.ts status --run ${run.id}`);
}

const summary = (r: Run) => ({
  id: r.id,
  status: r.status,
  model: r.model,
  dataset_id: r.dataset_id,
  iterations: `${r.iterations_completed ?? 0}/${r.max_iterations ?? "?"}`,
  best_win_rate: r.best_win_rate ?? null,
  target_win_rate: r.target_win_rate,
  download_available: r.download_available ?? false,
  created_at: r.created_at,
  completed_at: r.completed_at ?? null,
  error: r.error ?? null,
});

async function status() {
  const run = arg("run");
  if (run) {
    console.log(JSON.stringify(summary(await api<Run>(`/autoscientist/${encodeURIComponent(run)}`)), null, 2));
    return;
  }
  const { runs } = await api<{ runs: Run[] }>("/autoscientist");
  if (!runs.length) console.error("No AutoScientist runs yet.");
  console.log(JSON.stringify(runs.map(summary), null, 2));
}

async function download() {
  const run = need("run");
  const outDir = need("out");
  const info = await api<Run>(`/autoscientist/${encodeURIComponent(run)}`);
  if (!info.download_available) throw new Error(`Run ${run} has nothing to download yet (status ${info.status}).`);

  let res = await fetch(`${API}/autoscientist/${encodeURIComponent(run)}/download`, { headers: { Authorization: `Bearer ${apiKey()}` } });
  if (!res.ok) throw new Error(`Download for run ${run} returned ${res.status}: ${(await res.text()).slice(0, 300)}`);
  // The response is not documented: follow a JSON link if that is what comes back.
  if (res.headers.get("content-type")?.includes("application/json")) {
    const j = (await res.json()) as { url?: string; download_url?: string };
    const link = j.url ?? j.download_url;
    if (!link) throw new Error(`Download for run ${run} returned JSON with no link: ${JSON.stringify(j).slice(0, 300)}`);
    res = await fetch(link);
    if (!res.ok) throw new Error(`Download link for run ${run} returned ${res.status}.`);
  }
  if (!res.body) throw new Error(`Download for run ${run} was empty.`);
  const named = /filename="?([^";]+)"?/.exec(res.headers.get("content-disposition") ?? "")?.[1];
  const file = join(outDir, basename(named ?? `${run}.tar`));
  mkdirSync(outDir, { recursive: true });
  await pipeline(Readable.fromWeb(res.body as unknown as WebReadableStream), createWriteStream(file));
  const size = statSync(file).size;
  console.log(JSON.stringify({ file, bytes: size, megabytes: Number((size / 1e6).toFixed(1)) }, null, 2));
}

const COMMANDS: Record<string, () => unknown> = { prepare, upload, start, status, download };

async function main() {
  const cmd = process.argv[2];
  const run = cmd && COMMANDS[cmd];
  if (!run) throw new Error(`Usage: npx tsx scripts/train.ts <${Object.keys(COMMANDS).join("|")}> [options]. See the top of scripts/train.ts.`);
  await run();
}

// Run only from the command line, so tests can import the mapping.
if (process.argv[1]?.endsWith("train.ts")) {
  main().then(
    () => process.exit(0),
    (e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    },
  );
}
