import type { OfferStatus, SaveOption, SaveOptionsResponse } from "@/contracts";
import { formatCents as fmt } from "@/lib/money";
import { lineupFor, type OfferRow, type State } from "../state";

const listNames = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

function saidYesAt(o: OfferRow | undefined, feeCents: number) {
  if (!o || o.feeCents !== feeCents) return false;
  const st = o.status as OfferStatus;
  return st === "said_yes" || (st === "standby" && o.saidYesAt != null);
}

function optionId(o: Omit<SaveOption, "id">) {
  return [o.kind, o.creatorId ?? "none", o.newTotalCents, o.offerFeeCents ?? 0, o.newCapCents ?? "none"].join(":");
}

/**
 * Ways to save the deal when a spot is open after someone left or after a
 * booking. All wording is fixed text from code, never creator messages or AI
 * output. Computing options saves and sends nothing.
 */
export async function computeSaveOptions(s: State): Promise<SaveOptionsResponse> {
  const name = (id: string) => s.creators.find((c) => c.id === id)?.name ?? "Unknown";
  const cap = s.camp.capCents;
  const setAside = s.allocations.reduce((sum, a) => sum + a.amountCents, 0);
  const used = setAside + s.camp.fixedCostsCents;
  const left = cap == null ? null : cap - used;
  const openSlots = s.slots.filter((x) => !s.allocations.some((a) => a.slotId === x.id));
  const leavers = s.current.filter((o) => o.status === "withdrawn").map((o) => name(o.creatorId));
  const atRisk = openSlots.length > 0 && (s.allocations.length > 0 || leavers.length > 0);
  if (!atRisk) return { situation: null, usedCents: used, leftCents: left, options: [] };

  const lineup = await lineupFor(s);
  const brand = s.camp.brief.brand.value ?? "the brand";
  const total = s.slots.length;
  const who = leavers.length ? `${listNames(leavers)} can no longer post.` : `${openSlots.length} of ${total} spots ${openSlots.length === 1 ? "is" : "are"} still open.`;
  const options: SaveOption[] = [];
  const add = (o: Omit<SaveOption, "id">) => options.push({ ...o, id: optionId(o) });
  const current = (creatorId: string) => s.current.find((o) => o.creatorId === creatorId);
  const deliverableOf = (creatorId: string) => {
    const o = current(creatorId);
    return s.slots.find((x) => x.id === o?.slotId)?.deliverable ?? openSlots[0].deliverable;
  };
  let gapCents = 0;

  if (lineup.best) {
    // Someone still in fits under the cap.
    const picks = lineup.best.picks.filter((p) => !p.locked);
    const allSaidYes = picks.every((p) => saidYesAt(current(p.creatorId), p.feeCents));
    const names = listNames(picks.map((p) => p.creatorName));
    const one = picks.length === 1 ? picks[0] : null;
    add({
      kind: "use_backup",
      summary: allSaidYes ? `Book ${names}, who already said yes` : `Ask ${names} to take the open spot`,
      creatorId: one?.creatorId ?? null,
      creatorName: one?.creatorName ?? (names || null),
      gapCents: 0,
      newTotalCents: lineup.best.totalCents,
      newCapCents: cap,
      offerFeeCents: picks.reduce((sum, p) => sum + p.feeCents, 0),
      needsYesFrom: allSaidYes ? null : "creator",
      draftMessage: allSaidYes
        ? null
        : `Hi ${names}, a ${one ? deliverableOf(one.creatorId) : "spot"} is open on the ${brand} campaign. Please review the offer and confirm if it works for you.`,
    });
  } else if (lineup.gap?.lineup && (lineup.gap.overCapCents ?? 0) > 0 && cap != null) {
    // The cheapest way to fill every spot is over the cap.
    gapCents = lineup.gap.overCapCents!;
    const picks = lineup.gap.lineup.picks.filter((p) => !p.locked);
    const names = listNames(picks.map((p) => p.creatorName));
    const one = picks.length === 1 ? picks[0] : null;
    const newTotal = lineup.gap.lineup.totalCents;
    add({
      kind: "raise_budget",
      summary: `Ask the brand for ${fmt(gapCents)} more`,
      creatorId: one?.creatorId ?? null,
      creatorName: one?.creatorName ?? names,
      gapCents,
      newTotalCents: newTotal,
      newCapCents: newTotal,
      offerFeeCents: picks.reduce((sum, p) => sum + p.feeCents, 0),
      needsYesFrom: "brand",
      draftMessage: `${who} To keep all ${total} videos, ${names} can post for ${fmt(gapCents)} more than the agreed budget. The new total would be ${fmt(newTotal)}. Do you agree?`,
    });
    if (one) {
      const fee = one.feeCents - gapCents;
      const min = s.creators.find((c) => c.id === one.creatorId)?.minFeeCents ?? null;
      if (fee > 0 && (min == null || fee >= min)) {
        add({
          kind: "lower_offer",
          summary: `Offer ${one.creatorName} ${fmt(fee)}`,
          creatorId: one.creatorId,
          creatorName: one.creatorName,
          gapCents,
          newTotalCents: newTotal - gapCents,
          newCapCents: cap,
          offerFeeCents: fee,
          needsYesFrom: "creator",
          draftMessage: `Hi ${one.creatorName}, a ${deliverableOf(one.creatorId)} spot is open on the ${brand} campaign. We can offer ${fmt(fee)}. This new offer replaces your earlier one.`,
        });
      }
    }
  } else if (lineup.gap) {
    gapCents = lineup.gap.overCapCents ?? 0;
  }

  // Anyone who already said yes can fill an open spot on their platform now, even while the rest
  // of a full set hasn't answered, or when no full set exists at all.
  {
    const covered = new Set(options.filter((o) => o.needsYesFrom === null).flatMap((o) => (lineup.best?.picks ?? []).filter((p) => !p.locked).map((p) => p.creatorId).concat(o.creatorId ?? [])));
    const allocated = new Set(s.allocations.map((a) => a.offerId));
    let room = left;
    const taken = new Set<string>();
    for (const o of s.current) {
      if (allocated.has(o.id) || covered.has(o.creatorId) || !saidYesAt(o, o.feeCents)) continue;
      const platform = s.slots.find((x) => x.id === o.slotId)?.platform;
      const spot = openSlots.find((x) => !taken.has(x.id) && (x.id === o.slotId || x.platform === platform));
      if (!spot || (room != null && o.feeCents > room)) continue;
      taken.add(spot.id);
      if (room != null) room -= o.feeCents;
      add({
        kind: "use_backup",
        summary: `Book ${name(o.creatorId)}, who already said yes`,
        creatorId: o.creatorId,
        creatorName: name(o.creatorId),
        gapCents: 0,
        newTotalCents: used + o.feeCents,
        newCapCents: cap,
        offerFeeCents: o.feeCents,
        needsYesFrom: null,
        draftMessage: null,
      });
    }
  }

  // Going ahead with fewer videos needs at least one booked video.
  if (s.allocations.length > 0 && openSlots.length < total) {
    const keep = total - openSlots.length;
    add({
      kind: "fewer_videos",
      summary: `Go ahead with ${keep} video${keep === 1 ? "" : "s"}`,
      creatorId: null,
      creatorName: null,
      gapCents,
      newTotalCents: used,
      newCapCents: cap,
      offerFeeCents: null,
      needsYesFrom: "brand",
      draftMessage: `${who} We can go ahead with ${keep} video${keep === 1 ? "" : "s"} instead of ${total}, for ${fmt(used)} in total. Do you agree?`,
    });
  }

  const PLATFORM_NAME: Record<string, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube" };
  const gapText = lineup.gap?.explanation
    ? ` ${lineup.gap.explanation.replace(/\.$/, "").replace(/\b(tiktok|instagram|youtube)\b/g, (m) => PLATFORM_NAME[m])}.`
    : "";
  const situation = `${who} ${fmt(used)} is used${left == null ? "" : ` and ${fmt(left)} is left`}.${gapText}`;
  return { situation, usedCents: used, leftCents: left, options };
}
