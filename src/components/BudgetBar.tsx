import type { CampaignView } from "@/contracts";
import { formatCents } from "@/lib/money";
import { listNames, type Board } from "./replyPlan";

/** The budget as one line: each creator is as long as their fee. The text under it says the same. */
export function BudgetBar({ campaign, board, notes }: { campaign: CampaignView; board: Board; notes: string[] }) {
  const fixed = campaign.money.fixedCostsCents;
  const { picks, totalCents, capCents } = board;
  const left = capCents === null ? 0 : capCents - totalCents;
  const fees = picks.reduce((sum, p) => sum + p.feeCents, 0);
  const limitAt = capCents === null ? null : Math.min(100, (capCents / Math.max(totalCents, capCents)) * 100);
  return (
    <div className="budget num">
      <div className="bar" aria-hidden="true">
        {picks.map((p) => <i key={p.key} style={{ flexGrow: p.feeCents }} />)}
        {fixed > 0 && <i className="costs" style={{ flexGrow: fixed }} />}
        {left > 0 && <i className="left" style={{ flexGrow: left }} />}
        {limitAt !== null && <span className="limit" style={{ left: `${limitAt}%` }} />}
      </div>
      <ul>
        {picks.length > 0 && <li className="key">{listNames(picks.map((p) => p.name))} {formatCents(fees)}</li>}
        {fixed > 0 && <li className="key costs">Other costs {formatCents(fixed)}</li>}
        {left > 0 && <li className="key left">{formatCents(left)} left</li>}
        {notes.map((n) => <li key={n}>{n}</li>)}
        {capCents !== null && <li className="end">Budget limit {formatCents(capCents)}</li>}
      </ul>
    </div>
  );
}
