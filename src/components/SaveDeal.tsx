"use client";

import { useState } from "react";
import type { CampaignView, SaveOption, SaveOptionsResponse, SavePlanView } from "@/contracts";
import { formatCents } from "@/lib/money";
import { api } from "./api";
import { currentOffer } from "./replyPlan";

type Props = {
  campaign: CampaignView;
  save: SaveOptionsResponse;
  chosen: SaveOption | null;
  onChoose: (id: string | null) => void;
  /** Books everyone in the option. Set only when all of them already said yes. */
  onBook: () => Promise<void>;
  busy: boolean;
  change: (work: () => Promise<string>) => Promise<void>;
};

/** Options that still need the manager to do something. Someone with a live offer only needs time. */
export function openOptions(campaign: CampaignView, save: SaveOptionsResponse): SaveOption[] {
  return save.options.filter((o) => {
    if (o.kind !== "use_backup" || o.needsYesFrom !== "creator") return true;
    if (!o.creatorId) return false;
    return !["sent", "interested", "negotiating"].includes(currentOffer(campaign, o.creatorId)?.status ?? "");
  });
}

/** Plans still waiting for someone's answer. */
export function waitingPlans(campaign: CampaignView): SavePlanView[] {
  const live = (p: SavePlanView) => p.option.needsYesFrom !== "creator" || campaign.offers.some((o) => o.id === p.offerId && ["sent", "interested", "negotiating"].includes(o.status));
  return campaign.savePlans.filter((p) => p.status === "waiting" && live(p));
}

export function SaveDeal({ campaign, save, chosen, onChoose, onBook, busy, change }: Props) {
  const brand = campaign.brief.brand.value ?? "The brand";
  const [texts, setTexts] = useState<Record<string, string>>({});
  const waiting = waitingPlans(campaign);
  const options = openOptions(campaign, save).filter((o) => !waiting.some((p) => p.option.id === o.id));
  const refused = campaign.savePlans.filter((p) => p.status === "declined").at(-1);
  const text = chosen ? (texts[chosen.id] ?? chosen.draftMessage ?? "") : "";
  const to = chosen?.needsYesFrom === "brand" ? brand : chosen?.creatorName;

  const send = (o: SaveOption) =>
    change(async () => {
      // Option ids can repeat in another campaign, so the key names this one. The count makes a second ask a new one. The same try sent twice is still one.
      await api(`/api/campaigns/${campaign.id}/save-plans`, "POST", { option: o.id, message: text.trim(), eventKey: `save-${campaign.id}-${o.id}-${campaign.savePlans.length}` });
      onChoose(null);
      return `Message sent to ${to}.`;
    });

  const answer = (p: SavePlanView, agreed: boolean) =>
    change(async () => {
      await api(`/api/save-plans/${p.id}/brand-answer`, "POST", { agreed, eventKey: `answer-${p.id}` });
      onChoose(null);
      if (!agreed) return `${brand} said no. Nothing changed.`;
      return p.kind === "raise_budget" ? `${brand} said yes. The budget is now ${formatCents(p.option.newCapCents ?? 0)}.` : `${brand} said yes to fewer videos.`;
    });

  return (
    <section className="save" aria-labelledby="save">
      <h2 id="save">Save the deal</h2>
      <p className="soft num">{save.situation}</p>

      {waiting.map((p) => (
        <div className="waiting" key={p.id}>
          <p><b>Waiting for {p.option.needsYesFrom === "brand" ? brand : p.option.creatorName} to say yes.</b> {p.option.summary}. New total {formatCents(p.option.newTotalCents)}.</p>
          {p.option.needsYesFrom === "brand" && (
            <div className="acts">
              <button disabled={busy} onClick={() => answer(p, true)}>{brand} said yes</button>
              <button disabled={busy} onClick={() => answer(p, false)}>{brand} said no</button>
            </div>
          )}
        </div>
      ))}
      {!waiting.length && refused && <p>{refused.option.needsYesFrom === "brand" ? brand : refused.option.creatorName} said no to: {refused.option.summary}.</p>}

      {options.length > 0 ? (
        <fieldset className="ways">
          <legend>{waiting.length ? "Or try another way" : options.length > 1 ? "Pick a way forward" : "Next step"}</legend>
          {options.map((o) => (
            <label className="way" key={o.id}>
              <input type="radio" name="way" checked={chosen?.id === o.id} onChange={() => onChoose(o.id)} />
              <b>{o.summary}</b>
              <span className="num">New total {formatCents(o.newTotalCents)}</span>
              <span className="soft">{o.needsYesFrom === "brand" ? `${brand} must say yes` : o.needsYesFrom === "creator" ? `${o.creatorName} must say yes` : "Nobody else has to agree"}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        !waiting.length && <p>{save.options.length ? "Waiting for creators to answer the offers they have." : "Slate found no way to fill the open spot. Invite someone else, or leave fewer people out."}</p>
      )}

      {chosen && (chosen.needsYesFrom === null ? (
        <div className="next"><button className="go" disabled={busy} onClick={onBook}>{busy ? "Working..." : `Book ${chosen.creatorName ?? "them"}`}</button></div>
      ) : (
        <div className="next ask">
          <div>
            <label htmlFor="save-text">Message to {to}</label>
            <textarea id="save-text" rows={4} maxLength={3500} value={text} onChange={(e) => setTexts({ ...texts, [chosen.id]: e.target.value })} />
          </div>
          <div>
            <button className="go" disabled={busy || !text.trim()} onClick={() => send(chosen)}>{busy ? "Working..." : `Send to ${to}`}</button>
            <p className="soft">Nobody gets booked yet. You book after {to} says yes.</p>
          </div>
        </div>
      ))}
    </section>
  );
}
