import { createHmac } from "node:crypto";
import { AxeBuilder } from "@axe-core/playwright";
import { config as loadEnv } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { ADMIN, signIn } from "./helpers";

/** WCAG 2.1 A/AA (and 2.2 AA) automated checks on the pages people use most. Any violation fails the build. */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectAccessible(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const report = violations.map((v) => `${v.id} (${v.impact}): ${v.help}\n    ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join("\n    ")}`).join("\n");
  expect(violations, `${path}\n${report}`).toEqual([]);
}

async function ids() {
  loadEnv({ path: ".env.local", quiet: true });
  const sql = postgres(process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/industry", { max: 1 });
  const [est] = await sql<{ id: string }[]>`select id from estimates order by created_at limit 1`;
  const [item] = await sql<{ id: string }[]>`select id from cost_items where company_id is null order by item_code limit 1`;
  const [prop] = await sql<{ id: string; link_nonce: string }[]>`select id, link_nonce from proposals where status in ('SENT', 'VIEWED') limit 1`;
  await sql.end();
  const secret = process.env.PROPOSAL_LINK_SECRET || process.env.SESSION_SECRET!;
  const token = prop ? createHmac("sha256", secret).update(`proposal:${prop.id}:${prop.link_nonce}`).digest("base64url") : null;
  return { est: est?.id, item: item?.id, token };
}

test("public pages meet WCAG 2.1 AA", async ({ page }) => {
  const { token } = await ids();
  for (const p of ["/", "/product", "/pricing", "/cost-data", "/resources", "/terms", "/privacy", "/accessibility", "/sign-in", "/sign-up", "/forgot-password"]) await expectAccessible(page, p);
  if (token) await expectAccessible(page, `/proposal/${token}`);
});

test("contractor app meets WCAG 2.1 AA", async ({ page }) => {
  const { est, item } = await ids();
  await signIn(page);
  const pages = ["/app", "/app/new", "/app/projects", "/app/clients", "/app/catalog", "/app/invoices", "/app/assemblies", "/app/templates", "/app/proposals", "/app/price-intelligence", "/app/analytics", "/app/company", "/app/settings/estimating", "/app/settings/labor", "/app/settings/team", "/app/help", "/app/onboarding?edit=1"];
  if (est) pages.push(`/app/estimates/${est}`);
  if (item) pages.push(`/app/catalog/items/${item}`);
  for (const p of pages) await expectAccessible(page, p);
});

test("display settings (larger text, high contrast) stay accessible", async ({ page }) => {
  const { est } = await ids();
  await signIn(page);
  await page.getByRole("button", { name: "Display settings" }).first().click();
  await page.getByRole("radio", { name: "Larger" }).click();
  await page.getByLabel("High contrast").check();
  await expect(page.locator("html")).toHaveAttribute("data-text", "xlarge");
  await page.keyboard.press("Escape");
  await expectAccessible(page, "/app");
  if (est) await expectAccessible(page, `/app/estimates/${est}`);
  // The setting persists across pages.
  await page.goto("/app/projects");
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
});

test("keyboard users can skip straight to the content", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main#main")).toBeFocused();
});

test("Industry Data console meets WCAG 2.1 AA", async ({ page }) => {
  await signIn(page, ADMIN);
  for (const p of ["/admin", "/admin/quality", "/admin/assemblies", "/admin/items", "/admin/labor", "/admin/imports", "/admin/review", "/admin/contributions"]) await expectAccessible(page, p);
});
