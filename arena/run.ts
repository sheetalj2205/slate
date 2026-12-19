/**
 * npm run arena: writes arena/answers.json using the same functions as the app.
 *
 * PROVISIONAL FORMAT. No starter kit or official answers.json schema has been
 * published to us. Input and output shapes live only in this file (the
 * adapter), so swapping in the official format means editing readInput() and
 * toAnswers() and nothing else.
 *
 * Usage: tsx arena/run.ts [input.json] [answers.json]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { readBrief, categoryKeywords } from "@/server/ai/briefReader";
import { interpretReply } from "@/server/ai/replyReader";
import { buildLineup } from "@/server/match/lineup";
import { NORTHLINE_CREATORS, northlineBaseTerms } from "@/db/northline";
import type { CreatorInput } from "@/server/match/types";

type ArenaInput = {
  briefs: Array<{ id: string; text: string }>;
  replies: Array<{ id: string; text: string; channel?: string; feeCents?: number; alreadySaidYes?: boolean }>;
  creators?: CreatorInput[];
};

function readInput(path: string): ArenaInput {
  return JSON.parse(readFileSync(path, "utf8")) as ArenaInput;
}

async function main() {
  const inPath = process.argv[2] ?? "arena/input.example.json";
  const outPath = process.argv[3] ?? "arena/answers.json";
  const input = readInput(inPath);
  const creators: CreatorInput[] = input.creators ?? NORTHLINE_CREATORS.map((c) => ({ ...c, id: c.key, optedOut: false }));

  const briefs = [];
  for (const b of input.briefs) {
    const extracted = await readBrief(b.text);
    const slots = (extracted.slots.value ?? []).flatMap((s, i) => Array.from({ length: s.count }, (_, j) => ({ id: `${b.id}-s${i}-${j}`, platform: s.platform, deliverable: s.deliverable })));
    const lineup = await buildLineup({
      brief: {
        brand: extracted.brand.value ?? "",
        categoryKeywords: categoryKeywords(extracted),
        audienceMarket: extracted.audienceMarket.value ?? "US",
        startDate: null,
        endDate: extracted.deadline.value,
        contentOnly: false,
      },
      slots,
      creators,
      capCents: extracted.capCents.value,
      fixedCostsCents: 0,
    });
    briefs.push({
      id: b.id,
      reader: extracted.reader,
      brand: extracted.brand.value,
      category: extracted.category.value,
      audienceMarket: extracted.audienceMarket.value,
      deliverables: extracted.slots.value,
      budgetCents: extracted.capCents.value,
      budgetIsRange: extracted.capIsRange,
      deadline: extracted.deadline.value,
      reuse: extracted.reuse.value,
      adsAllowed: extracted.adsAllowed.value,
      exclusivity: extracted.exclusivity.value,
      missing: extracted.missing,
      lineup: lineup.best?.picks.map((p) => ({ creator: p.creatorName, platform: p.platform, feeCents: p.feeCents, fit: p.fit })) ?? null,
      invite: lineup.invite.map((i) => ({ creator: i.creatorName, role: i.role })),
      excluded: lineup.candidates.filter((c) => c.eligibility.status !== "eligible").map((c) => ({ creator: c.name, status: c.eligibility.status, reasons: c.eligibility.reasons })),
      gap: lineup.gap?.explanation ?? null,
    });
  }

  const replies = [];
  for (const r of input.replies) {
    const i = await interpretReply(
      { messageId: r.id, offerId: "arena", offerVersion: 1, text: r.text, channel: r.channel ?? "text", terms: northlineBaseTerms(), feeCents: r.feeCents ?? 0, brandName: "Brand", alreadySaidYes: r.alreadySaidYes },
      1,
    );
    replies.push({ id: r.id, intents: i.intents, edits: i.edits, questions: i.questions, suggestedNotes: i.suggestedNotes, needsReview: i.reviewReasons.length > 0, reviewReasons: i.reviewReasons, reader: i.source });
  }

  const answers = { schema: "slate-provisional-1", generatedAt: new Date().toISOString(), briefs, replies };
  writeFileSync(outPath, JSON.stringify(answers, null, 2) + "\n");
  console.log(`Wrote ${outPath}: ${briefs.length} briefs, ${replies.length} replies.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
