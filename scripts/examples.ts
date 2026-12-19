/**
 * npm run examples: writes one Northline response per route to docs/examples/,
 * so screens can be built before the API is wired up. Uses the dev database.
 */
import { config } from "dotenv";
config({ path: ".env.local" });
process.env.SLATE_AI ??= "rules";

import { mkdirSync, writeFileSync } from "node:fs";

async function main() {
  const { getDb, closeDb } = await import("@/db/client");
  const { resetSession } = await import("@/db/seed");
  const { getCampaign, getLineup, whatIf } = await import("@/server/campaigns");
  const { approveOffer, createOffer, creatorConfirm, creatorReply, creatorView } = await import("@/server/offers/ledger");
  const { bookCreators } = await import("@/server/offers/booking");
  const { approveBrandExport } = await import("@/server/export/brandView");
  const { crmView, importCampaign } = await import("@/server/crm");
  const { createSavePlan, getSaveOptions, recordBrandAnswer } = await import("@/server/save/plans");
  const { NORTHLINE_DEAL_ID } = await import("@/db/crm");
  const { buildBrandTeamView } = await import("@/server/export/brandTeam");
  const { decideNote } = await import("@/server/notes");

  const dir = "docs/examples";
  mkdirSync(dir, { recursive: true });
  const save = (name: string, data: unknown) => writeFileSync(`${dir}/${name}.json`, JSON.stringify(data, null, 2) + "\n");
  let n = 0;
  const ek = () => `examples-${n++}`;

  const session = "00000000-0000-4000-8000-00000000e0e0";
  save("00-session-reset", await resetSession(getDb(), session, "crm"));
  save("00-crm-get", await crmView(session));
  const view = await importCampaign(session, { crmDealId: NORTHLINE_DEAL_ID });
  const campaignId = view.id;
  save("01-campaigns-import", view);
  save("02-campaign-get", await getCampaign(session, campaignId));
  save("03-lineup-post", await getLineup(session, campaignId));

  const id = (name: string) => view.creators.find((c) => c.name === name)!.id;
  const slot = (platform: string, i = 0) => view.slots.filter((s) => s.platform === platform)[i].id;
  const invite = async (name: string, slotId: string) => {
    const draft = await createOffer(session, { campaignId, creatorId: id(name), slotId, kind: "firm" });
    const sent = await approveOffer(session, draft.id, { eventKey: ek(), expectedVersion: 1 });
    return { draft, sent, token: sent.link.split("/o/")[1] };
  };

  const ari = await invite("Ari", slot("instagram", 0));
  save("04-offers-post-draft", ari.draft);
  save("05-offer-approve", ari.sent);
  const maya = await invite("Maya", slot("instagram", 1));
  const jo = await invite("Jo", slot("tiktok"));
  const sam = await invite("Sam", slot("tiktok"));
  const lee = await invite("Lee", slot("tiktok"));
  await invite("Nia", slot("instagram", 1));
  save("06-creator-get", await creatorView(maya.token));

  await creatorReply(lee.token, { text: "I never do paid ads, by the way.", channel: "text", eventKey: ek() });
  const suggested = (await getCampaign(session, campaignId)).suggestedNotes[0];
  save("20-note-suggested", suggested);
  save("21-note-save", await decideNote(session, suggested.id, "save"));
  for (const c of [ari, sam, lee]) await creatorConfirm(c.token, { offerVersion: 1, eventKey: ek() });
  save("07-creator-reply-counter", await creatorReply(maya.token, { text: "Yes if it's $4.8k. Does that include ads?", channel: "text", eventKey: ek() }));
  await creatorReply(jo.token, { text: "I'm going to pass.", channel: "text", eventKey: ek() });
  save("08-campaign-after-replies", await getCampaign(session, campaignId));
  save("09-what-if-maya-5000", await whatIf(session, campaignId, { creatorId: id("Maya"), feeCents: 500_000 }));

  const v2 = await createOffer(session, { campaignId, creatorId: id("Maya"), slotId: slot("instagram", 1), kind: "firm", previousOfferId: maya.sent.offer.id });
  const sent2 = await approveOffer(session, v2.id, { eventKey: ek(), expectedVersion: 2 });
  save("10-creator-get-old-link", await creatorView(maya.token));
  save("11-creator-confirm", await creatorConfirm(sent2.link.split("/o/")[1], { offerVersion: 2, eventKey: ek() }));
  save("12-book", await bookCreators(session, campaignId, { offerIds: [ari.sent.offer.id, sent2.offer.id, sam.sent.offer.id], eventKey: ek() }));
  save("13-export-brand-view", await approveBrandExport(session, campaignId));

  await creatorReply(sam.token, { text: "I need to pull out.", channel: "text", eventKey: ek() });
  save("14-lineup-after-sam-leaves", await getLineup(session, campaignId));
  save("15-campaign-after-sam-leaves", await getCampaign(session, campaignId));
  const options = await getSaveOptions(session, campaignId);
  save("17-save-options", options);
  const raise = options.options.find((o) => o.kind === "raise_budget")!;
  const plan = await createSavePlan(session, campaignId, { option: raise.id, eventKey: ek() });
  save("18-save-plans-post", plan);
  save("22-brand-team-waiting-on-brand", await buildBrandTeamView(session, campaignId));
  save("19-brand-answer-yes", await recordBrandAnswer(session, plan.plan.id, { agreed: true, eventKey: ek() }));
  save("23-brand-team-after-brand-yes", await buildBrandTeamView(session, campaignId));
  save("16-error-stale-version", { error: { code: "stale_version", message: "This offer has been updated. Review the new version before confirming." } });

  await closeDb();
  console.log(`Wrote examples to ${dir}/`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
