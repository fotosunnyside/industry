import "server-only";
import postgres from "postgres";

/**
 * PostgreSQL access.
 *
 * - withTenant(): runs inside a transaction as role `authenticated` with the
 *   signed-in user's id in request.jwt.claims, so Row Level Security policies
 *   decide what each query can see. Use this for all user-facing data access.
 * - withService(): runs as the connection owner (bypasses RLS). Only for code
 *   paths that perform their own authorization: public proposal pages (secure
 *   token), Industry admin console (platform admin check), auth flows, seeds.
 */

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;

const globalForDb = globalThis as unknown as { __industrySql?: postgres.Sql };

export function createSql(url = process.env.DATABASE_URL): postgres.Sql {
  if (!url) {
    throw new Error("DATABASE_URL is not configured. See .env.example.");
  }
  return postgres(url, {
    max: Number(process.env.DATABASE_POOL_SIZE ?? 10),
    idle_timeout: 20,
    prepare: process.env.DATABASE_PREPARE !== "false",
    onnotice: () => {},
    transform: { column: { from: postgres.toCamel }, undefined: null },
    types: {
      numeric: {
        to: 1700,
        from: [1700],
        serialize: (x: number) => String(x),
        parse: (x: string) => Number(x),
      },
      bigint: {
        to: 20,
        from: [20],
        serialize: (x: number) => String(x),
        parse: (x: string) => Number(x),
      },
      date: {
        to: 1082,
        from: [1082],
        serialize: (x: string) => x,
        parse: (x: string) => x,
      },
    },
  });
}

export function sql(): postgres.Sql {
  if (!globalForDb.__industrySql) globalForDb.__industrySql = createSql();
  return globalForDb.__industrySql;
}

export async function withTenant<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return (await sql().begin(async (tx) => {
    const claims = JSON.stringify({ sub: userId, role: "authenticated" });
    await tx`select set_config('request.jwt.claims', ${claims}, true), set_config('request.jwt.claim.sub', ${userId}, true)`;
    await tx`set local role authenticated`;
    return fn(tx);
  })) as T;
}

export async function withService<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return (await sql().begin(async (tx) => fn(tx))) as T;
}
