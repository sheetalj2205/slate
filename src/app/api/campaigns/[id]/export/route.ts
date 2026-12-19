import { approveBrandExport, latestBrandExport } from "@/server/export/brandView";
import { route, sessionId, type Ctx } from "@/server/http";

/** The manager approves a brand view. Only allowlisted fields are included. */
export const POST = route(async (_req: Request, ctx: Ctx<{ id: string }>) => approveBrandExport(await sessionId(), (await ctx.params).id));

/** The latest approved brand view, marked stale if anything changed since. */
export const GET = route(async (_req: Request, ctx: Ctx<{ id: string }>) => latestBrandExport(await sessionId(), (await ctx.params).id));
