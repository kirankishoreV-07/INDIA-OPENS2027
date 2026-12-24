/**
 * One tiny query interface over two Postgres drivers: a real server when
 * DATABASE_URL is set, and embedded PGlite (in memory) for tests, evals and
 * running the project with zero setup.
 */
import { seedDemoUsers } from "./demo";
import { SCHEMA } from "./schema";
import { seed } from "./seed";

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}

const globals = globalThis as unknown as { __db?: Promise<Db> };

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  let db: Db;
  if (url) {
    const { default: postgres } = await import("postgres");
    const sql = postgres(url, { max: 4, prepare: false, idle_timeout: 20, onnotice: () => {} });
    db = { query: async (text, params = []) => [...(await sql.unsafe(text, params as never[]))] as never };
  } else {
    if (process.env.VERCEL) throw new Error("DATABASE_URL is not set. Add a Postgres database to the project.");
    const { PGlite } = await import("@electric-sql/pglite");
    const lite = new PGlite();
    db = { query: async (text, params = []) => (await lite.query(text, params)).rows as never };
  }
  // Two cold starts can create the same table at once; the loser just tries again.
  for (let attempt = 1; ; attempt++) {
    try {
      for (const statement of SCHEMA) await db.query(statement);
      await seed(db);
      await seedDemoUsers(db);
      return db;
    } catch (e) {
      if (attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, 300 * attempt));
    }
  }
}

export function getDb(): Promise<Db> {
  globals.__db ??= connect().catch((e) => {
    globals.__db = undefined;
    throw e;
  });
  return globals.__db;
}

export async function query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await getDb()).query<T>(sql, params);
}
