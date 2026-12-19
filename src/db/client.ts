import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;

type Db = ReturnType<typeof drizzle<typeof schema>>;

const globalForDb = globalThis as unknown as { slateSql?: postgres.Sql; slateDb?: Db };

function make(): Db {
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");
  const sqlClient = globalForDb.slateSql ?? postgres(url, { max: 5, prepare: false });
  globalForDb.slateSql = sqlClient;
  return drizzle(sqlClient, { schema });
}

/** Lazily created so importing this module never needs a database. */
export function getDb(): Db {
  if (!globalForDb.slateDb) globalForDb.slateDb = make();
  return globalForDb.slateDb;
}

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

export async function closeDb() {
  await globalForDb.slateSql?.end({ timeout: 5 });
  globalForDb.slateSql = undefined;
  globalForDb.slateDb = undefined;
}
