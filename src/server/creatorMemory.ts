import { and, desc, eq, sql } from "drizzle-orm";
import type { DbOrTx } from "@/db/client";
import { note } from "@/db/schema";
import type { OpenQuestion, TermEdit } from "@/contracts";

/**
 * Creator memory: the notes the manager saved for a creator. A suggested note
 * counts only once the manager saves it (status "saved"); suggested and
 * dismissed notes are never used.
 *
 * Kept in Slate's own database, per creator. Adaption's agentic memory is kept
 * per API-key user and per stack, so it would mix every creator's facts.
 */
export type MemoryNote = {
  id: string;
  text: string;
  quote: string | null;
  /** When the manager saved it (ISO). */
  savedAt: string;
};

export const MEMORY_LIMIT = 8;

/** The creator's saved notes, most recently saved first, at most `limit`. */
export async function memoryFor(db: DbOrTx, creatorId: string, limit = MEMORY_LIMIT): Promise<MemoryNote[]> {
  const rows = await db
    .select()
    .from(note)
    .where(and(eq(note.creatorId, creatorId), eq(note.status, "saved")))
    .orderBy(desc(sql`coalesce(${note.decidedAt}, ${note.createdAt})`), desc(note.createdAt))
    .limit(limit);
  return rows.map((n) => ({ id: n.id, text: n.text, quote: n.quote, savedAt: (n.decidedAt ?? n.createdAt).toISOString() }));
}

type KnownNote = { text: string; quote?: string | null };

/** Case, whitespace and punctuation do not make a note new. */
const noteKey = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Drops suggested notes the creator's memory already has. */
export function dropKnownNotes(suggested: OpenQuestion[], memory: readonly KnownNote[] | undefined): OpenQuestion[] {
  if (!memory?.length) return suggested;
  const known = new Set(memory.map((m) => noteKey(m.text)));
  return suggested.filter((n) => !known.has(noteKey(n.text)));
}

const tidy = (s: string) => s.replace(/[\u2018\u2019]/g, "'");

/** "No paid ads", "Never does ads", "Won't allow paid ads", "Does not run ads". */
const NO_ADS =
  /\b(no|never|not|don't|doesn't|won't|will not|does not|do not)\s+(do\s+|does\s+|did\s+|run\s+|runs\s+|allow\s+|allows\s+|want\s+|wants\s+|accept\s+|accepts\s+)?(any\s+)?(paid\s+)?(ads|advertising|ad usage|ad campaigns)\b/i;

const CHANNELS: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", "tik tok": "TikTok", youtube: "YouTube" };
const CHANNEL_RE = /\b(instagram|tik ?tok|youtube)\b/gi;

/** The channels an "only" note limits the creator to ("Instagram only"), or null. */
function onlyChannels(text: string): Set<string> | null {
  const t = tidy(text);
  if (!/\bonly\b/i.test(t) || /\bnot only\b/i.test(t)) return null;
  const found = [...t.matchAll(CHANNEL_RE)].map((m) => CHANNELS[m[1].toLowerCase()]);
  return found.length ? new Set(found) : null;
}

/**
 * Deterministic checks of a reply's edits against what the manager confirmed
 * about the creator. Only a few clear patterns; anything else is left alone.
 */
export function memoryConflicts(edits: readonly TermEdit[], memory: readonly KnownNote[] | undefined): string[] {
  if (!memory?.length) return [];
  const reasons: string[] = [];
  const conflict = (n: KnownNote) => reasons.push(`This reply conflicts with what we know about the creator: "${n.text}"`);
  for (const n of memory) {
    if (NO_ADS.test(tidy(n.text)) && edits.some((e) => e.field === "adsAllowed" && e.value === true)) {
      conflict(n);
      continue;
    }
    const only = onlyChannels(n.text);
    if (only) {
      const asked = edits.filter((e) => e.field === "reuseChannels").flatMap((e) => (Array.isArray(e.value) ? e.value : [String(e.value)]));
      const outside = asked.map((c) => CHANNELS[c.trim().toLowerCase()]).filter((c) => c && !only.has(c));
      if (outside.length) conflict(n);
    }
  }
  return [...new Set(reasons)];
}
