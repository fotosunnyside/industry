import { expect, test } from "@playwright/test";
import { createHmac } from "node:crypto";
import { config as loadEnv } from "dotenv";
import postgres from "postgres";
import { ADMIN, signIn, trackErrors } from "./helpers";

test("marketing site leads to sign up", async ({ page }) => {
  const check = trackErrors(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto("/pricing");
  await expect(page.getByText("Pro").first()).toBeVisible();
  for (const path of ["/terms", "/privacy"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.locator("h1")).toBeVisible();
  }
  check();
});

test("signed-out users are sent to sign in", async ({ page }) => {
  await page.goto("/app/projects");
  await expect(page).toHaveURL(/\/sign-in\?next=/);
});

test("describe a job → confirm scope → priced estimate", async ({ page }) => {
  const check = trackErrors(page);
  await signIn(page);
  await expect(page).toHaveURL(/\/app$/);
  await page.goto("/app/new");
  await page.fill("textarea", "Replace a 6 ft vinyl privacy fence, about 120 linear feet with one 4 ft gate.");
  await page.click("text=BUILD MY ESTIMATE");
  await expect(page.getByText("Here's what we found.")).toBeVisible({ timeout: 60_000 });
  await page.fill("#projectName", `E2E Fence ${Date.now()}`);
  await page.click("text=No client yet");
  await page.click("text=BUILD ESTIMATE");
  await page.waitForURL(/\/app\/estimates\//, { timeout: 60_000 });
  await expect(page.getByText("Customer price").first()).toBeVisible();
  // Every number in the workspace comes from the Cost Engine; demo prices are labeled.
  await expect(page.getByText("DEMO DATA").first()).toBeVisible();
  check();
});

test("core app pages render", async ({ page }) => {
  const check = trackErrors(page);
  await signIn(page);
  for (const path of ["/app/projects", "/app/clients", "/app/catalog", "/app/invoices", "/app/assemblies", "/app/templates", "/app/proposals", "/app/price-intelligence", "/app/analytics", "/app/company", "/app/settings/estimating", "/app/help"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
  }
  check();
});

test("customer can view and accept a proposal; PDF downloads", async ({ page, request }) => {
  const sql = postgres(process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/industry", { max: 1 });
  const [row] = await sql<{ id: string; link_nonce: string }[]>`select id, link_nonce from proposals where status in ('SENT', 'VIEWED') order by created_at limit 1`;
  await sql.end();
  test.skip(!row, "No sent proposal in the seed");
  // Links are HMAC-derived; the database never stores them (see src/lib/proposal-links.ts).
  loadEnv({ path: ".env.local", quiet: true });
  const secret = process.env.PROPOSAL_LINK_SECRET || process.env.SESSION_SECRET!;
  const p = { public_token: createHmac("sha256", secret).update(`proposal:${row.id}:${row.link_nonce}`).digest("base64url") };
  const check = trackErrors(page);
  await page.goto(`/proposal/${p.public_token}`);
  await expect(page.getByRole("button", { name: /Accept/ })).toBeVisible();
  const pdf = await request.get(`/proposal/${p.public_token}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  const radios = page.getByRole("radio");
  if (await radios.count()) await radios.first().click();
  await page.getByRole("button", { name: /Accept/ }).first().click();
  await page.fill("#c-name", "Pat Customer");
  await page.fill("#c-sig", "Pat Customer");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Sign & accept" }).click();
  await expect(page.getByText(/Accepted by Pat Customer/)).toBeVisible({ timeout: 30_000 });
  check();
});

test("invalid proposal links show nothing", async ({ page }) => {
  const res = await page.goto("/proposal/not-a-real-token-123");
  expect(res?.status()).toBe(404);
});

test("Industry Data console is admin-only", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/app/);
});

test("admin console renders for platform admins", async ({ page }) => {
  const check = trackErrors(page);
  await signIn(page, ADMIN);
  for (const path of ["/admin", "/admin/quality", "/admin/assemblies", "/admin/items", "/admin/labor", "/admin/contributions", "/admin/imports", "/admin/review", "/admin/missing"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
  }
  check();
});
