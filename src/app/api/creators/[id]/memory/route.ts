import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { creator } from "@/db/schema";
import { memoryFor } from "@/server/creatorMemory";
import { notFound } from "@/server/errors";
import { route, sessionId, type Ctx } from "@/server/http";

/** What Slate remembers about a creator: the notes the manager saved, most recent first. */
export const GET = route(async (_req: Request, ctx: Ctx<{ id: string }>) => {
  const sid = await sessionId();
  const { id } = await ctx.params;
  const db = getDb();
  const [c] = await db.select({ id: creator.id, name: creator.name }).from(creator).where(and(eq(creator.id, id), eq(creator.sessionId, sid)));
  if (!c) throw notFound("Creator");
  return { creatorId: c.id, creatorName: c.name, notes: await memoryFor(db, c.id) };
});
