import { cookies } from "next/headers";
import { getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import { route, SESSION_COOKIE } from "@/server/http";

/** New clean demo. Keeps the judge's session cookie, or creates one. */
export const POST = route(async () => {
  const jar = await cookies();
  const id = jar.get(SESSION_COOKIE)?.value ?? crypto.randomUUID();
  const result = await resetSession(getDb(), id);
  jar.set(SESSION_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
  return result;
});
