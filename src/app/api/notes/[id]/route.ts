import { NoteDecisionRequest } from "@/contracts";
import { decideNote } from "@/server/notes";
import { body, route, sessionId, type Ctx } from "@/server/http";

/** "Remember this for next time?": { decision: "save" | "dismiss" }. */
export const POST = route(async (req: Request, ctx: Ctx<{ id: string }>) => {
  const { decision } = await body(req, NoteDecisionRequest);
  return decideNote(await sessionId(), (await ctx.params).id, decision);
});
