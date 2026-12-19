"use client";

import { useRef } from "react";
import type { CampaignView } from "@/contracts";
import { formatCents } from "@/lib/money";
import { PLATFORM } from "./format";
import { Check, useSettle } from "./motion";
import type { Board } from "./replyPlan";

/** One picture of the lineup and the budget: each creator is as big as their fee. The text around it says the same. */
export function CampaignBoard({ campaign, board }: { campaign: CampaignView; board: Board | null }) {
  const list = useRef<HTMLUListElement>(null);
  useSettle(list);
  const fixed = campaign.money.fixedCostsCents;
  const left = board && board.capCents !== null ? board.capCents - board.totalCents : 0;
  return (
    <ul className="spots board" aria-hidden="true" ref={list}>
      {board
        ? board.picks.map((p) => (
            <li className={`filled${left < 0 && !p.booked ? " over" : ""}`} key={p.key} data-key={p.key} style={{ flexGrow: p.feeCents }}>
              <div className="who"><b>{p.name}</b>{p.booked && <Check />}</div>
              <span className="pay">{formatCents(p.feeCents)}</span>
              <span className="label about">{p.about}</span>
              <span className="label state">{p.state}</span>
            </li>
          ))
        : campaign.slots.map((s) => <li className="open" key={s.id}><b>{PLATFORM[s.platform]}</b> <span className="label">Open spot</span></li>)}
      {board && fixed > 0 && <li className="costs" style={{ flexGrow: fixed }} />}
      {left > 0 && <li className="left" style={{ flexGrow: left }} />}
    </ul>
  );
}
