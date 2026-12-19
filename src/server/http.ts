import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { ZodError, type z } from "zod";
import { ApiFailure } from "./errors";
import { sessionForApiKey } from "./apiKeys";

export const SESSION_COOKIE = "slate_session";

/**
 * The session a request acts for: an SDK API key ("Authorization: Bearer
 * slk_...") or the app's session cookie.
 */
export async function sessionId(): Promise<string> {
  const auth = (await headers()).get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) {
    const fromKey = await sessionForApiKey(auth.slice(7).trim());
    if (!fromKey) throw new ApiFailure(401, "forbidden", "This API key is not valid.");
    return fromKey;
  }
  const id = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!id) throw new ApiFailure(401, "forbidden", "No demo session. Call POST /api/session/reset first.");
  return id;
}

/** The session id if the judge has one, else null. */
export async function optionalSessionId(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

export async function body<T extends z.ZodTypeAny>(req: Request, schema: T): Promise<z.infer<T>> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new ApiFailure(400, "bad_request", "Body must be JSON.");
  }
  return schema.parse(json);
}

/** Wraps a route so failures come back as the shared error shape. */
export function route<A extends unknown[]>(fn: (...args: A) => Promise<unknown>) {
  return async (...args: A) => {
    try {
      const result = await fn(...args);
      return result instanceof Response ? result : NextResponse.json(result);
    } catch (err) {
      unstable_rethrow(err); // Next's own signals, such as "this route is dynamic", must pass through
      if (err instanceof ApiFailure) {
        return NextResponse.json({ error: { code: err.code, message: err.message }, latest: err.latest }, { status: err.status });
      }
      if (err instanceof ZodError) {
        return NextResponse.json({ error: { code: "bad_request", message: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") } }, { status: 400 });
      }
      console.error(err);
      return NextResponse.json({ error: { code: "conflict", message: "Something went wrong. Your input was not lost; try again." } }, { status: 500 });
    }
  };
}

export type Ctx<P> = { params: Promise<P> };
