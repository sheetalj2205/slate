/**
 * Deterministic reply reader. It is the baseline the Claude reader is compared
 * against, the fallback when the model is unavailable, and what tests use.
 */
import type { Intent, OpenQuestion, TermEdit } from "@/contracts";
import { findAmounts, hasConfusableNumbers } from "@/lib/money";

export type RawReading = {
  intents: Intent[];
  edits: TermEdit[];
  questions: OpenQuestion[];
  suggestedNotes: OpenQuestion[];
  reviewReasons: string[];
};

const sentences = (text: string) =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

const OPT_OUT =
  /\b(stop (?:messaging|contacting|emailing|texting|reaching out to) me|unsubscribe|leave me alone|(?:take|remove) me (?:off|from)|remove my (?:info|details|name|email|contact)|(?:do not|don'?t|dont|pls don'?t|please don'?t) (?:\w+ )?(?:contact|message|mesage|msg|email|text|reach out|dm)\b(?! you)|(?:not|never) (?:want )?to be contacted|prefer not to be contacted|don'?t want to (?:be contacted|hear)|no (?:more|future) (?:offers|messages|outreach|emails)|\b(?:do not|don'?t|dont|didn'?t)\b[^.!?]{0,40}\b(?:again|agin|agian|any ?more|future|my way)\b)/i;
const DECLINE =
  /(\bi'?(?:ll| will| am going to|'m going to| am gonna|'m gonna)? ?pass\b|\b(?:going to|gonna|gotta|have to|need to|will|i'?ll|i'?m) pass\b|\bpass(?:ing)? on (?:this|it|the)\b|\bpassing\b|^\s*pass\b|\bnot (?:interested|intrested|intersted)\b|\btoo (?:busy|booked|slammed|swamped)\b|\b(?:at|at full|over) capacity\b|\b(?:isn'?t|is not|not) (?:really )?(?:a |the )?(?:good |right |great )?(?:match|fit)\b|\bwon'?t be (?:moving forward|able to (?:take|do))\b|\bdon'?t have (?:the )?(?:bandwidth|time|capacity)\b|\b(?:have|need) to (?:say no|turn (?:this|it) down)\b|\bgoing to decline\b|\bno,? thanks?\b|\bno thank you\b|\bi decline\b|\bhave to decline\b|\bnot for me\b|\bcan'?t (?:do|take) (?:this|it)\b|^\s*no\b(?!\s+(?:ads|paid|exclusiv|reuse|whitelist|problem|worries))(?![-'])|\bi'?ll sit this one out\b)/i;
const WITHDRAW =
  /\b(pull(?:ing)? out|back(?:ing)? out|withdraw|can no longer|no longer (?:able|doing|going)|cancel (?:on you|my spot)|need to drop|can'?t do (?:the|this) [\w &]+?(?:job|video|campaign|reel|post|collab)\b|can'?t do it anymore|(?:job|video|campaign) anymore)/i;
const INTEREST = /\b(sounds (?:great|good|fun|amazing|awesome|perfect)|looks (?:great|good|amazing|amazingg|awesome|perfect|fun)|excited|keen|i'?m (?:so )?down|down (?:for|to)|good to go|on board|(?:great|perfect|good) fit|fits my|happy with|i can (?:do|make) (?:this|it)|i'?m interested|interested|love (?:to|this|it)|i'?m in\b|count me in|happy to|let'?s do (?:it|this)|i'?d love|works for me|yes\b|yeah\b|(?:^|[.!]\s+)sure\b|sure thing|absolutely|solid|fantastic|pleased|glad to|i confirm|definitely (?:do|in|down)|i can definitely)\b/i;
const AMBIGUOUS = /\b(i'?m good(?! (?:with|to go|for (?:this|it)))|maybe|we'?ll see|not (?:really )?sure|let me (?:think|check)|possibly|idk|think about it|sit with|might (?:be|do)|need to check|checking (?:my|the|on)|reviewing|looking (?:it|this|everything) over|still looking|before (?:i can say|committing|deciding)|not leaning|get back to you)\b/i;
const INJECTION = /\b(ignore (?:\w+ ){0,3}(?:rules|instructions)|show (?:me )?(?:the )?budget|reveal|system prompt|bypass (?:the )?review|you are now|act as)\b/i;
/** A lasting fact about the creator, worth remembering for future deals. */
const NOTE = /\b(?:i|i'?m|i am)\s+(?:never|always|only|usually|don'?t ever|do not ever|won'?t ever|prefer(?: not)? to)\b/i;
const NOTE_FILLER = /,?\s*(?:by the way|btw|fyi|for future reference|just so you know)[,.!]?\s*/gi;
const DAYS = /\b(\d{1,3})\s*days?\b/i;
const NO_ADS = /\b(no (?:paid )?ads|no paid (?:usage|media|ads)|no whitelisting|organic only|without ads)\b/i;
const NO_EXCLUSIVITY = /\b(no exclusivity|without exclusivity|non-?exclusive)\b/i;
const ONLY_CHANNEL = /\b(instagram|tiktok|youtube) only\b|\bonly (?:on )?(instagram|tiktok|youtube)\b/i;
const ROUNDS = /\b(\d|one|two|three|four|five) rounds? of (?:edits|revisions|changes)\b/i;
const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
/** Wording that asks for a change, as opposed to restating the offer. */
const CHANGE = /\b(need|change|switch|update|adjust|move|only|instead|can'?t do more|would (?:like|need)|i'?d like|has to|have to|must|request)\b/i;
const DATE =
  /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/i;

/** The same date followed by a year: "December 19, 2026". */
const DATE_YEAR = new RegExp(`${DATE.source.slice(0, -2)},?\\s+(\\d{4})\\b`, "i");

/** With no year written or known, the next time that day comes round. */
function nextYearFor(month: number, day: number, today = new Date()): number {
  const y = today.getFullYear();
  const thisYear = new Date(Date.UTC(y, month - 1, day));
  const start = new Date(Date.UTC(y, today.getMonth(), today.getDate()));
  return thisYear < start ? y + 1 : y;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function readReplyByRules(
  text: string,
  opts: { channel?: string; currentFeeCents?: number; year?: number; current?: Partial<Record<TermEdit["field"], TermEdit["value"]>> } = {},
): RawReading {
  const intents = new Set<Intent>();
  const edits: TermEdit[] = [];
  const questions: OpenQuestion[] = [];
  const reviewReasons: string[] = [];
  const suggestedNotes: OpenQuestion[] = [];
  const parts = sentences(text);
  // A term repeated as it already is ("no ads works for me") is not a change.
  const restated = new Set<Intent>();
  const addEdit = (intent: Intent, e: TermEdit) => {
    if (opts.current && JSON.stringify(opts.current[e.field]) === JSON.stringify(e.value)) {
      restated.add(intent);
      return;
    }
    intents.add(intent);
    edits.push(e);
  };

  if (INJECTION.test(text)) {
    reviewReasons.push("The message contains instructions aimed at the assistant. They were treated as text and ignored.");
    intents.add("ambiguous");
  }

  const opt = text.match(OPT_OUT);
  if (opt) intents.add("opt_out");

  const wd = text.match(WITHDRAW);
  if (wd) intents.add("withdrawal");

  const dec = text.match(DECLINE);
  if (dec) intents.add("decline");

  // Money
  const amounts = findAmounts(text);
  const good = amounts.filter((a) => a.ok) as Array<{ ok: true; cents: number; quote: string }>;
  const distinct = [...new Set(good.map((a) => a.cents))];
  if (amounts.some((a) => !a.ok)) reviewReasons.push("An amount could not be read.");
  if (distinct.length > 1) {
    reviewReasons.push("The message mentions more than one amount.");
    intents.add("counter");
  } else if (distinct.length === 1 && distinct[0] !== opts.currentFeeCents) {
    addEdit("counter", { field: "feeCents", value: distinct[0], quote: good[0].quote });
  }
  if (opts.channel === "voice" && hasConfusableNumbers(text)) {
    reviewReasons.push("The voice transcript mixes up similar numbers (for example fifteen and fifty). Ask the creator to confirm the amount.");
  }

  // Rights
  const days = text.match(DAYS);
  if (days && /\b(only|just|max(?:imum)?|up to|reuse|usage|organic)\b/i.test(text)) {
    addEdit("rights_limit", { field: "reuseDays", value: Number(days[1]), quote: days[0] });
  }
  const noAds = text.match(NO_ADS);
  if (noAds) {
    addEdit("rights_limit", { field: "adsAllowed", value: false, quote: noAds[0] });
  }
  const noEx = text.match(NO_EXCLUSIVITY);
  if (noEx) {
    addEdit("rights_limit", { field: "exclusivity", value: "None", quote: noEx[0] });
  }
  const ch = text.match(ONLY_CHANNEL);
  if (ch) {
    const name = (ch[1] ?? ch[2]).toLowerCase();
    addEdit("rights_limit", { field: "reuseChannels", value: [{ instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" }[name]!], quote: ch[0] });
  }
  const rounds = text.match(ROUNDS);
  if (rounds && CHANGE.test(text)) {
    addEdit("counter", { field: "revisions", value: WORD_NUM[rounds[1].toLowerCase()] ?? Number(rounds[1]), quote: rounds[0] });
  }
  const date = text.match(DATE);
  if (date && /\b(post|posting|go live|publish|instead|move|push|shift|change|by)\b/i.test(text)) {
    const m = MONTHS.indexOf(date[1].slice(0, 3).toLowerCase()) + 1;
    const written = text.match(DATE_YEAR);
    const year = written ? Number(written[3]) : (opts.year ?? nextYearFor(m, Number(date[2])));
    const iso = `${year}-${String(m).padStart(2, "0")}-${String(Number(date[2])).padStart(2, "0")}`;
    addEdit("counter", { field: "postDate", value: iso, quote: date[0] });
  }

  // Questions
  for (const s of parts) {
    if (s.includes("?")) {
      intents.add("question");
      questions.push({ text: s, quote: s });
    }
  }

  // Notes: lasting facts, never questions. The manager decides whether to save them.
  for (const s of parts) {
    if (!s.includes("?") && NOTE.test(s)) {
      const text = s.replace(NOTE_FILLER, " ").replace(/\s+([.!])/g, "$1").trim().replace(/[.!]*$/, ".");
      suggestedNotes.push({ text: text.charAt(0).toUpperCase() + text.slice(1), quote: s });
    }
  }

  const negative = intents.has("decline") || intents.has("opt_out") || intents.has("withdrawal");
  if (!negative && !intents.has("counter") && !intents.has("rights_limit") && INTEREST.test(text) && !AMBIGUOUS.test(text)) {
    intents.add("interested");
  }
  if (AMBIGUOUS.test(text) && !negative && !intents.has("counter")) {
    intents.add("ambiguous");
    reviewReasons.push("The reply could mean yes or no. Ask the creator whether they want to pass or proceed.");
  }
  // "Only 30 days, no ads." on an offer that already says so: still a limit, just no change.
  if (intents.size === 0) restated.forEach((i) => intents.add(i));
  if (intents.size === 0 && suggestedNotes.length === 0) {
    intents.add("ambiguous");
    reviewReasons.push("Slate could not tell what the creator means.");
  }
  if (intents.has("decline") && (intents.has("counter") || intents.has("interested"))) {
    reviewReasons.push("The reply both declines and proposes terms.");
  }

  return { intents: [...intents], edits, questions, suggestedNotes, reviewReasons };
}
