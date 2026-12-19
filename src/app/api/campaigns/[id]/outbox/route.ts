import { dispatchOutbox } from "@/server/offers/outbox";
import { route, sessionId, type Ctx } from "@/server/http";

/** Demo only: "sends" queued messages to the on-screen inbox. ?all=1 also sends future reminders. */
export const POST = route(async (req: Request, ctx: Ctx<{ id: string }>) =>
  dispatchOutbox(await sessionId(), (await ctx.params).id, { includeFuture: new URL(req.url).searchParams.get("all") === "1" }),
);
