import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { creator, event, note } from "@/db/schema";
import type { NoteView } from "@/contracts";
import { conflict, notFound } from "./errors";

/** The manager saves or dismisses a suggested note. Nothing is kept without this. */
export async function decideNote(sessionId: string, noteId: string, decision: "save" | "dismiss"): Promise<NoteView> {
  const db = getDb();
  const [row] = await db
    .select({ n: note, name: creator.name })
    .from(note)
    .innerJoin(creator, eq(creator.id, note.creatorId))
    .where(and(eq(note.id, noteId), eq(creator.sessionId, sessionId)));
  if (!row) throw notFound("Note");
  const status = decision === "save" ? "saved" : "dismissed";
  if (row.n.status !== "suggested") {
    if (row.n.status === status) return view(row.n, row.name); // repeat of the same decision
    throw conflict("conflict", `This note was already ${row.n.status}.`);
  }
  const [updated] = await db.update(note).set({ status, decidedAt: new Date() }).where(eq(note.id, noteId)).returning();
  await db.insert(event).values({
    campaignId: row.n.campaignId,
    uniqueKey: `note.${decision}:${noteId}`,
    actor: "manager",
    type: `note.${decision}`,
    reason: row.n.text,
    result: { noteId },
  });
  return view(updated, row.name);
}

function view(n: typeof note.$inferSelect, creatorName: string): NoteView {
  return { id: n.id, creatorId: n.creatorId, creatorName, text: n.text, quote: n.quote, status: n.status, createdAt: n.createdAt.toISOString() };
}
