import highsLoader from "highs";
import type { CandidateInput, SlotInput } from "./types";
import { formatCents } from "@/lib/money";

type Highs = Awaited<ReturnType<typeof highsLoader>>;
let highsPromise: Promise<Highs> | null = null;
function getHighs() {
  highsPromise ??= highsLoader();
  return highsPromise;
}

export type Pick = { slotId: string; platform: string; creatorId: string; name: string; feeCents: number; fit: number; locked: boolean };
export type SolvedLineup = { picks: Pick[]; feesCents: number; totalCents: number };

export type SolveInput = {
  slots: SlotInput[];
  candidates: CandidateInput[];
  capCents: number | null;
  fixedCostsCents: number;
  /** creatorId -> slotId of the previous best lineup, to prefer fewer changes. */
  previous?: Record<string, string>;
  objective: "best_fit" | "cheapest";
  timeLimitSeconds?: number;
};

export type SolveResult =
  | { status: "optimal"; lineup: SolvedLineup }
  | { status: "infeasible" }
  | { status: "no_result" };

/**
 * Integer program: fill every slot, one slot per creator, stay under the cap,
 * keep booked and pinned creators. Best fit first, then fewest changes, then lowest cost,
 * then stable creator key.
 */
export async function solve(input: SolveInput): Promise<SolveResult> {
  const { slots, candidates } = input;
  const vars: Array<{ name: string; c: CandidateInput; s: SlotInput }> = [];
  candidates.forEach((c, ci) =>
    slots.forEach((s, si) => {
      if (!c.platforms.includes(s.platform)) return;
      if (c.lockedSlotId && c.lockedSlotId !== s.id) return;
      vars.push({ name: `x_${ci}_${si}`, c, s });
    }),
  );
  if (slots.some((s) => !vars.some((v) => v.s.id === s.id))) return { status: "infeasible" };

  // Stable tie-break: tiny bonus that decreases with key order.
  const keyRank = new Map([...candidates].sort((a, b) => a.key.localeCompare(b.key)).map((c, i) => [c.creatorId, i]));
  const coef = (v: (typeof vars)[number]) => {
    const fitInt = Math.round(v.c.fit * 1000);
    const changed = input.previous && input.previous[v.c.creatorId] !== v.s.id ? 1 : 0;
    const tie = (keyRank.get(v.c.creatorId) ?? 0) * 1e-6;
    if (input.objective === "cheapest") {
      // Minimize cost, then prefer fit, expressed as a maximization.
      return -v.c.feeCents + fitInt * 1e-3 - tie;
    }
    return fitInt * 1000 - changed * 10 - v.c.feeCents / 1e7 - tie;
  };

  const lines: string[] = [];
  lines.push("Maximize");
  lines.push(" obj: " + vars.map((v) => `${coef(v) >= 0 ? "+" : "-"} ${Math.abs(coef(v))} ${v.name}`).join(" "));
  lines.push("Subject To");
  slots.forEach((s, si) => {
    const vs = vars.filter((v) => v.s.id === s.id);
    lines.push(` slot_${si}: ` + vs.map((v) => `+ ${v.name}`).join(" ") + " = 1");
  });
  const lockedSlots = new Set(candidates.map((c) => c.lockedSlotId).filter(Boolean));
  candidates.forEach((c, ci) => {
    const vs = vars.filter((v) => v.c.creatorId === c.creatorId);
    // A pinned creator must be picked, as long as a spot they could take is still open.
    const mustPick = c.pinned && !c.lockedSlotId && vs.some((v) => !lockedSlots.has(v.s.id));
    if (mustPick) lines.push(` pin_${ci}: ` + vs.map((v) => `+ ${v.name}`).join(" ") + " = 1");
    else if (vs.length > 1) lines.push(` cr_${ci}: ` + vs.map((v) => `+ ${v.name}`).join(" ") + " <= 1");
    if (c.lockedSlotId && vs.length === 1) lines.push(` lock_${ci}: + ${vs[0].name} = 1`);
  });
  if (input.capCents != null) {
    const budget = input.capCents - input.fixedCostsCents;
    lines.push(" budget: " + vars.map((v) => `+ ${v.c.feeCents} ${v.name}`).join(" ") + ` <= ${budget}`);
  }
  lines.push("Binary");
  lines.push(" " + vars.map((v) => v.name).join(" "));
  lines.push("End");

  const highs = await getHighs();
  let sol;
  try {
    sol = highs.solve(lines.join("\n"), { time_limit: input.timeLimitSeconds ?? 5 });
  } catch {
    return { status: "no_result" };
  }
  if (sol.Status === "Infeasible") return { status: "infeasible" };
  if (sol.Status !== "Optimal") return { status: "no_result" };

  const picks: Pick[] = vars
    .filter((v) => (sol.Columns[v.name]?.Primal ?? 0) > 0.5)
    .map((v) => ({
      slotId: v.s.id,
      platform: v.s.platform,
      creatorId: v.c.creatorId,
      name: v.c.name,
      feeCents: v.c.feeCents,
      fit: v.c.fit,
      locked: Boolean(v.c.lockedSlotId),
    }))
    .sort((a, b) => slots.findIndex((s) => s.id === a.slotId) - slots.findIndex((s) => s.id === b.slotId));
  const feesCents = picks.reduce((s, p) => s + p.feeCents, 0);
  return { status: "optimal", lineup: { picks, feesCents, totalCents: feesCents + input.fixedCostsCents } };
}

export type GapReport = {
  overCapCents: number | null;
  explanation: string;
  lineup: SolvedLineup | null;
  missingPlatforms: string[];
};

/**
 * When nothing fits under the cap, find the cheapest complete lineup and
 * report how far over it is, e.g. "$400 over with Lee".
 */
export async function findGap(input: Omit<SolveInput, "objective">, previous?: SolvedLineup | null): Promise<GapReport> {
  const missingPlatforms = [...new Set(input.slots.map((s) => s.platform))].filter((p) => {
    const need = input.slots.filter((s) => s.platform === p).length;
    const have = input.candidates.filter((c) => c.platforms.includes(p)).length;
    return have < need;
  });
  if (missingPlatforms.length) {
    return {
      overCapCents: null,
      explanation: `Not enough eligible creators for ${missingPlatforms.join(", ")}.`,
      lineup: null,
      missingPlatforms,
    };
  }
  const relaxed = await solve({ ...input, capCents: null, objective: "cheapest" });
  if (relaxed.status !== "optimal") {
    return {
      overCapCents: null,
      explanation: relaxed.status === "no_result" ? "No result found in time." : "No complete lineup exists with the creators still in.",
      lineup: null,
      missingPlatforms: [],
    };
  }
  const over = input.capCents == null ? 0 : relaxed.lineup.totalCents - input.capCents;
  const prevIds = new Set(previous?.picks.map((p) => p.creatorId) ?? []);
  const newNames = relaxed.lineup.picks.filter((p) => !p.locked && !prevIds.has(p.creatorId)).map((p) => p.name);
  const names = newNames.length ? newNames : relaxed.lineup.picks.filter((p) => !p.locked).map((p) => p.name);
  return {
    overCapCents: over,
    explanation: `${formatCents(over)} over with ${names.join(" and ")}`,
    lineup: relaxed.lineup,
    missingPlatforms: [],
  };
}
