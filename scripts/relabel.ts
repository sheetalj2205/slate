/**
 * Labels replies with a model reader, in the practice-file format, so new
 * replies (for example Adaption-expanded ones) can be used for training.
 *
 *   npm run relabel -- --in new.jsonl --out labelled.jsonl [--reader adaption] [--limit N]
 *
 * Rows already in --out are skipped, so a stopped run can be resumed.
 * Each output row keeps the reading's source and review reasons, so rows the
 * model was unsure about can be left out of training.
 */
import "./env";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { interpretReply } from "@/server/ai/replyReader";
import type { ModelReader } from "@/server/ai/provider";
import { adaptionUsage } from "@/server/ai/adaption";
import { contextFor, pool, type Row } from "./practice";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const inFile = arg("in"), outFile = arg("out");
  if (!inFile || !outFile) throw new Error("Give --in and --out.");
  const reader = (arg("reader") ?? "adaption") as ModelReader;
  process.env.SLATE_AI_RETRIES ??= "6";
  const done = new Set(existsSync(outFile) ? readFileSync(outFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).id as string) : []);
  let rows = readFileSync(inFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Row).filter((r) => !done.has(r.id));
  rows = rows.slice(0, Number(arg("limit") ?? rows.length));
  console.error(`${done.size} already labelled, ${rows.length} to go, reader ${reader}`);

  let n = 0, fellBack = 0;
  await pool(rows, Number(arg("concurrency") ?? 2), async (r) => {
    const got = await interpretReply(contextFor(r), 1, { reader });
    if (got.source !== reader) fellBack++;
    const answer = {
      intents: got.intents,
      edits: got.edits,
      questions: got.questions,
      suggestedNotes: got.suggestedNotes,
      needsReview: got.reviewReasons.length > 0,
    };
    appendFileSync(outFile, JSON.stringify({ ...r, answer, source: got.source, reviewReasons: got.reviewReasons }) + "\n");
    if (++n % 100 === 0) console.error(`${n} of ${rows.length} | fell back ${fellBack} | USD ${adaptionUsage.dollars.toFixed(4)}`);
  });
  console.error(`Done: ${n} labelled, ${fellBack} fell back to rules, USD ${adaptionUsage.dollars.toFixed(4)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
