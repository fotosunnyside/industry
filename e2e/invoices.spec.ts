import path from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { signIn, trackErrors } from "./helpers";

test("upload a supplier invoice CSV → review matches → confirm → becomes the company's actual cost", async ({ page }) => {
  const check = trackErrors(page);
  await signIn(page);
  await page.goto("/app/invoices");
  await page.setInputFiles("#invoice-file", path.resolve("tests/fixtures/invoice-sample.csv"));
  await page.getByRole("button", { name: "Upload" }).click();
  await page.waitForURL(/\/app\/invoices\/[0-9a-f-]{36}/);

  // Exact catalog name → matched and set to Use; nails → possible match; gift card → unmatched.
  await expect(page.getByText("→ Architectural asphalt shingles")).toBeVisible();
  await expect(page.getByText("Exact name match")).toBeVisible();
  await expect(page.getByText("Not matched to an item")).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`)).toEqual([]);

  await page.fill("#vendor", "ABC Supply — Tampa");
  await page.fill("#invoiceDate", "2026-09-30");
  // Skip the lines that aren't building materials or need a closer look.
  const lines = page.locator("article");
  for (let i = 1; i < (await lines.count()); i++) await lines.nth(i).getByRole("radio", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Confirm prices" }).click();
  await expect(page.getByText(/1 price recorded/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Confirmed. These prices are part of your company's cost history.")).toBeVisible();
  check();

  const sql = postgres(process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/industry", { max: 1 });
  const rows = await sql<{ price: string; unit: string; source_type: string; vendor: string }[]>`
    select o.price, o.unit, o.source_type, o.metadata ->> 'vendor' as vendor from pricing_observations o join cost_items i on i.id = o.cost_item_id
    where i.item_code = 'MT-SHINGLE-ARCH' and o.company_id is not null and o.source_type = 'INVOICE' order by o.created_at desc limit 1`;
  const mapping = await sql`select 1 from company_item_mappings where vendor_key = 'abc supply tampa' and description_key = 'architectural asphalt shingles'`;
  await sql.end();
  expect(rows[0]).toMatchObject({ unit: "BUNDLE", source_type: "INVOICE", vendor: "ABC Supply — Tampa" });
  expect(Number(rows[0].price)).toBe(34.75);
  expect(mapping).toHaveLength(1);
});
