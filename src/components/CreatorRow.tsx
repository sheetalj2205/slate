import { formatCents } from "@/lib/money";
import type { Person } from "./campaignPlan";
import { shortReason } from "./creatorReason";
import { Avatar, PlatformName } from "./Icons";

export type ActionKind = "details" | "book" | "pin" | "leaveOut";
/** A button for one creator. `name` is what a screen reader says, so each button is different. */
export type RowAction = { kind: ActionKind; label: string; name: string };

/** One creator in the list. Everything a manager needs to agree or disagree is visible without a click. */
export function CreatorRow({ person: p, feeCents, wasCents, status, tone, tag, faded, actions, busy, onAct }: {
  person: Person;
  feeCents: number | null;
  /** The fee on the offer, when the plan counts on a different one. */
  wasCents: number | null;
  status: string;
  tone: "quiet" | "yes" | "alert" | "booked";
  tag?: "Swapped in" | "Swapped out" | "Pinned";
  faded?: boolean;
  actions: RowAction[];
  busy: boolean;
  onAct: (kind: ActionKind) => void;
}) {
  // A blocked creator is only ever listed here if they were already invited, so the reason matters.
  const problems = p.offer && p.offer.status !== "draft" ? p.score.eligibility.reasons : [];
  return (
    <li className={faded ? "creator-row faded" : "creator-row"} data-key={p.id}>
      <Avatar name={p.card.name} />
      <div className="who">
        <h3>{p.card.name}</h3>
        {tag && <span className={tag === "Swapped out" ? "tag quiet" : "tag"}>{tag}</span>}
        <span className="handle">{p.card.handle}</span>
        {p.platform && <PlatformName platform={p.platform} />}
        <span>Fit {Math.round(p.score.fit * 100)} of 100</span>
      </div>
      <p className="fee num">
        {wasCents !== null && <><span className="hidden">Offered </span><s>{formatCents(wasCents)}</s><span className="hidden">, now asks for</span> </>}
        {feeCents === null ? "No rate" : formatCents(feeCents)}
      </p>
      <div className="reason">
        <p>{shortReason(p.score)}</p>
        {p.score.warnings.map((w) => <p key={w}><b>Check:</b> {w}</p>)}
        {problems.map((r) => <p className="alert" key={r}>{r}</p>)}
      </div>
      <p className="status"><span className={tone}>{status}</span></p>
      <div className="row-acts">
        {actions.map((a) => (
          <button className="link" key={a.kind} aria-label={a.name} disabled={busy} onClick={() => onAct(a.kind)}>{a.label}</button>
        ))}
      </div>
    </li>
  );
}
