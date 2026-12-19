"use client";

import { useEffect, useRef, useState } from "react";
import type { CampaignView, Intent, OfferView } from "@/contracts";
import { formatCents } from "@/lib/money";
import type { CounterSuggestion, SuggestionKind } from "@/server/offers/counterSuggest";
import { api, messageOf } from "./api";
import { feeNumber } from "./creatorMessages";
import { SimilarReplies } from "./SimilarReplies";
import { canAnswer, compareTerms, hasCounter, INTENT, listNames, missesFee, nextOffer, strayAmounts, withoutNotice, type ReviewGroup } from "./replyPlan";

type Props = {
  campaign: CampaignView;
  group: ReviewGroup;
  busy: boolean;
  change: (work: () => Promise<string>) => Promise<void>;
};

const WRITER = { adaption: "Draft by Adaption. Slate set the numbers.", rules: "Draft from Slate's own wording." };

/** One creator's words, Slate's reading of them, and a reply the manager can edit and send. */
export function ReviewCard({ campaign, group, busy, change }: Props) {
  const { offer, items, latest } = group;
  const name = offer.creatorName;
  const [fixing, setFixing] = useState(false);
  const answer = canAnswer(offer);
  const left = offer.status === "withdrawn";

  const close = () =>
    change(async () => {
      for (const i of items) await api(`/api/interpretations/${i.interpretationId}/dismiss`, "POST", { note: left ? "Seen by the manager" : "No reply needed" });
      return `${name}'s message is off the list.`;
    });

  return (
    <div className="reply">
      <div className="said">
        {items.map((i) => <blockquote className="quote" key={i.interpretationId}>{i.messageText}</blockquote>)}
        <p>
          <b>Slate&rsquo;s reading:</b> {name} {listNames(latest.intents.map((x) => INTENT[x]))}.{!left && " This is not a yes."}{" "}
          {!left && <button className="link" aria-expanded={fixing} onClick={() => setFixing(!fixing)}>Correct this</button>}
        </p>
        {latest.reviewReasons.map((r) => <p className="alert" key={r}>{r}</p>)}
        <SimilarReplies key={latest.interpretationId} interpretationId={latest.interpretationId} />
        {fixing && <Correct campaign={campaign} group={group} busy={busy} change={change} onDone={() => setFixing(false)} />}
      </div>
      {answer ? (
        // A corrected reading gets fresh options.
        <Answer key={`${latest.interpretationId}:${latest.intents.join()}:${latest.draftReply}`} campaign={campaign} group={group} busy={busy} change={change} />
      ) : (
        <p className="soft">
          {left
            ? `${name} can't be booked for this deal any more. Everyone else stays as they are.`
            : offer.status === "booked"
              ? `${name} is booked, so this offer can't be replaced here. The booked terms still stand.`
              : "This offer is closed."}
        </p>
      )}
      <button className="link center" disabled={busy} onClick={close}>{left ? "Got it" : "No reply needed"}</button>
    </div>
  );
}

function Answer({ campaign, group, busy, change }: Props) {
  const { offer, latest } = group;
  const name = offer.creatorName;
  const counter = hasCounter(latest);
  const [suggestion, setSuggestion] = useState<CounterSuggestion | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [kind, setKind] = useState<SuggestionKind | null>(null);
  // Edits are kept for each option, so looking at another one loses nothing.
  const [texts, setTexts] = useState<Record<string, string>>({});
  const draft = useRef<{ for: string; offer: OfferView } | null>(null);

  useEffect(() => {
    if (!counter) return;
    let gone = false;
    api<CounterSuggestion>(`/api/interpretations/${latest.interpretationId}/suggest`, "POST").then(
      (s) => { if (!gone) { setSuggestion(s); setKind((k) => k ?? s.recommended); } },
      (e) => { if (!gone) setProblem(messageOf(e)); },
    );
    return () => { gone = true; };
  }, [counter, latest.interpretationId, tries]);

  if (counter && !suggestion) {
    return problem ? (
      <div>
        <p className="alert" role="alert">{problem}</p>
        <button className="small" onClick={() => { setProblem(null); setTries(tries + 1); }}>Try again</button>
      </div>
    ) : (
      <p className="soft" role="status">Checking {name}&rsquo;s terms against the budget...</p>
    );
  }

  const option = suggestion?.options.find((o) => o.kind === kind) ?? null;
  const next = nextOffer(offer, option?.changes ?? []);
  const key = option?.kind ?? "same";
  const text = texts[key] ?? withoutNotice(option?.draftReply ?? latest.draftReply);
  const rows = compareTerms(offer, next);
  const changed = rows.filter((r) => r.changed);
  const stray = strayAmounts(text, offer, next);
  const id = latest.interpretationId;

  const send = () =>
    change(async () => {
      // The same draft is sent again after a lost connection, so a retry can't send two offers.
      const want = `${offer.id}:${key}`;
      if (draft.current?.for !== want) {
        draft.current = {
          for: want,
          offer: await api<OfferView>("/api/offers", "POST", {
            campaignId: campaign.id, creatorId: offer.creatorId, slotId: offer.slotId, previousOfferId: offer.id, lineItems: next.lineItems, termOverrides: next.terms,
          }),
        };
      }
      const o = draft.current.offer;
      await api(`/api/offers/${o.id}/approve`, "POST", { eventKey: `reply-${o.id}`, expectedVersion: o.version, message: text.trim() });
      return `${formatCents(o.feeCents)} offer sent to ${name}.`;
    });

  return (
    <div className="answer ask">
      {suggestion && (
        <fieldset className="choices">
          <legend>Pick an answer</legend>
          {suggestion.options.map((o) => (
            <label className="choice" key={o.kind}>
              <input type="radio" name={`answer-${id}`} checked={o.kind === kind} onChange={() => setKind(o.kind)} />
              <span><b>{o.label}</b>{o.kind === suggestion.recommended && <span className="soft"> Suggested</span>}</span>
              <span className={o.fitsBudget ? "soft num" : "alert num"}>
                {o.budgetLeftCents === null ? "No budget set" : o.fitsBudget ? `${formatCents(o.budgetLeftCents)} left` : `${formatCents(-o.budgetLeftCents)} over`}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {option && <p className="soft">{option.why}</p>}

      <div>
        <label htmlFor={`text-${id}`}>Your reply to {name}</label>
        <textarea id={`text-${id}`} rows={4} maxLength={3500} value={text} onChange={(e) => setTexts({ ...texts, [key]: e.target.value })} />
        <p className="soft">{suggestion ? `${WRITER[suggestion.source]} ` : ""}Slate adds the offer link and the reminder that you make the final choice.</p>
        <details>
          <summary>{changed.length ? `Changes: ${changed.map((r) => `${r.label.toLowerCase()} ${r.from} to ${r.to}`).join("; ")}. Compare offers` : "Nothing in the offer changes. Compare offers"}</summary>
          <table className="versions num">
            <thead>
              <tr><td /><th scope="col">Sent</th><th scope="col">New</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className={r.changed ? "changed" : undefined}>
                  <th scope="row">{r.label}</th><td>{r.from}</td><td>{r.to}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        {latest.intents.includes("question") && <p className="note"><b>Check:</b> {name} asked a question. Make sure your reply answers it.</p>}
        {stray.length > 0 && <p className="alert">{listNames(stray)} is not in either offer. Check your reply.</p>}
        {missesFee(text, next.feeCents) && <p className="alert">The new offer is {formatCents(next.feeCents)}, but your reply doesn&rsquo;t say so.</p>}
        {offer.status === "said_yes" && <p className="alert">{name} already said yes to {formatCents(offer.feeCents)}. A new offer cancels that yes.</p>}
      </div>
      <div>
        <button className="go" disabled={busy || !text.trim()} onClick={send}>{busy ? "Working..." : `Send ${name} a ${formatCents(next.feeCents)} offer`}</button>
        <p className="soft">The old offer stops working. {name} has to say yes to the new one.</p>
      </div>
    </div>
  );
}

const MEANT: Array<[Intent, string]> = [
  ["counter", "Wants a different price"],
  ["question", "Just has a question"],
  ["interested", "Interested, nothing to change"],
  ["decline", "Said no"],
];

function Correct({ campaign, group, busy, change, onDone }: Props & { onDone: () => void }) {
  const { offer, latest } = group;
  const name = offer.creatorName;
  const id = latest.interpretationId;
  const [meant, setMeant] = useState<Intent | null>(null);
  const [fee, setFee] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const cents = Math.round(feeNumber(fee) * 100);
  const badFee = meant === "counter" && !(cents > 0);
  const problem = !meant ? "Pick what they meant." : badFee ? "Enter the price in dollars, like 4,800." : !note.trim() ? "Add a short note, so the team knows why." : null;

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (problem || !meant) return;
    change(async () => {
      await api(`/api/interpretations/${id}/correct`, "POST", {
        intents: [meant],
        edits: meant === "counter" ? [{ field: "feeCents", value: cents, quote: latest.messageText }] : [],
        note: note.trim(),
      });
      onDone();
      if (meant === "interested" || meant === "decline") {
        await api(`/api/interpretations/${id}/dismiss`, "POST", { note: note.trim() });
        // Keeps Slate from planning with someone who said no.
        if (meant === "decline") await api(`/api/campaigns/${campaign.id}`, "PATCH", { excludeCreatorIds: [...campaign.excludedCreatorIds, offer.creatorId] });
        return meant === "decline" ? `Corrected. ${name} is left out of the lineup.` : `Corrected. ${name} is interested, and still has to say yes.`;
      }
      return `Corrected. Slate now reads ${name}'s message your way.`;
    });
  };

  return (
    <form className="ask fix" onSubmit={save} noValidate>
      <fieldset className="choices">
        <legend>What did {name} mean?</legend>
        {MEANT.map(([value, label]) => (
          <label className="choice" key={value}>
            <input type="radio" name={`meant-${id}`} checked={meant === value} onChange={() => setMeant(value)} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      {meant === "counter" && (
        <div>
          <label htmlFor={`fee-${id}`}>Price in dollars</label>
          <input id={`fee-${id}`} inputMode="decimal" value={fee} aria-invalid={tried && badFee} onChange={(e) => setFee(e.target.value)} />
        </div>
      )}
      <div>
        <label htmlFor={`note-${id}`}>Note</label>
        <input id={`note-${id}`} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </div>
      {tried && problem && <p className="alert" role="alert">{problem}</p>}
      <button disabled={busy}>Save correction</button>
      <p className="soft">A correction never counts as a yes. Only {name} can press that button.</p>
    </form>
  );
}
