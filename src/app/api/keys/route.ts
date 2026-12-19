import { cookies } from "next/headers";
import { createApiKey } from "@/server/apiKeys";
import { ApiFailure } from "@/server/errors";
import { route, SESSION_COOKIE } from "@/server/http";

/**
 * Makes an SDK key for the current demo session. Needs the app's session
 * cookie: a key cannot make more keys. The key is shown once.
 */
export const POST = route(async () => {
  const id = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!id) throw new ApiFailure(401, "forbidden", "No demo session. Call POST /api/session/reset first.");
  return createApiKey(id);
});
