# Slate

🏆 **Winner of the “Get the creator’s yes” track at [OVO Hack 48](https://ovo-hack-48.devpost.com/updates)**, December 2026. See the project on [Devpost](https://devpost.com/software/slate-u8lprx).

**All data in Slate is made up.** The CRM is a pretend one built for this demo, not OVO Talent's real CRM. Every deal, brand, creator, rate and message is invented (six deals: Northline, Osterlane Audio and four more at other stages).

**Run the app (about 2 minutes):**

1. Use Node 22.12 or newer: `node -v`
2. Install: `npm install`
3. Start: `npm run dev`
4. Open http://localhost:3000

**Run the backend too (about 5 minutes, first time only):**

1. Start the database: `docker run -d --name slate-db -e POSTGRES_USER=slate -e POSTGRES_PASSWORD=slate -e POSTGRES_DB=slate -p 5433:5432 postgres:16-alpine`
2. Make a test database: `docker exec slate-db psql -U slate -c "CREATE DATABASE slate_test;"`
3. Copy settings: `cp .env.example .env.local`
4. Create the tables: `npm run db:migrate` and `npm run db:test:migrate`
5. Optional: add an `ADAPTION_API_KEY` (Adaption app, Settings > API keys), a `GEMINI_API_KEY` (Google AI Studio, https://aistudio.google.com) or an `ANTHROPIC_API_KEY` to `.env.local`. Each key you add is tried in turn, and the rules reader is the last resort.

**Our trained model:** a Qwen 3.5 9B reader trained with Adaption AutoScientist on our labelled replies (win rate 83.65% against the base model) is public at https://huggingface.co/arnab3010/slate-reply-reader-qwen3.5-9b. How it was trained: `docs/training.md`.

**Optional, similar past replies:** Sheetal's 1,197 checked replies are indexed in Adaption and searched with its `file_search` tool. `GET /api/interpretations/:id/similar` shows the manager how similar replies were labelled. Set `SLATE_ADAPTION_EXAMPLES_DATASET` (build it with `npx tsx scripts/index-replies.ts`).

**Optional, Slack alerts:** connect Slack in the Adaption app (Settings > Connectors > Slack) and set `SLATE_SLACK_CHANNEL`, or set `SLACK_WEBHOOK_URL`. Slate posts when a creator says yes, counters, says no, or a reply needs review.

**Other commands**

1. `npm test`: all tests, including the full Northline story on a real database
2. `npm run arena`: writes `arena/answers.json` from our own input, [arena/input.example.json](arena/input.example.json)
3. `npm run examples`: writes one Northline response per route to [docs/examples](docs/examples)
4. `npm run eval`: scores the reply reader on the practice replies in [data](data). Add `-- --reader adaption --limit 100` to score Adaption's model, `-- --reader gemini` for Gemini, or `-- --reader claude` for Claude

**Use the SDK (about 2 minutes)**

1. Start the app: `npm run dev`
2. In a second terminal, run the example: `npm run sdk:example`
3. It makes a demo API key for you. To use your own, set `SLATE_API_KEY` (from `POST /api/keys`).

```ts
import { Slate } from "./sdk/slate";

const slate = new Slate({ apiKey: process.env.SLATE_API_KEY!, baseUrl: "http://localhost:3000" });
const campaign = await slate.importCampaign({ crmDealId: "NL-2027-014" });
const { best } = await slate.optimize(campaign.id);
const reply = await slate.processReply({ campaignId: campaign.id, creatorId: best!.picks[1].creatorId, text: "Yes if it's $4.8k. Does that include ads?" });
// reply.interpretation.intents -> ["counter", "question"]. A reply never counts as a yes.
```

Methods: `importCampaign`, `optimize`, `processReply`, `whatIf`, `saveOptions`, `status`, `brandTeam`, `createOffer` and `approveOffer`. Each one calls one API route. None of them can confirm or book.

**Next after the hackathon**

Slate is a working demo, not yet a product an agency can run on. These are the gaps we know about, most important first:

1. **Logins and roles.** Today the three Slate tabs (creator team, brand team, brand's page) are open to anyone with the link. A real agency needs accounts, with each person seeing only their own team's view.
2. **Real email and text delivery.** Offers and booking messages are written to an outbox table and shown on the demo phone. They need to go out by email or SMS, with delivery and bounce tracking.
3. **A notification centre.** Slack alerts and the tab dots show what changed. Managers also need one inbox of everything waiting on them, across all deals.
4. **Richer creator profiles.** Photos, past work and audience charts (age, country, platform), so the manager and the brand can judge fit without leaving Slate.
5. **Keyboard and bulk actions.** Approve or send several offers at once, plus shortcuts for the actions a manager does all day.
6. **A full accessibility audit.** We test with keyboard and reduced motion. A screen-reader pass and contrast check on every screen is still to do.

**Check your work before you push:** `npm run lint`, `npm run build` and `npm test`

**Where things are**

1. [Build plan](docs/BUILD_PLAN.md)
2. [Repo rules](agent.md)
3. [Test plan](docs/test-plan.md)

Put keys in `.env.local`. Git ignores it, so it never reaches GitHub.

**AI tools used:**

1. **Adaption:** reads creator replies, drafts answers, generated and relabelled our training data, trained our model (AutoScientist) and searches similar past replies.
2. **Claude and Claude Code:** helped us plan, write and test the code. Claude is also one of the supported reply readers.
3. **Gemini:** a backup reply reader.
4. **ChatGPT:** wrote the first version of the labels on our 78 test replies, which Sheetal then checked.

**Next:** run `npm install`.
