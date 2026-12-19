import type { LineupResponse, ScoredCreator } from "@/contracts";
import { checkEligibility } from "./eligibility";
import { scoreCreator } from "./scoring";
import { findGap, solve, type SolvedLineup } from "./solver";
import type { BriefInput, CandidateInput, CreatorInput, SlotInput } from "./types";

export type LineupInput = {
  brief: BriefInput;
  slots: SlotInput[];
  creators: CreatorInput[];
  capCents: number | null;
  fixedCostsCents: number;
  /** creatorId -> current ask in cents (a counter, the current offer, or nothing to use the quote). */
  askCents?: Record<string, number>;
  /** creatorId -> slotId for booked creators. */
  locked?: Record<string, string>;
  /** Creators out of the running: declined, withdrawn, expired, or excluded by the manager. */
  out?: Record<string, string>;
  pinned?: string[];
  /** Previous best lineup, creatorId -> slotId, to prefer fewer changes. */
  previous?: Record<string, string>;
};

const toLineup = (l: SolvedLineup) => ({
  picks: l.picks.map((p) => ({
    slotId: p.slotId,
    platform: p.platform as "instagram" | "tiktok" | "youtube",
    creatorId: p.creatorId,
    creatorName: p.name,
    feeCents: p.feeCents,
    fit: p.fit,
    locked: p.locked,
    changeReason: null as string | null,
  })),
  feesCents: l.feesCents,
  totalCents: l.totalCents,
});

/** Score, filter and solve. Same function for the app, tests and Arena. */
export async function buildLineup(input: LineupInput): Promise<LineupResponse> {
  const platforms = [...new Set(input.slots.map((s) => s.platform))];
  const scored: ScoredCreator[] = [];
  const candidates: CandidateInput[] = [];

  for (const c of input.creators) {
    const elig = checkEligibility(c, input.brief, { platforms });
    const platform = c.platforms.find((p) => platforms.includes(p)) ?? null;
    const { fit, reasons } = scoreCreator(c, input.brief, platform);
    const outReason = input.out?.[c.id];
    const eligibility =
      outReason && elig.status !== "blocked"
        ? { status: "blocked" as const, reasons: [outReason, ...elig.reasons] }
        : { status: elig.status, reasons: elig.reasons };
    scored.push({
      creatorId: c.id,
      name: c.name,
      platforms: c.platforms.filter((p): p is "instagram" | "tiktok" | "youtube" => ["instagram", "tiktok", "youtube"].includes(p)),
      fit,
      reasons,
      eligibility,
      warnings: elig.warnings,
    });
    const locked = input.locked?.[c.id] ?? null;
    if (eligibility.status === "blocked" && !locked) continue;
    if (eligibility.status === "review" && !locked && !input.pinned?.includes(c.id)) continue;
    const fee = input.askCents?.[c.id] ?? c.quoteCents;
    if (fee == null) continue; // no price, can't be planned; shown in candidates with fit
    candidates.push({
      creatorId: c.id,
      key: c.key,
      name: c.name,
      platforms: c.platforms.filter((p) => platforms.includes(p)),
      fit,
      feeCents: fee,
      lockedSlotId: locked,
      pinned: input.pinned?.includes(c.id),
    });
  }
  scored.sort((a, b) => b.fit - a.fit || a.name.localeCompare(b.name));

  const base = {
    slots: input.slots,
    candidates,
    capCents: input.capCents,
    fixedCostsCents: input.fixedCostsCents,
    previous: input.previous,
  };
  const best = await solve({ ...base, objective: "best_fit" });
  const cheapest = best.status === "optimal" ? await solve({ ...base, objective: "cheapest" }) : best;

  let gap = null;
  if (best.status === "infeasible") {
    const g = await findGap(base);
    gap = {
      overCapCents: g.overCapCents,
      explanation: g.explanation,
      lineup: g.lineup ? toLineup(g.lineup) : null,
      missingPlatforms: g.missingPlatforms as Array<"instagram" | "tiktok" | "youtube">,
    };
  }

  const bestLineup = best.status === "optimal" ? toLineup(best.lineup) : null;
  if (bestLineup && input.previous) {
    for (const p of bestLineup.picks) {
      if (input.previous[p.creatorId] === p.slotId) continue;
      const replaced = Object.entries(input.previous).find(([, s]) => s === p.slotId)?.[0];
      const who = input.creators.find((c) => c.id === replaced);
      const why = replaced ? input.out?.[replaced] ?? "a better fit within the cap" : null;
      p.changeReason = who ? `Replaces ${who.name}: ${why}` : "New pick";
    }
  }

  // Invite: the best lineup plus backups, at least one per platform, about two per slot in total.
  const picked = new Set(bestLineup?.picks.map((p) => p.creatorId) ?? []);
  const invite: LineupResponse["invite"] = (bestLineup?.picks ?? []).map((p) => ({
    creatorId: p.creatorId,
    creatorName: p.creatorName,
    role: "pick" as const,
    platform: p.platform,
  }));
  const target = Math.max(input.slots.length * 2, input.slots.length + platforms.length);
  const backupsByPlatform = platforms.map((pl) =>
    candidates
      .filter((c) => !picked.has(c.creatorId) && c.platforms.includes(pl))
      .sort((a, b) => b.fit - a.fit || a.key.localeCompare(b.key))
      .map((c) => ({ c, pl })),
  );
  const used = new Set(picked);
  for (let round = 0; invite.length < target; round++) {
    let added = false;
    for (const list of backupsByPlatform) {
      const next = list.find(({ c }) => !used.has(c.creatorId));
      if (next && invite.length < target) {
        used.add(next.c.creatorId);
        invite.push({ creatorId: next.c.creatorId, creatorName: next.c.name, role: "backup", platform: next.pl as "instagram" | "tiktok" | "youtube" });
        added = true;
      }
    }
    if (!added || round > 10) break;
  }

  const standby = candidates
    .filter((c) => !picked.has(c.creatorId))
    .sort((a, b) => b.fit - a.fit)
    .map((c) => {
      let reason = "Lower fit than the chosen creators.";
      if (bestLineup && input.capCents != null) {
        const samePlatform = bestLineup.picks.find((p) => c.platforms.includes(p.platform) && !p.locked);
        if (samePlatform && c.fit > samePlatform.fit) {
          const total = bestLineup.totalCents - samePlatform.feeCents + c.feeCents;
          if (total > input.capCents) reason = `Better fit, but the total would be ${fmt(total)} against a ${fmt(input.capCents)} cap.`;
        }
      }
      return { creatorId: c.creatorId, creatorName: c.name, reason };
    });

  return {
    invite,
    best: bestLineup,
    standby,
    cheapest: cheapest.status === "optimal" ? toLineup(cheapest.lineup) : null,
    gap,
    candidates: scored,
    solverStatus: best.status,
  };
}

function fmt(c: number) {
  return "$" + (c / 100).toLocaleString("en-US");
}
