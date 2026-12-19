import { activityView } from "@/server/activity";
import { route, sessionId, type Ctx } from "@/server/http";

/** The deal's history, newest first. Creator team only: it quotes creators and names fees. */
export const GET = route(async (_req: Request, ctx: Ctx<{ id: string }>) => activityView(await sessionId(), (await ctx.params).id));
