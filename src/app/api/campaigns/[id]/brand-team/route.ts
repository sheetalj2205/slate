import { buildBrandTeamView } from "@/server/export/brandTeam";
import { route, sessionId, type Ctx } from "@/server/http";

/** The brand team's view: one total, what changed, risks, what's waiting on the brand. No private fields. */
export const GET = route(async (_req: Request, ctx: Ctx<{ id: string }>) => buildBrandTeamView(await sessionId(), (await ctx.params).id));
