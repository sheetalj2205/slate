"use client";

import { useEffect, useRef } from "react";
import { formatCents } from "@/lib/money";
import type { Person } from "./campaignPlan";
import { FACTOR, points } from "./creatorReason";
import type { ActionKind, RowAction } from "./CreatorRow";
import { Avatar, PlatformName } from "./Icons";

/** The full score and everything on file, in a panel over the page. The browser keeps the keyboard inside it and gives focus back. */
export function CreatorDetails({ person: p, brand, actions, busy, onAct, onClose }: { person: Person; brand: string; actions: RowAction[]; busy: boolean; onAct: (kind: ActionKind) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  const { eligibility, warnings, reasons, fit } = p.score;
  return (
    // A click on the dark area lands on the dialog itself.
    <dialog className="panel" ref={dialog} aria-labelledby="details" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div className="inside">
        <div className="between"><h2>Creator details</h2><button onClick={() => dialog.current?.close()}>Close</button></div>
        <div className="about-creator">
          <Avatar name={p.card.name} size="big" />
          <div>
            <h3 id="details">{p.card.name}</h3>
            <p className="soft">{p.card.handle} {p.platform && <PlatformName platform={p.platform} />}</p>
          </div>
          {p.card.quoteCents !== null && <p className="num right"><b>{formatCents(p.card.quoteCents)}</b><span className="soft">Usual rate</span></p>}
        </div>
        <p>{p.card.bio}</p>

        <div className="between score"><h2>Fit score</h2><b className="num">{Math.round(fit * 100)} of 100</b></div>
        <ul className="factors">
          {reasons.map((r) => {
            const { got, of } = points(r);
            return (
              <li key={r.factor}>
                <p className="between"><b>{FACTOR[r.factor]}</b><span className="num">{got} of {of}</span></p>
                <span className="meter" aria-hidden="true"><i style={{ width: `${r.score * 100}%` }} /></span>
                <p className="soft">{r.reason}</p>
              </li>
            );
          })}
        </ul>
        <dl className="rows">
          {p.card.workSample && (
            <div><dt>Past work</dt><dd>{p.card.workSample.url ? <a href={p.card.workSample.url} target="_blank" rel="noreferrer">{p.card.workSample.title}</a> : p.card.workSample.title}</dd></div>
          )}
          <div><dt>Clashes</dt><dd>{eligibility.reasons.length ? eligibility.reasons.join(" ") : `Nothing on file that clashes with ${brand}`}</dd></div>
          {warnings.length > 0 && <div><dt>Check</dt><dd>{warnings.join(" ")}</dd></div>}
          {p.card.savedNotes.length > 0 && <div><dt>Your notes</dt><dd>{p.card.savedNotes.map((n) => <p key={n}>{n}</p>)}</dd></div>}
        </dl>
        {actions.length > 0 && (
          <div className="acts">
            {actions.map((a) => <button key={a.kind} aria-label={a.name} disabled={busy} onClick={() => { dialog.current?.close(); onAct(a.kind); }}>{a.label}</button>)}
          </div>
        )}
      </div>
    </dialog>
  );
}
