/**
 * npm run sdk:example (with the app running: npm run dev)
 * Imports the Northline deal, optimizes it, tries a price, sends one offer and
 * passes Maya's emailed reply to Slate.
 */
import { Slate, SlateError } from "./slate";

const baseUrl = process.env.SLATE_URL ?? "http://localhost:3000";
const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en-US")}`;

async function main() {
  const apiKey = process.env.SLATE_API_KEY ?? (await Slate.createDemoKey(baseUrl)).apiKey;
  const slate = new Slate({ apiKey, baseUrl });

  const campaign = await slate.importCampaign({ crmDealId: "NL-2027-014" });
  const { best, invite } = await slate.optimize(campaign.id);
  console.log(`Best three: ${best!.picks.map((p) => p.creatorName).join(", ")} for ${dollars(best!.totalCents)}`);
  console.log(`Invite: ${invite.map((i) => `${i.creatorName} (${i.role})`).join(", ")}`);

  const maya = campaign.creators.find((c) => c.name === "Maya")!;
  const tryIt = await slate.whatIf(campaign.id, { creatorId: maya.id, feeCents: 500_000 });
  console.log(`What if Maya asks $5,000? ${tryIt.best!.picks.map((p) => p.creatorName).join(", ")} for ${dollars(tryIt.totalCents!)}`);

  // The manager approves Maya's offer in their own software.
  const slotId = best!.picks.find((p) => p.creatorId === maya.id)!.slotId;
  const draft = await slate.createOffer({ campaignId: campaign.id, creatorId: maya.id, slotId });
  await slate.approveOffer(draft.id, { expectedVersion: draft.version });

  // Maya answers by email. Slate reads it; it never counts as a yes.
  const reply = await slate.processReply({ campaignId: campaign.id, creatorId: maya.id, text: "Yes if it's $4.8k. Does that include ads?" });
  console.log(`Maya's reply: ${reply.interpretation.intents.join(" + ")}, status ${reply.status}`);
  console.log(`Edits: ${reply.interpretation.edits.map((e) => `${e.field} ${e.value} ("${e.quote}")`).join("; ")}`);

  const status = await slate.status(campaign.id);
  console.log(`Needs review: ${status.reviewItems.length}. Draft reply: ${status.reviewItems[0]?.draftReply}`);
}

main().catch((e) => {
  if (e instanceof SlateError) console.error(`Slate error ${e.status} ${e.code}: ${e.message}`);
  else console.error(e);
  process.exit(1);
});
