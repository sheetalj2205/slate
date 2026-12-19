import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { apiKey } from "@/db/schema";

const hash = (key: string) => createHash("sha256").update(key).digest("hex");

/** Makes a key for one session. The key itself is returned once and never stored. */
export async function createApiKey(sessionId: string, label = "SDK") {
  const key = `slk_${randomBytes(24).toString("base64url")}`;
  await getDb().insert(apiKey).values({ sessionId, keyHash: hash(key), label });
  return { apiKey: key, sessionId, notice: "Copy this key now. Slate stores only a hash and cannot show it again." };
}

/** The session a key acts for, or null if the key is unknown. */
export async function sessionForApiKey(key: string): Promise<string | null> {
  const [row] = await getDb().select().from(apiKey).where(eq(apiKey.keyHash, hash(key)));
  if (!row) return null;
  await getDb().update(apiKey).set({ lastUsedAt: new Date() }).where(eq(apiKey.id, row.id));
  return row.sessionId;
}
