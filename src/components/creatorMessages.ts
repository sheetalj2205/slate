import type { CreatorOfferView, Reuse, Terms } from "@/contracts";
import { findAmounts, formatCents } from "@/lib/money";
import { shortDate } from "./format";

/** What each one-tap button sends. The creator sees these words before or right after sending. */
export const TAP = {
  interested: "I'm interested in this one.",
  decline: "No thanks, I'll pass on this one.",
  stop: "No thanks. Please do not contact me again.",
  dropOut: "I need to pull out.",
} as const;

const OPEN = "Not agreed yet";
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function reuseText(r: Reuse | null): string {
  if (!r) return OPEN;
  if (!r.channels.length) return "No reuse";
  const time = r.days === null ? "length not agreed" : `${r.days} days${r.startDate ? ` from ${shortDate(r.startDate)}` : ""}`;
  return [capital(r.channels.join(" and ")), r.territory ?? "country not agreed", time].join(", ");
}
const adsText = (allowed: boolean | null) => (allowed === null ? OPEN : allowed ? "Allowed" : "Not included");

/** Every term of an offer, in plain words. Unknown terms say so. */
export function termRows(t: Terms): Array<[label: string, value: string]> {
  return [
    ["Work", t.deliverable ?? OPEN],
    ["Post on", t.postDate ? shortDate(t.postDate) : OPEN],
    ["Rounds of changes", t.revisions === null ? OPEN : String(t.revisions)],
    ["Reuse", reuseText(t.reuse)],
    ["Paid ads", adsText(t.adsAllowed)],
    ["Exclusivity", t.exclusivity ?? OPEN],
    ["Who approves", t.approver ?? OPEN],
    ["Edits", t.editsAllowed ?? OPEN],
    ["Ad label", t.disclosure ?? OPEN],
    ["If cancelled", t.cancellation ?? OPEN],
    ["Payment", t.paymentTrigger ?? OPEN],
  ];
}

const FIELD: Record<string, [label: string, show: (v: string) => string]> = {
  "Creator fee": ["Total fee", (v) => v],
  postDate: ["Post on", shortDate],
  deliverable: ["Work", (v) => v],
  revisions: ["Rounds of changes", (v) => v],
  adsAllowed: ["Paid ads", (v) => adsText(v === "true")],
  exclusivity: ["Exclusivity", (v) => v],
  reuse: ["Reuse", (v) => reuseText(JSON.parse(v) as Reuse)],
};

/** The server sends changed terms as raw values. This turns them into words. */
export function changeRows(changes: NonNullable<CreatorOfferView["stale"]>["changes"]): Array<[label: string, from: string, to: string]> {
  return changes.map(({ field, from, to }) => {
    const [label, show] = FIELD[field] ?? [field, (v: string) => v];
    const words = (v: string) => (v === "unknown" ? OPEN : show(v));
    return [label, words(from), words(to)];
  });
}

export type Changes = { feeDollars: string; postDate: string; reuseDays: string; noAds: boolean; note: string };

export const feeNumber = (s: string) => Number(s.replace(/[$,\s]/g, ""));

/** One message from the form. It's plain text, so it goes through the same reader as a typed reply. */
export function changeMessage(c: Changes): string {
  const parts: string[] = [];
  if (c.feeDollars.trim()) parts.push(`My price would be ${formatCents(Math.round(feeNumber(c.feeDollars) * 100))}.`);
  if (c.postDate) {
    const day = new Date(`${c.postDate}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
    parts.push(`I'd like to post on ${day} instead.`);
  }
  if (c.reuseDays.trim()) parts.push(`Only ${Number(c.reuseDays)} days of reuse.`);
  if (c.noAds) parts.push("No paid ads.");
  if (c.note.trim()) parts.push(c.note.trim());
  return parts.join(" ");
}

/** Numbers in a spoken message that the creator must check: "fifteen" and "fifty" sound alike. */
export function numbersToCheck(text: string): string[] {
  const amounts = findAmounts(text);
  const rest = amounts.reduce((t, a) => t.replace(a.quote, " "), text);
  const words = rest.match(/\b(?:thir|four|fif|six|seven|eigh|nine)teen\b|\b(?:thir|for|fif|six|seven|eigh|nine)ty\b/gi) ?? [];
  return [...new Set([...amounts.map((a) => (a.ok ? formatCents(a.cents) : a.quote)), ...words.map((w) => w.toLowerCase())])];
}
