import { similarForInterpretation } from "@/server/offers/similar";
import { route, sessionId, type Ctx } from "@/server/http";

/** Past replies like this one and how they were labelled (?k=1..5, default 3). Saves nothing. */
export const GET = route(async (req: Request, ctx: Ctx<{ id: string }>) => {
  const k = Number(new URL(req.url).searchParams.get("k") ?? 3);
  return similarForInterpretation(await sessionId(), (await ctx.params).id, Number.isInteger(k) ? Math.min(5, Math.max(1, k)) : 3);
});
