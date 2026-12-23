# Test plan

**Adding a change?** Copy this template to the top of "Changes" (2 minutes):

```
### YYYY-MM-DD: what changed
Owner:
1. Do this -> expect this
2. Do this -> expect this
Result: Pass, Fail or Not run (say why)
```

The 14 must-pass product tests are in [BUILD_PLAN.md](BUILD_PLAN.md). Use their numbers here, such as "Test 09".

## Changes

### 2026-12-22: README says Slate won its track
Owner: Arnab
1. Open README.md -> the line under the title says Slate won the “Get the creator’s yes” track at OVO Hack 48.
2. Click both links in that line -> the hackathon's winners post and Slate's Devpost page open.
Result: Pass. Docs only.

### 2026-12-19: Remove "What creators often reply"
Owner: Sheetal
1. Open Northline in Slate before sending invites -> no "What creators often reply" block.
Result: Lint, tsc, 184 tests and the build pass. Not run in a browser.

### 2026-12-19: Similar past replies
Owner: Sheetal
1. Have Maya ask for $4,800 without `SLATE_ADAPTION_EXAMPLES_DATASET` set -> no "Similar past replies" under Slate's reading.
2. With it set -> "Similar past replies (3)" under Slate's reading. Open it -> up to 3 replies and how each was read.
Result: Pass in Chrome with the rules reader. Step 2 used a made-up search response.
Not run: step 2 with the real Adaption search (needs the dataset id), Safari, Firefox and a real phone.

### 2026-12-19: README lists every AI tool we used
Owner: Arnab
1. Open README.md -> "AI tools used" lists Adaption, Claude and Claude Code, Gemini and ChatGPT, with what each did.
Result: Pass. Docs only.

### 2026-12-19: Book anyone who said yes into an open spot, even while others haven't answered
Owner: Arnab
1. Run `npx vitest run tests/save-partial.test.ts` -> 2 pass.
2. Northline: book Ari, then have Maya say yes while Sam hasn't answered. Save the deal shows "Book Maya, who already said yes" with a Book Maya button, and booking works.
Result: Pass.

### 2026-12-19: Save the deal can book one creator who said yes
Owner: Arnab
1. Run `npx vitest run tests/save-partial.test.ts` -> pass.
2. Osterlane: book Nova, have Iris say no, then have Dez (TikTok) and Theo (Instagram) say yes. Save the deal shows "Book Dez, who already said yes" and a Book Dez button. Theo has no option because the only Instagram spot is Nova's.
3. Click Book Dez -> "Dez is booked." and 2 of 3 spots are filled. "Go ahead with 2 videos" stays as the next option.
4. The sentence ends "Not enough eligible creators for TikTok." with one full stop.
Result: Pass in the browser.

### 2026-12-19: Interested creators: clearer headline and "Write to" in Messages
Owner: Arnab
1. Run `npx vitest run tests/next-step.test.ts` -> pass. With Nova interested and Iris and Dez silent, the headline reads "Nova is interested but hasn't said yes yet. Waiting for Iris and Dez to reply."
2. On the phone, tap "I'm interested" as Maya. In Slate > Messages > Maya you see "Write to Maya".
3. Write a message and send it -> "Message sent to Maya." The history says "You wrote to them", and Activity shows offer 02 at the same fee.
4. Open Maya's link -> "Message from the manager" with the text, the same fee, "Review and accept", and no "What changed" box.
Result: Pass in the browser.

### 2026-12-19: Link to the creator's phone from Slate
Owner: Arnab
1. Open any deal's Creator team tab -> "Open the creator's phone" sits on the right of the tab row.
2. Click it -> /phone opens in a second window (the same window again on later clicks).
3. Open Brand team or Brand's page -> the link is not there.
Result: Pass in the browser.

### 2026-12-19: README lists what comes after the hackathon
Owner: Arnab (Sheetal's item, taken while she was away)
1. Open README.md -> a "Next after the hackathon" section sits above "Check your work before you push".
2. It lists 6 gaps in order: logins and roles, email and text delivery, a notification centre, richer creator profiles, keyboard and bulk actions, and an accessibility audit.
Result: Pass. Docs only, no code changed.

### 2026-12-19: UI gaps from the live review (loading, deal search, activity, tab dots, brand preview)
Owner: Arnab
1. Open any Slate tab -> while it loads, a pulsing outline of the band and 4 placeholder rows shows instead of a blank band. With reduced motion on, the outline doesn't pulse.
2. All deals -> type "foot" -> "2 of 6 deals" (Northline, Pinecrest) and a Clear link. The stage filter and Sort work. The default sort keeps the CRM's order. With no match you see "No deals match" and "Show all deals".
3. Run `npx vitest run tests/activity.test.ts` -> 1 pass. On the creator team page, Activity lists the deal's history newest first (offers sent, replies in plain words with the quote, said yes, booked). Another session gets a 404.
4. Open Brand team, go back to Creator team, then have Maya reply -> a red dot appears on "Brand team" within about 8 seconds. Opening Brand team clears it. The dots use only brand-safe data.
5. Brand's page before sharing -> two next steps ("Book every creator, 0 of 3 booked", then share) and a greyed "Preview so far" with open spots and the current total.
Result: Pass. Checked in the browser with no console errors. Undo after "Leave out" already existed.

### 2026-12-19: A1 to A5 merged with the new screens
Owner: Sheetal
1. Open `/` -> 6 deals. "Optimize with Slate" shows only on Northline and Osterlane. The other four each say why it isn't available
2. Open Osterlane in Slate -> Nova, Iris and Dez for $7,900 of $9,000, with Theo and Pax as backups
3. Send the 5 invites with `/phone` open in a second window -> they show up without a reload. Nova asks for $2,800, accept it, all three say yes, book -> $8,100
4. Open Northline again -> still its 7 creators and $11,900
5. Run Northline from start to finish -> $11,900 booked, then $12,400 after Sam drops out
6. Press "Reset demo" on `/phone` -> the CRM has no deal open in Slate
7. `/phone` at 1280, 390 and 320 px -> the selected creator is highlighted, the button bar is solid, no sideways scrolling
Result: Pass in Chrome with the rules reader. Lint, tsc, 181 tests and the build pass.
Not run: Safari, Firefox, a real phone, the live AI reader and reduced motion.

### 2026-12-19: A5, creator page matches Sheetal's 8 phone mockups
Owner: Arnab
1. Run `npx vitest run tests/creator-steps.test.ts` -> 1 pass. The creator view now has `changedFrom`, `managerMessage` and `lastMessage`.
2. At 375 px, open Maya's invite -> "Northline would like", the fee in Inter bold, a grey box with the final-choice notice, and a docked "Review and accept" over "Ask for a change" and "Decline". Scroll -> "I'm interested, but not ready to say yes" after the terms.
3. Ask for a change with "Yes if it's $4,800. Does that include ads?" -> the "Your message was sent" box quotes it, and the buttons become "Accept $4,200 instead", "Write again" and "Decline". It's still there after a reload.
4. Send version 2 with a message -> "Northline sent a new offer", then "What changed: Your fee went from $4,200 to $4,800. Everything else is the same.", then "Message from the manager".
5. Review and say yes -> "You said yes" with "Not booked yet". Book her from Slate -> "You're booked" with a tick, within about 8 seconds and no reload. The old offer 01 link shows the red "replaced" notice. `/phone` shows the phone outline again on the new CSS.
Result: Pass. All 8 steps were checked in the browser, with no console errors.

### 2026-12-19: A5, creator offer page polish (from the UI polish spec)
Owner: Arnab
1. Open an offer link at phone width -> the fee is in the serif, and there's no scrollbar. "Review and accept" sits on a solid bar with a hairline, and nothing shows through it while scrolling.
2. Open "Review and accept", then send the creator a new version from Slate. Press "Say yes" -> the button shakes, then the page shows "This offer was replaced" with a red notice and what changed.
3. Reply or get booked -> the status under the creator's name pops in. With reduced motion on, nothing animates.
4. The page still works on its own (outside `/phone`) on a real phone.
Result: Pass. Checked in the browser at 375 px. The 8-step mockups haven't arrived yet, so this follows the PDF spec.

### 2026-12-19: A4, the creator phone window at /phone
Owner: Arnab
1. Run `npx vitest run tests/phone.test.ts` -> 2 pass.
2. Invite Maya and Ari on Northline and Nova on Osterlane, then open `/phone` -> two groups, Northline (Maya, Ari) and Osterlane Audio (Nova). The phone shows Maya's real offer page.
3. Send Sam an invite from Slate while `/phone` is open -> Sam appears within about 3 seconds, with no reload. Drafts never appear.
4. Send Maya version 2 -> the list moves to the new link. An open old page stays put, with an "Open the new offer" button.
5. Press Reset demo -> it asks first ("Keep it" cancels). Reset clears the demo and shows "No invites yet". At phone width it's one column. No console errors.
Result: Pass. Checked in the browser at desktop and phone widths.

### 2026-12-19: A3, five more CRM deals with Osterlane working end to end
Owner: Arnab
1. Run `npx vitest run tests/osterlane.test.ts` -> 2 pass.
2. Open the CRM -> 6 deals, Northline first, at mixed stages (agreed, negotiating, proposal sent, live, completed).
3. Import Osterlane -> 1 Reel and 2 TikToks, $9,000 cap. The lineup picks Nova, Iris and Dez for $7,900. Wren is left out because of her earbuds exclusivity.
4. Invite all three, each says yes, then book -> $7,900, every spot booked.
5. Northline after Osterlane -> still 7 creators, still $11,900 / $11,000 / $12,400 in the examples.
Result: Pass. README now says all data is made up and this isn't OVO's real CRM.

### 2026-12-19: A2, each deal sees only its own creators
Owner: Arnab
1. Run `npx vitest run tests/deal-roster.test.ts` -> passes. It fails on the old code.
2. Import Northline, then a second deal with 2 new creators -> Northline still has its 7 creators and the same lineup total. The second deal has only its 2.
3. Offer a second-deal creator a Northline spot -> 422 "not on this deal's roster".
4. A campaign made from a typed brief still uses every creator in the session. Migration 0004 adds `campaign.creator_keys` (empty for old rows, which fall back to their CRM deal).
Result: Pass.

### 2026-12-19: A1, message history and no CRM notice
Owner: Arnab
1. Run `npx vitest run tests/messages.test.ts` -> 2 pass.
2. Maya asks for $4,800, then the manager sends version 2 -> the review list is empty, but `messages` still has her words, marked resolved.
3. Open `docs/examples/08-campaign-after-replies.json` -> `messages` lists each creator message with intents and review reasons.
4. Open `docs/examples/00-crm-get.json` -> no `notice`. Brand views (13, 22, 23) -> no messages.
Result: Pass.

### 2026-12-19: new CRM, deal page and Slate screens
Owner: Sheetal

Run in two separate Chrome windows: Slate in one, the creator's phone in the other.

**CRM to Slate**
1. Open `/` -> "OVO Talent CRM", one list of deals, no demo wording, no mention of Slate
2. Open Northline Ridge launch -> `/deals/[dealId]` shows the brief, key terms and 3 open spots, and no creators. Main button: "Optimize with Slate"
3. Press it -> Ari, Maya and Jo picked for $11,900 with $100 left, each with a reason. Sam, Nia and Lee are backups. Rex is not shown
4. Go back to the deal -> the button now says "Open in Slate"

**Invite, reply, book**
1. Send 6 invites, then Maya asks for $4,800 on the phone -> her message shows in Slate without a reload, and Messages says how many need a reply
2. Jo says no -> Sam takes the spot. "What if?" with Maya at $5,000 -> $11,000, and the page says it is only a test
3. Accept $4,800, Maya says yes, book -> 3 booked, and the CRM shows "All filled"
4. Sam drops out -> $9,200 used, $2,800 left. Ask for $400 more, record Northline's yes, book Lee -> $12,400

**Other checks**
1. Pin Sam -> $11,300. Leave a creator out, then undo -> back to the first lineup
2. Type half a reply, wait for a refresh -> the words are still there
3. Save a note, and correct a reading to "said no" -> both work
4. Brand team and Brand's page -> each calls only its own route, with no creator fees or handles in the page
5. Keyboard only: open a deal, open a score, press Escape -> focus returns to the button that opened it
6. Missing deal, and server not reachable -> a plain message and a way back
7. 1280, 390 and 320 px -> no sideways scrolling. Slate page text is at least 4.5:1 contrast

Result: Pass in Chrome with the rules reader. Lint, tsc, 173 tests and the build pass.
Not run: the second deal from start to finish (see the merge entry above), Safari, Firefox, a real phone, the live AI reader and reduced motion.

### 2026-12-19: scores on the 78 held-out replies
Owner: Arnab
1. Readers frozen at 703281d before the replies were seen. Replies and labels stay in `data/private/exam/` (git ignores it).
2. Run `npm run eval -- --file data/private/exam/exam-labelled.jsonl --reader rules` -> 78/78, 0 false yeses, 8/8 review cases caught.
3. Same with `--reader gemini` -> 77/78, $0.25. With `--reader adaption` -> 77/78, $0.013, 0 fallbacks.
4. Open `evals/results.json` -> all three readers, the caveat and what wasn't tested. No reply text or ids in it.
Result: Pass. The caveat applies: the replies come from the practice generator, so these are upper bounds.

### 2026-12-19: fixes for Sheetal's 7 review bugs (board #119)
Owner: Arnab
1. Run `npx vitest run tests/review-fixes.test.ts` -> 8 pass. Each of the 7 fails on the old code.
2. Maya asks $4,800, then accepts $4,200 and is booked -> the board shows $4,200. If she says yes and then asks for more, the board shows the new ask.
3. Reply on an expired link -> still a 410, and the reply shows in the review list once (retries don't repeat it).
4. Book Lee after the brand agrees to fewer videos -> a clear 409 "spot was dropped". Replace a booked offer -> 409. Retry a save plan whose save failed -> the same offer and link, no second offer.
5. Rules reader: "Dec 19, 2026" -> 2026; no year -> the offer's post-date year, else the next such date. A campaign edit while the brand's new cap is saving keeps the new cap.
Result: Pass. tsc, lint, 164 tests and build all clean.

### 2026-12-19: design and motion pass from Arnab's review
Owner: Sheetal

**Board**
1. Press "Optimize with Slate" -> a grey outline of the board, then three cards settle in one by one, and "Left" counts from $12,000 to $100
2. Read a card -> name, fee, platform, fit and status ("Invited", "Said yes", "Booked")
3. Drag Maya's price to the top -> Nia settles into her place, Jo slides over, and the totals roll. Moves that swap nobody jump straight to the new numbers
4. Book Ari and Maya -> a check mark draws on each card, and the money set aside counts up

**Replies**
1. Invite everyone -> the empty review list says who you are waiting on, and since when
2. Maya asks for $4,800 on her phone -> her words show as a bubble with "Slate is reading..."
3. Her reply reaches the manager without a reload -> $4,200 is struck through, $4,800 rolls in, and the label flashes red once

**Everywhere**
1. Turn on reduced motion -> cards only fade, and numbers show their final value at once
2. Block the API and open a campaign -> "We couldn't load the campaign" with "Try again"
3. Open all four views at 320 px -> nothing scrolls sideways
Result: Pass in Chrome with the rules reader, and in tests (`tests/motion.test.ts`: 2; `npm test`: 156). Not run: Safari, Firefox, a real phone, and the live reader

### 2026-12-19: brand team view, brand page, What if? and notes
Owner: Sheetal

**Creator team**
1. Test 13: move Maya's price to $4,900 -> Maya stays, total $12,000. At $5,000 -> Nia takes Maya's place, total $11,000. Nothing is saved or sent
2. Test 14: Maya writes "I never do paid ads" -> "Remember this for next time?" shows. Nothing is saved until you press "Save note"
3. Book all three, then press "Approve the brand's page" -> the brand's page shows three creators and $11,900

**Brand team and the brand**
1. Ask Northline for $400 more -> the brand team view says "Agree to $12,400, $400 more, to keep all 3 videos."
2. Sam drops out after approval -> the brand's page says "Out of date". Book Lee and approve again -> $12,000, up to date
3. Watch the network on each brand screen -> only `/brand-team` or only `/export` is called, and no creator fee shows

**Creator phone**
1. Send Lee a new offer while Lee's phone is open -> the old page stays, with a button to open the new offer
2. Open all four views at 320 px -> nothing scrolls sideways
Result: Pass in Chrome with the rules reader, and in tests (`tests/what-if.test.ts`: 3; `npm test`: 140). Not run: a real phone, and the live reader

### 2026-12-19: replies, booking and Save the deal
Owner: Sheetal

**Replies and booking**
1. Maya writes "Yes if it's $4,800. Does that include ads?" -> her words show beside offers 01 and 02 without a reload, marked "This is not a yes"
2. Pick "Accept $4,800", type $4,500 in the reply -> a warning. Fix it and double-click Send -> one offer goes out, and her old link stops working
3. Correct a reading without a note -> refused. With a note -> new options, and never a yes
4. Choose Sam and Lee for the one TikTok spot, then Lee without Sam -> both refused (too many people, then $400 over budget)
5. Press "Book these three" -> $10,900 is set aside and everyone else goes on standby

**Save the deal (tests 09 and 11)**
1. Sam drops out -> Save the deal opens by itself: $9,200 used, $2,800 left, $400 over with Lee. Ari and Maya stay booked
2. Ask Northline for $400 more -> a no changes nothing, a yes lets you book Lee, total $12,400
3. Offer Lee $2,800 -> Lee's old link stops working and Lee must say yes again, total $12,000
4. Go ahead with 2 videos -> all booked after Northline's yes, total $9,200. Reset and do it again in a new campaign -> works again
5. Lee never answered -> Lee gets a working offer link, says yes, and can be booked

**Small screens:** open it at 390 and 320 px -> nothing scrolls sideways
Result: Pass in Chrome with the rules reader, all four endings, and in tests (`tests/reply-plan.test.ts`: 10, `tests/save.test.ts`, `tests/counter-suggest.test.ts`; `npm test`: 137). With the live Adaption key, Maya's message was read correctly and one of two drafts came from Adaption; the other fell back to Slate's wording. Not run: the whole story with the live reader

### 2026-12-19: creator phone screen
Owner: Sheetal
1. Open Ari's link, press "Review and accept", then double-tap "Say yes to $3,400" -> one yes, a receipt, and "Not booked yet"
2. Maya asks for $4,800 and "Does that include ads?" -> counter + question, and nothing is accepted
3. Test 04: the manager sends Maya offer 02 -> her old link says it was replaced, shows $4,200 to $4,800, and has no accept button
4. Test 05: say "fifteen hundred" -> the message can't be sent until the creator ticks "I said $1,500"
5. Book Ari, Maya and Sam -> Sam's phone changes to Booked and Lee's to Standby without a reload. Sam drops out -> $8,200 stays set aside
6. Jo declines, then presses "Don't contact me again" -> closed, and the phone says we won't contact Jo again
7. Lose the connection while sending, then try again -> the message is kept and sent once
8. Open it at 320 px wide -> nothing scrolls sideways
9. Do the full flow on a real phone, including the microphone -> it works
Result: Steps 1 to 8 Pass in Chrome at phone size, with the rules reader. Step 4 used a fake microphone. Step 9 Not run (needs a real phone)

### 2026-12-19: trained reader model (Adaption AutoScientist) on Hugging Face
Owner: Arnab
1. AutoScientist run `bd8393a0-9f23-4b5c-9f7b-c5cac8330a4a`: Qwen 3.5 9B, LoRA, 2,321 train rows, 200 held back -> succeeded in 24 min, win rate 83.65% (target 70%)
2. Download the weights (109 MB) -> only model files, no training data inside
3. Public at https://huggingface.co/arnab3010/slate-reply-reader-qwen3.5-9b with a model card -> page loads, 12 files
Result: Pass. Still open: our own score on the 200 held-back replies

### 2026-12-19: automatic deploys from master (GitHub Actions)
Owner: Arnab
1. Repo secret `VERCEL_TOKEN` is set (Sheetal, repo admin)
2. Push to master -> the "Deploy to Vercel" action runs and goes green
3. The action's last step gets HTTP 200 from https://slate-silk-ten.vercel.app
4. Without the secret -> the action stops with "Add the VERCEL_TOKEN secret"
Result: Pass. First run 50517340227 green in 59s after Sheetal's merge; live demo flow works

### 2026-12-19: similar past replies (Adaption search)
Owner: Arnab
1. Run `npx vitest run tests/similar-replies.test.ts` -> 12 tests pass (network faked)
2. GET /api/interpretations/<id>/similar -> up to 3 past replies with their labels, taken only from search results
3. Unset `SLATE_ADAPTION_EXAMPLES_DATASET` -> no examples and no network call
4. `npx tsx scripts/eval-examples.ts --sample 100` -> reader 0.994 without examples, 0.987 to 1.000 with: no measured gain, so the reader does not use them yet
Result: Pass. Dataset `8c5b5ad2-cc0b-4975-b2b4-713f1d28a4fd`; about $0.0004 per search; feature spend about $0.14

### 2026-12-19: Slack alerts live (webhook)
Owner: Arnab
1. Slack app "Slate" with an incoming webhook; URL saved in `.env.local` and in Vercel (production)
2. Send a test alert from the Mac -> it arrives in the channel
3. Run the demo flow on https://slate-silk-ten.vercel.app -> Maya's reply alert arrives with an "Open in Slate" link
Result: Pass (both alerts arrived). Adaption's Slack connector still fails on their side, so the webhook is the path used

### 2026-12-19: creator memory from saved notes
Owner: Arnab
1. Read a reply for a creator with no saved notes -> the reader prompt is byte-for-byte the same as before
2. Save "Never does paid ads" for Maya, then she replies "Paid ads are fine this time" -> review reason "This reply conflicts with what we know about the creator", and the offer needs review
3. Maya replies "I never do paid ads" again -> no new suggested note
4. GET /api/creators/<Maya's id>/memory -> only saved notes, newest first, at most 8
5. Adaption's own memory was checked and not used: it is shared across all creators of a stack, so facts would leak between creators
Result: Pass in tests (`tests/creator-memory.test.ts`: 13; readers, adaption and gemini tests still pass). Steps 2 and 4 not clicked through the UI yet

### 2026-12-19: counter-offer suggestions
Owner: Arnab
1. Invite Ari, Maya and Sam on the Northline demo; Ari and Sam say yes; Maya replies "Yes if it's $4.8k" -> POST /api/interpretations/:id/suggest returns accept $4,800, meet halfway $4,500, $4,000 without reuse, keep $4,200, each with budget left; halfway is recommended
2. Ask for a suggestion on a plain "Sounds great!" reply -> 400; from another session -> 404
3. Without ADAPTION_API_KEY -> source "rules" and a template draft naming only $4,500
4. Adaption returns a draft naming another amount -> the template is used instead
5. A post date after the campaign deadline -> accept says so and is not recommended
Result: Pass in tests (`tests/counter-suggest.test.ts`: 13). Step 3 with a real key needs the app running: not run yet

### 2026-12-19: creator background check with Adaption web search
Owner: Arnab
1. With `ADAPTION_API_KEY` in `.env.local`, POST /api/creators/:id/check with `{ "campaignId": "...", "handle": "@mkbhd", "name": "Marques Brownlee" }` -> recent brands, competitor conflicts and risks, each with a source link
2. Open every source link -> a real page that says what the item claims, no invented links
3. Run the same check again within a day -> same result at once, no new Adaption cost
4. Remove the key, or make Adaption fail -> source "none" and a summary saying the check could not run
5. Check a made-up creator -> foundAnything false and "A web search found no recent brand deals..."
Result: Steps 3 and 4 pass in tests (`tests/creator-check.test.ts`: 7). Step 1 run once outside the app (3 brands, 2 risks, USD 0.0014, 28 s). Steps 2 and 5 in the app: not run yet

### 2026-12-19: training script for our own reply model
Owner: Arnab
1. Run `npm run train -- prepare --in data/practice.jsonl,data/practice-more.jsonl --out data/private/train.jsonl` -> 997 training rows and a 200-row holdout, counts per intent printed
2. Check a row -> the prompt is the live reader's exact text, the answer is JSON in the reader's format
3. Run `npm run train -- start --dataset <id> --model Qwen/Qwen3.5-9B` without `--yes` -> it only prints what it would send
4. Run it with an unknown model id -> refused
Result: Steps 1, 2 and 4 pass (`tests/train.test.ts`: 4, and a live check of the models list). Upload, start and download not run yet

### 2026-12-19: Slack alerts for creator replies
Owner: Arnab
1. Set `SLACK_WEBHOOK_URL`, send a counter on an offer link -> one Slack message: creator, campaign, "Counter: $X (was $Y)", the quote, review line and campaign link; a `slack.sent` event is saved
2. Connect Slack in Adaption, set `SLATE_SLACK_CHANNEL` -> the same message is posted through Adaption
3. Set a channel with Slack not connected -> the reply still saves; a `slack.failed` event says Slack is not connected in Adaption
4. Unset both -> no Slack call, no event
5. Send a reply that only shares a note -> no Slack message
Result: Steps 1, 3, 4 and 5 pass in tests (`tests/slack.test.ts`: 11). Step 2 needs Slack connected in Adaption: not run yet

### 2026-12-19: relabel script for Adaption-expanded replies
Owner: Arnab
1. Run `npm run relabel -- --in new.jsonl --out labelled.jsonl --limit 20` -> 20 rows in the practice format, each with source and review reasons
2. Stop it and run it again -> rows already in the output are skipped
3. Run `npm run eval` -> same score as before (0.999), since the eval now shares its row code with relabel
Result: Steps 1 and 3 pass (20 replies, USD 0.004, 0 fell back; eval 0.999, `npm test`: 72). Step 2 used when the full run resumed from the 20

### 2026-12-19: Adaption as the live reader, with Gemini as backup
Owner: Arnab
1. With `ADAPTION_API_KEY` and `GEMINI_API_KEY` in `.env.local`, send a reply -> it is read by Adaption (source "adaption")
2. Make Adaption fail (for example a wrong key) -> the same reply is read by Gemini
3. Make both fail -> the reply still saves, uses the rules reader and goes to review, naming both errors
4. Run `npm run eval -- --reader adaption --limit 100` -> a score, its cost in US dollars, and "fellBackToRules" near 0
5. Run `npm test` with real keys in `.env.local` -> no paid call is made (the tests drop the keys)
Result: Steps 2, 3 and 5 pass in tests (`npm test`: 71). Step 4: see `evals/adaption-practice-200.json`. Step 1 needs the app running: not run yet

### 2026-12-19: Gemini as a free reader
Owner: Arnab
1. With only `GEMINI_API_KEY` in `.env.local`, start the app and paste a brief -> the brief is read by Gemini
2. Run `npm run eval -- --reader gemini --limit 100` -> a score, with "fellBackToRules" near 0
3. Remove the key -> the app uses the rules reader, with no errors
4. Make Gemini fail (for example a wrong key) -> the reply still saves, uses the rules reader and goes to review
Result: Steps 3 and 4 pass in tests (`npm test`: 66). Steps 1 and 2 need a real key: not run yet

### 2026-12-19: reply scoring, label rules and duplicate invites
Owner: Arnab
1. Run `npm run eval` -> macro F1 0.999, term changes 100%, "false yes" 0 of 427 on the 1,197 practice replies. The rules were tuned on these replies, so the honest score comes from the 78 exam replies
2. Read "Love this! I'd need three rounds of edits though." -> counter only, not also interested
3. Read "I need to pull out." -> withdrawal if the creator already said yes, decline if not
4. Read "This looks cool, but I need to think about it." -> ambiguous, goes to review
5. Invite the same creator from two tabs at the same moment -> one offer, the other gets 409
Result: Pass (`npm test`: 62 tests)

### 2026-12-18: practice replies for the reply reader
Owner: Sheetal
1. Run `python3 -B -m unittest discover data` -> 12 tests pass
2. Count the lines in `data/practice.jsonl` and `data/practice-more.jsonl` -> 273 and 924, 1,197 in total
3. Compare all 1,197 with the exam and spare sets -> no shared message and no shared scenario
4. Look for each answer's quote in its message -> every quote is there, word for word
5. Run `git ls-files data` -> nothing from `data/private/`
Result: Pass. All 273 in the first file were read, and a sample of every type in the second. Not run: reading all 924, or training a model.

### 2026-12-18: CRM and campaign screens in the OVO Talent theme
Owner: Sheetal
1. Open the CRM -> black board with three open spots, $12,000 and Feb 15, then the creators on bone
2. Press "Optimize with Slate" -> the same spots are filled by Ari, Maya and Jo, each as wide as their fee, $11,900 with $100 left
3. Leave out Jo -> Sam, $11,300. Pin Lee -> $11,800. Pin Lee and Sam -> open spots, a red message, Send disabled
4. Double-click Send -> exactly 6 invites
5. View at 360px wide -> no sideways scroll. Measure text contrast on the campaign screen -> at least 4.5 to 1
Result: Pass (`npm test`: 57 tests; lint and build pass). Not run: a real phone, or the backup font when Fontshare is blocked.

### 2026-12-18: frontend skills in the repo rules
Owner: Sheetal
1. Read section 4 of agent.md -> four skills, each with its install command
2. Install each skill and run its tool once -> it answers
Result: Step 1 Pass. Step 2 Pass for Frontend Design (text only, no tool), Taste and UI UX Pro Max on Sheetal's Mac. Superdesign Not run (it needs an account and uploads code)

### 2026-12-18: pretend CRM and campaign screens
Owner: Sheetal
1. Open the home page and press "Optimize with Slate" -> the campaign opens with Ari, Maya and Jo, three backups, and $11,900 of $12,000
2. Leave out Jo -> Sam takes the spot, $11,300. Put Jo back -> $11,900 again
3. Look at Rex -> blocked, with the Stride Athletics reason, and no Pin button
4. Double-click "Send 6 invites" -> exactly 6 invites, and no money set aside
5. Open both screens at 360 px wide -> nothing scrolls sideways
Result: Pass. Step 4 failed at first (Ari got two invites). Fixed and tested again

### 2026-12-18: pinned creators stay in the lineup
Owner: Sheetal
1. Pin Lee -> Lee replaces Jo, $11,800. Before this fix, a pin did nothing
2. Pin Lee and Sam, who need the same spot -> no lineup, and sending is off
3. Run `npm test` -> all pass, with 3 new pin tests
Result: Pass (`npm test`: 57 tests)

### 2026-12-18: we use our own Arena input
Owner: Sheetal
1. Search BUILD_PLAN.md and README.md for "organizer" -> nothing says we are waiting for an Arena format
Result: Pass

### 2026-12-18: Arnab creates the app (build plan)
Owner: Sheetal
1. Read the setup steps in BUILD_PLAN.md -> Arnab creates the app and the shared contract, Sheetal reviews
2. Read A2 in BUILD_PLAN.md -> the Arena format is temporary until the real one is known
Result: Pass

### 2026-12-18: TypeScript SDK and API keys
Owner: Arnab
1. Start the app, then run `npm run sdk:example` -> best three for $11,900, "What if Maya asks $5,000?" gives $11,600, and Maya's emailed reply reads as counter + question
2. Call any route with `Authorization: Bearer slk_nope` -> 401 "This API key is not valid."
3. Call `POST /api/keys` with only a key, no cookie -> refused. A key cannot make more keys
4. Send "Yes, I confirm. Book me!" through `processReply` -> the offer is not marked as said yes, and nobody is booked
Result: Pass (`npm test`: 50 tests; example run against `next start`)

### 2026-12-18: brand team view and creator notes
Owner: Arnab
1. Creator replies "I never do paid ads, by the way." -> one suggested note, no status change, nothing saved
2. Manager saves it -> it shows on Maya's card. A dismissed note is never saved, and another session cannot decide it
3. After Sam leaves and the manager asks the brand for $400 more -> brand team view says "Waiting on the brand", 2 of 3 booked, $9,200, and "Agree to $12,400, $400 more, to keep all 3 videos."
4. Search the brand team view and the brand export for creator fees, messages, notes, fixed costs or reserves -> none found (test 12)
Result: Pass (`npm test`: 45 tests, including tests 12 and 14)

### 2026-12-18: pretend CRM import and Save the deal
Owner: Arnab
1. Reset the demo, then `GET /api/crm` -> the Northline deal, marked pretend, with nothing imported
2. Import it twice -> the same campaign both times, nothing missing, best three cost $11,900
3. Book Ari, Maya ($4,800) and Sam, then Sam leaves -> "$9,200 is used and $2,800 is left. $400 over with Lee." and three options: $12,400 (brand), $12,000 (Lee), $9,200 (brand)
4. Try to book Lee before the brand says yes -> refused, over the cap. After the brand's yes -> booked at $12,400
5. Offer Lee $2,800 -> his $3,200 yes no longer counts. He must confirm the new offer, then booking costs $12,000
6. Two videos -> the brand's yes drops the open spot, and the total is $9,200
Result: Pass (`npm test`: 41 tests, including test 11)

### 2026-12-18: backend first cut (database, solver, readers, offers, booking, API, Arena)
Owner: Arnab
1. Run `npm test` -> 33 tests pass, covering tests 01 to 10 and 13
2. Northline after Maya's counter and Jo's decline -> Ari, Maya and Sam, $11,900
3. What if Maya asks $4,900 -> she stays at $12,000. At $5,000 -> Ari, Nia and Sam, $11,000
4. Sam leaves after booking -> $9,200 used, $2,800 left, "$400 over with Lee", Lee stays on standby, brand view stale
5. Run `npm run lint`, `npm run build` and `npm run arena` -> no errors, `arena/answers.json` written
Result: Pass. Not built yet: CRM import, save-the-deal options, brand team view, notes, SDK (test 11, 12 brand-team part, 14).

### 2026-12-18: empty Next.js app
Owner: Sheetal
1. Run `npm run lint` -> no errors
2. Run `npm run build` -> build finishes
3. Start the app and open the home page -> it loads and says "Slate"
4. Run `git check-ignore .env.local` -> the file is ignored
Result: Pass

### 2026-12-18: build plan version 3 and repo rules
Owner: Sheetal
1. Add up the Northline totals -> $11,900, $11,000, $12,400, $12,000 and $9,200
2. Read the author, committer and message of the new commits -> only sheetalj2205, no AI name
3. List the files in the commits -> only `agent.md` and files in `docs/`, no keys
Result: Pass

**Next:** copy the template for your change.
