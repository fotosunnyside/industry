/**
 * Contributor network + invoice isolation, against a real database (TEST_DATABASE_URL is reset).
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql } from "@/lib/db";
import { contributionAggregates } from "@/lib/data/contributions";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("contributor network", () => {
  let raw: postgres.Sql;
  let app: postgres.Sql;
  const item = randomUUID();
  const rare = randomUUID();
  const companies = Array.from({ length: 5 }, () => ({ id: randomUUID(), user: randomUUID() }));

  async function as<T>(userId: string, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return (await raw.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)`;
      await tx`set local role authenticated`;
      return fn(tx);
    })) as T;
  }

  beforeAll(async () => {
    execFileSync("npx", ["tsx", "scripts/migrate.ts", "--reset"], { env: { ...process.env, DATABASE_URL: url!, NODE_ENV: "test" }, stdio: "pipe" });
    raw = postgres(url!, { max: 1, onnotice: () => {} });
    app = createSql(url);
    await raw`insert into cost_items (id, item_code, name, cost_type, default_unit) values (${item}, 'MT-NET', 'Network item', 'MATERIAL', 'EA'), (${rare}, 'MT-RARE', 'Rare item', 'MATERIAL', 'EA')`;
    for (const [i, c] of companies.entries()) {
      await raw`insert into users (id, email) values (${c.user}, ${`u${i}@example.com`})`;
      await raw`insert into companies (id, name) values (${c.id}, ${`Co ${i}`})`;
      // Companies 0-3 opted in; company 4 did not.
      await raw`insert into company_settings (company_id, data_contribution_opt_in) values (${c.id}, ${i < 4})`;
      await raw`insert into company_members (company_id, user_id, role) values (${c.id}, ${c.user}, 'OWNER')`;
    }
    const obs = (company: string, itemId: string, price: number, extra: { demo?: boolean; source?: string; daysAgo?: number } = {}) =>
      raw`insert into pricing_observations (cost_item_id, company_id, source_type, price, unit, observed_at, is_demo)
          values (${itemId}, ${company}, ${extra.source ?? "INVOICE"}, ${price}, 'EA', now() - make_interval(days => ${extra.daysAgo ?? 10}), ${extra.demo ?? false})`;
    // Company 0 buys a lot at 10; companies 1-3 once each at 20, 30, 40. Company 4 (not opted in) at 1000.
    for (let k = 0; k < 6; k++) await obs(companies[0].id, item, 10);
    await obs(companies[1].id, item, 20);
    await obs(companies[2].id, item, 30);
    await obs(companies[3].id, item, 40);
    await obs(companies[4].id, item, 1000);
    // Excluded: demo, too old, company-entered (not a transaction).
    await obs(companies[1].id, item, 999, { demo: true });
    await obs(companies[2].id, item, 999, { daysAgo: 500 });
    await obs(companies[3].id, item, 999, { source: "COMPANY_ENTERED" });
    // Only two companies for the rare item.
    await obs(companies[0].id, rare, 5);
    await obs(companies[1].id, rare, 6);
  });

  afterAll(async () => {
    await raw?.end();
    await app?.end();
  });

  it("only uses opted-in companies' real, recent transaction prices, one vote per company", async () => {
    const rows = await app.begin((tx) => contributionAggregates(tx));
    const national = rows.find((r) => r.costItemId === item && r.regionId === null)!;
    expect(national.companies).toBe(4);
    expect(national.observations).toBe(9);
    // Median of per-company medians (10, 20, 30, 40) — the heavy buyer counts once.
    expect(national.median).toBe(25);
  });

  it("never shows an item bought by fewer than 3 companies", async () => {
    const rows = await app.begin((tx) => contributionAggregates(tx));
    expect(rows.some((r) => r.costItemId === rare)).toBe(false);
  });

  it("keeps each company's invoices private", async () => {
    const [a, b] = companies;
    await as(a.user, async (tx) => {
      const [inv] = await tx<{ id: string }[]>`insert into invoices (company_id, vendor) values (${a.id}, 'ABC') returning id`;
      await tx`insert into invoice_lines (invoice_id, company_id, line_no, description) values (${inv.id}, ${a.id}, 1, 'Shingles')`;
      await tx`insert into company_item_mappings (company_id, vendor_key, description_key, cost_item_id) values (${a.id}, 'abc', 'shingles', ${item})`;
    });
    const seen = await as(b.user, async (tx) => ({
      invoices: await tx`select id from invoices`,
      lines: await tx`select id from invoice_lines`,
      mappings: await tx`select id from company_item_mappings`,
    }));
    expect(seen).toEqual({ invoices: [], lines: [], mappings: [] });
    await expect(as(b.user, (tx) => tx`insert into invoices (company_id, vendor) values (${a.id}, 'Evil')`)).rejects.toMatchObject({ code: "42501" });
    const published = await as(a.user, (tx) => tx`select id from contribution_publications`);
    expect(published).toEqual([]);
  });
});
