/**
 * Makes the labelled practice replies searchable in Adaption, so the reader
 * and the manager can look up how similar replies were labelled.
 *
 *   npx tsx scripts/index-replies.ts [--in a.jsonl,b.jsonl] [--name slate-reply-examples-v2] [--columns text,label] [--wait-minutes 20]
 *
 * Writes one row per reply to data/private/<name>.jsonl (a "text" column with
 * the reply, a short offer summary and the example id, and the label as JSON
 * in "label"), uploads it as a raw dataset, builds the retrieval index and
 * waits until it can be searched. Prints the dataset id to put in .env.local
 * as SLATE_ADAPTION_EXAMPLES_DATASET.
 *
 * Adaption stores a raw upload's prompt column as original_prompt and the
 * completion as original_completion, and a search result carries only the
 * indexed columns. So both are indexed by default: the label has to come
 * back in the result for similarReplies.ts to use it.
 *
 * Running it again with the same rows and columns reuses the dataset recorded
 * in data/private/<name>.state.json; Adaption also returns the existing index
 * when the same columns are indexed again.
 */
import "./env";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { exampleRowFor, type ExampleRow } from "@/server/ai/similarReplies";
import type { Row } from "./practice";

const API = "https://api.prod.adaptionlabs.ai/api/v1";
/** Our column names as Adaption stores a raw upload: the prompt and completion columns get an original_ prefix. */
const STORED: Record<string, string> = { text: "original_prompt", label: "original_completion" };

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const key = process.env.ADAPTION_API_KEY;
  if (!key) throw new Error("Set ADAPTION_API_KEY in .env.local first.");
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${key}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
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
  if (!res.ok) throw new Error(`Adaption ${init.method ?? "GET"} ${path} returned ${res.status}: ${JSON.stringify(data).slice(0, 500)}`);
  return data as T;
}

type DatasetStatus = { dataset_id: string; status: string; row_count?: number; error_data?: { message?: string } | null };
type RetrievalIndex = { dataset_id: string; status: "pending" | "running" | "succeeded" | "failed"; error?: string };
type State = { datasetId: string; sha256: string; rows: number; name: string; columns: string[] };

const readJsonl = <T>(file: string): T[] =>
  readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as T);

async function waitForDataset(id: string, deadline: number): Promise<DatasetStatus> {
  let last = "";
  for (;;) {
    const s = await api<DatasetStatus>(`/datasets/${id}/status`);
    if (s.status !== last) console.error(`dataset: ${s.status}`);
    last = s.status;
    if (s.status === "failed") throw new Error(`Dataset ${id} failed: ${s.error_data?.message ?? "no details"}`);
    if (s.status === "succeeded" || s.status === "awaiting_input") return s;
    if (Date.now() > deadline) throw new Error(`Dataset ${id} is still ${s.status}. Run this again later.`);
    await sleep(5000);
  }
}

async function upload(file: string, name: string, bytes: Buffer, sha256: string): Promise<string> {
  const created = await api<{ dataset_id: string; upload_instructions?: { url: string; method?: string; s3_key?: string } }>("/datasets", {
    method: "POST",
    // Raw mode keeps the rows as written; "label" rides along as the completion.
    body: { source: { name, file_format: "jsonl", processing_mode: "raw", column_mapping: { prompt: "text", completion: "label" } } },
  });
  const up = created.upload_instructions;
  if (!up?.url) throw new Error(`Adaption made dataset ${created.dataset_id} but gave no upload URL.`);
  console.error(`Dataset ${created.dataset_id} created; sending ${file}.`);
  const put = await fetch(up.url, { method: up.method ?? "PUT", body: new Uint8Array(bytes), signal: AbortSignal.timeout(300_000) });
  if (!put.ok) throw new Error(`File upload for dataset ${created.dataset_id} returned ${put.status}.`);
  await api(`/datasets/${created.dataset_id}/upload/complete`, {
    method: "POST",
    body: { s3_key: up.s3_key, name, file_format: "jsonl", file_size_bytes: bytes.length, sha256 },
  });
  return created.dataset_id;
}

async function main() {
  const files = (arg("in") ?? "data/practice.jsonl,data/practice-more.jsonl").split(",").map((f) => f.trim()).filter(Boolean);
  const name = arg("name") ?? "slate-reply-examples-v2";
  const OUT = `data/private/${name}.jsonl`;
  const STATE = `data/private/${name}.state.json`;
  const TEXT_COLUMNS = (arg("columns") ?? "text,label").split(",").map((c) => {
    const stored = STORED[c.trim()];
    if (!stored) throw new Error(`--columns takes text and/or label, not "${c}".`);
    return stored;
  });
  const deadline = Date.now() + Number(arg("wait-minutes") ?? 20) * 60_000;

  const rows: ExampleRow[] = files.flatMap((f) => readJsonl<Row>(f)).map(exampleRowFor);
  mkdirSync(dirname(OUT), { recursive: true });
  const content = rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
  writeFileSync(OUT, content);
  const bytes = Buffer.from(content);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  console.error(`${rows.length} rows written to ${OUT}.`);

  // Reuse the dataset made from the same rows last time, if Adaption still has it.
  let datasetId: string | undefined;
  if (existsSync(STATE)) {
    const prev = JSON.parse(readFileSync(STATE, "utf8")) as State;
    if (prev.sha256 === sha256 && String(prev.columns) === String(TEXT_COLUMNS)) {
      try {
        const s = await api<DatasetStatus>(`/datasets/${prev.datasetId}/status`);
        if (s.status !== "failed") datasetId = prev.datasetId;
        console.error(`Reusing dataset ${prev.datasetId} (${s.status}).`);
      } catch {
        console.error(`Dataset ${prev.datasetId} from last time is gone; uploading again.`);
      }
    }
  }
  if (!datasetId) {
    datasetId = await upload(OUT, name, bytes, sha256);
    writeFileSync(STATE, JSON.stringify({ datasetId, sha256, rows: rows.length, name, columns: TEXT_COLUMNS } satisfies State, null, 2) + "\n");
  }
  const ds = await waitForDataset(datasetId, deadline);

  // Same columns return the existing index; a failed one is rebuilt by posting again.
  let idx = await api<RetrievalIndex>(`/datasets/${datasetId}/retrieval-index`, { method: "POST", body: { text_columns: TEXT_COLUMNS } });
  let last = "";
  for (;;) {
    if (idx.status !== last) console.error(`index: ${idx.status}`);
    last = idx.status;
    if (idx.status === "succeeded") break;
    if (idx.status === "failed") throw new Error(`Indexing dataset ${datasetId} failed: ${idx.error ?? "no details"}. Run this again to rebuild it.`);
    if (Date.now() > deadline) throw new Error(`The index on ${datasetId} is still ${idx.status}. Run this again later.`);
    await sleep(5000);
    idx = await api<RetrievalIndex>(`/datasets/${datasetId}/retrieval-index`);
  }
  console.log(JSON.stringify({ dataset_id: datasetId, rows: rows.length, row_count: ds.row_count, index: idx.status, text_columns: TEXT_COLUMNS }, null, 2));
  console.error(`Add to .env.local:\nSLATE_ADAPTION_EXAMPLES_DATASET=${datasetId}`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
