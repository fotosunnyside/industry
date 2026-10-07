/**
 * Row Level Security integration tests against a real PostgreSQL database.
 *
 * Runs the migrations into TEST_DATABASE_URL (the schema is reset — never point
 * this at a database you care about) and verifies tenant isolation exactly the
 * way the app queries: `set local role authenticated` + JWT claims.
 *
 * Skipped when TEST_DATABASE_URL is not set.
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("row level security", () => {
  let sql: postgres.Sql;
  const ids = {
    userA: randomUUID(),
    userB: randomUUID(),
    viewerA: randomUUID(),
    admin: randomUUID(),
    companyA: randomUUID(),
    companyB: randomUUID(),
    clientA: randomUUID(),
    clientB: randomUUID(),
    item: randomUUID(),
    obs: randomUUID(),
  };

  /** Runs fn as the given user under RLS, like withTenant() in the app. */
  async function as<T>(userId: string, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return (await sql.begin(async (tx) => {
      const claims = JSON.stringify({ sub: userId, role: "authenticated" });
      await tx`select set_config('request.jwt.claims', ${claims}, true), set_config('request.jwt.claim.sub', ${userId}, true)`;
      await tx`set local role authenticated`;
      return fn(tx);
    })) as T;
  }

  /** Expects the statement to be refused by RLS / privileges. */
  async function denied(p: Promise<unknown>) {
    await expect(p).rejects.toMatchObject({ code: expect.stringMatching(/^(42501|P0001)$/) });
  }

  beforeAll(async () => {
    execFileSync("npx", ["tsx", "scripts/migrate.ts", "--reset"], { env: { ...process.env, DATABASE_URL: url!, NODE_ENV: "test" }, stdio: "pipe" });
    sql = postgres(url!, { max: 1, onnotice: () => {} });
    await sql`insert into users (id, email) values (${ids.userA}, 'a@example.com'), (${ids.userB}, 'b@example.com'), (${ids.viewerA}, 'v@example.com'), (${ids.admin}, 'admin@example.com')`;
    await sql`insert into platform_admins (user_id) values (${ids.admin})`;
    await sql`insert into companies (id, name) values (${ids.companyA}, 'Company A'), (${ids.companyB}, 'Company B')`;
    await sql`insert into company_settings (company_id) values (${ids.companyA}), (${ids.companyB})`;
    await sql`insert into company_members (company_id, user_id, role) values (${ids.companyA}, ${ids.userA}, 'OWNER'), (${ids.companyB}, ${ids.userB}, 'OWNER'), (${ids.companyA}, ${ids.viewerA}, 'VIEWER')`;
    await sql`insert into clients (id, company_id, first_name) values (${ids.clientA}, ${ids.companyA}, 'Alice'), (${ids.clientB}, ${ids.companyB}, 'Bob')`;
    await sql`insert into cost_items (id, item_code, name, cost_type, default_unit) values (${ids.item}, 'MT-TEST', 'Test item', 'MATERIAL', 'EA')`;
    await sql`insert into company_cost_items (company_id, cost_item_id, unit_cost, unit) values (${ids.companyA}, ${ids.item}, 10, 'EA'), (${ids.companyB}, ${ids.item}, 12, 'EA')`;
    await sql`insert into pricing_observations (id, cost_item_id, source_type, price, unit) values (${ids.obs}, ${ids.item}, 'SUPPLIER', 9.5, 'EA')`;
    await sql`insert into assemblies (code, name, trade_key, estimate_unit, primary_input, status) values
      ('T-PUBLISHED', 'Published', 'general', 'SF', 'area_sf', 'PUBLISHED'), ('T-DRAFT', 'Draft', 'general', 'SF', 'area_sf', 'DRAFT')`;
    await sql`insert into local_credentials (user_id, password_hash) values (${ids.userA}, 'x')`;
    await sql`insert into catalog_review_queue (item_type, payload) values ('IMPORT_ROW', '{}')`;
  });

  afterAll(async () => {
    await sql?.end();
  });

  it("only shows a company its own clients", async () => {
    const rows = await as(ids.userA, (tx) => tx<{ id: string }[]>`select id from clients`);
    expect(rows.map((r) => r.id)).toEqual([ids.clientA]);
    const direct = await as(ids.userA, (tx) => tx`select id from clients where id = ${ids.clientB}`);
    expect(direct).toHaveLength(0);
  });

  it("blocks writing into another company", async () => {
    await denied(as(ids.userA, (tx) => tx`insert into clients (company_id, first_name) values (${ids.companyB}, 'Mallory')`));
    const updated = await as(ids.userA, (tx) => tx`update clients set first_name = 'Hacked' where id = ${ids.clientB} returning id`);
    expect(updated).toHaveLength(0);
    const [b] = await sql<{ first_name: string }[]>`select first_name from clients where id = ${ids.clientB}`;
    expect(b.first_name).toBe("Bob");
  });

  it("keeps company costs private", async () => {
    const rows = await as(ids.userB, (tx) => tx<{ unit_cost: string }[]>`select unit_cost from company_cost_items`);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].unit_cost)).toBe(12);
  });

  it("makes viewers read-only", async () => {
    const rows = await as(ids.viewerA, (tx) => tx`select id from clients`);
    expect(rows).toHaveLength(1);
    await denied(as(ids.viewerA, (tx) => tx`insert into clients (company_id, first_name) values (${ids.companyA}, 'Nope')`));
  });

  it("lets only Industry admins write shared catalog data", async () => {
    await denied(as(ids.userA, (tx) => tx`insert into cost_items (item_code, name, cost_type, default_unit) values ('MT-EVIL', 'Evil', 'MATERIAL', 'EA')`));
    await as(ids.admin, (tx) => tx`insert into cost_items (item_code, name, cost_type, default_unit) values ('MT-ADMIN', 'Admin item', 'MATERIAL', 'EA')`);
    const [row] = await sql`select count(*)::int as n from cost_items where item_code = 'MT-ADMIN'`;
    expect(row.n).toBe(1);
  });

  it("hides unpublished Industry assemblies from companies", async () => {
    const rows = await as(ids.userA, (tx) => tx<{ code: string }[]>`select code from assemblies order by code`);
    expect(rows.map((r) => r.code)).toEqual(["T-PUBLISHED"]);
    const adminRows = await as(ids.admin, (tx) => tx`select code from assemblies`);
    expect(adminRows).toHaveLength(2);
  });

  it("keeps price observations append-only", async () => {
    await expect(as(ids.admin, (tx) => tx`update pricing_observations set price = 1 where id = ${ids.obs}`)).rejects.toThrow(/append-only/);
    await as(ids.admin, (tx) => tx`update pricing_observations set verification_status = 'VERIFIED' where id = ${ids.obs}`);
    const touched = await as(ids.userA, (tx) => tx`update pricing_observations set verification_status = 'REJECTED' where id = ${ids.obs} returning id`);
    expect(touched).toHaveLength(0);
  });

  it("never exposes credentials or admin queues to tenants", async () => {
    await denied(as(ids.userA, (tx) => tx`select * from local_credentials`));
    const queue = await as(ids.userA, (tx) => tx`select id from catalog_review_queue`);
    expect(queue).toHaveLength(0);
  });

  it("refuses document numbers for another company", async () => {
    await expect(as(ids.userA, (tx) => tx`select next_document_number(${ids.companyB}, 'ESTIMATE')`)).rejects.toThrow();
    const [own] = await as(ids.userA, (tx) => tx<{ n: string }[]>`select next_document_number(${ids.companyA}, 'ESTIMATE') as n`);
    expect(own.n).toBeTruthy();
  });
});
