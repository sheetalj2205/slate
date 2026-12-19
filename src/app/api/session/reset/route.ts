import { cookies } from "next/headers";
import { z } from "zod";
import { getDb } from "@/db/client";
import { resetSession } from "@/db/seed";
import { route, SESSION_COOKIE } from "@/server/http";

const ResetRequest = z.object({ start: z.enum(["crm", "imported"]).default("crm") });

/**
 * New clean demo. { start: "crm" } (default) opens at the pretend CRM with
 * nothing imported. { start: "imported" } also imports the Northline deal.
 */
export const POST = route(async (req: Request) => {
  const text = await req.text();
  const { start } = ResetRequest.parse(text ? JSON.parse(text) : {});
  const jar = await cookies();
  const id = jar.get(SESSION_COOKIE)?.value ?? crypto.randomUUID();
  const result = await resetSession(getDb(), id, start);
  jar.set(SESSION_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
  return result;
});
