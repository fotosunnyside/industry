/**
 * Applies SQL migrations in supabase/migrations in order, once each.
 * Usage: npm run db:migrate            (uses DATABASE_URL)
 *        npm run db:migrate -- --reset (drops and recreates the public schema first — local dev only)
 */
import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });
loadEnv();
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and configure it.");
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  const reset = process.argv.includes("--reset");
  try {
    if (reset) {
      if (process.env.NODE_ENV === "production") throw new Error("Refusing to reset in production");
      console.log("Resetting public schema…");
      await sql.unsafe("drop schema if exists public cascade; create schema public; grant all on schema public to public;");
    }
    await sql`create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
    const dir = path.join(process.cwd(), "supabase", "migrations");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    const applied = new Set((await sql<{ name: string }[]>`select name from public.schema_migrations`).map((r) => r.name));
    for (const f of files) {
      if (applied.has(f)) continue;
      const body = fs.readFileSync(path.join(dir, f), "utf8");
      process.stdout.write(`Applying ${f}… `);
      await sql.begin(async (tx) => {
        await tx.unsafe(body);
        await tx`insert into public.schema_migrations (name) values (${f})`;
      });
      console.log("done");
    }
    // schema_migrations is internal bookkeeping.
    await sql.unsafe("alter table public.schema_migrations enable row level security; revoke all on public.schema_migrations from authenticated, anon;");
    console.log("Migrations up to date.");
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
