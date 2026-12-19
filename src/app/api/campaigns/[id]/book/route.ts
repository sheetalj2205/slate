import { BookRequest } from "@/contracts";
import { bookCreators } from "@/server/offers/booking";
import { body, route, sessionId, type Ctx } from "@/server/http";

export const POST = route(async (req: Request, ctx: Ctx<{ id: string }>) =>
  bookCreators(await sessionId(), (await ctx.params).id, await body(req, BookRequest)),
);
