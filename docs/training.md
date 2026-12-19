# Training our own reply reader

Next action: run `prepare` on the labelled files and check the intent counts it prints.

We fine-tune Qwen/Qwen3.5-9B (LoRA, supervised) on Adaption's AutoScientist, using the replies we have labelled. Everything goes through `scripts/train.ts`.

## Steps

1. **Prepare.** `npx tsx scripts/train.ts prepare --in data/practice.jsonl,data/practice-more.jsonl,data/relabelled.jsonl --out data/private/train/train.jsonl --holdout 200`
   Each row becomes a `prompt` (the reader's exact instructions plus the offer and reply) and a `completion` (the JSON the reader returns). Machine labels the model was unsure about are dropped, and duplicate messages are kept once. 200 human-labelled rows are set aside in `train.holdout.jsonl` and never trained on.
2. **Upload.** `npx tsx scripts/train.ts upload --file data/private/train/train.jsonl --name slate-replies-v1`
   Uses raw mode, so Adaption keeps our labels as written. It prints the `dataset_id` and row count.
3. **Start.** `npx tsx scripts/train.ts start --dataset <dataset_id> --model Qwen/Qwen3.5-9B --iterations 1`
   This only prints the request. Add `--yes` to send it, because it spends credits.
4. **Watch.** `npx tsx scripts/train.ts status --run <run_id>` shows status, iterations, best win rate and whether a download is ready. You can also watch the run in the Adaption app.
5. **Download.** `npx tsx scripts/train.ts download --run <run_id> --out data/private/models/` saves the trained model archive and prints its size.

## Scoring

We score the trained model offline on the holdout file, with the same checks as `npm run eval -- --file data/private/train/train.holdout.jsonl`. We compare it with the readers we already use before we switch anything.

## Know before you start

- Adaption does not host the trained model. We get a file and have to serve it ourselves.
- Adaption gives no price or time estimate for training, so check credits in the Adaption app before and after.
- Keep the JSONL files and the downloaded model under `data/private/`, which git ignores.

Next action (under 2 minutes): run step 1 and confirm every intent has at least 50 rows.
