import { expect, test } from "@playwright/test";
import postgres from "postgres";

test("new contractor signs up, opts in to data sharing during onboarding, and the consent is recorded", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;
  await page.goto("/sign-up");
  await page.fill("#fullName", "Robin Builder");
  await page.fill("#email", email);
  await page.fill("#password", "a-long-test-password");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/app\/onboarding/);

  await page.fill("#companyName", "E2E Roofing Co");
  await page.fill("#postalCode", "33602");
  await page.getByRole("button", { name: /Continue/ }).click();
  await page.getByRole("button", { name: "Roofing" }).click();
  const optIn = page.getByRole("checkbox", { name: /Help build better local prices/ });
  await expect(optIn).not.toBeChecked(); // opt-in, never pre-checked
  await optIn.check();
  await page.getByRole("button", { name: /Finish|Start estimating|Go to dashboard|Create/ }).click();
  await page.waitForURL((u) => u.pathname === "/app" || u.pathname.startsWith("/app/new"));

  const sql = postgres(process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/industry", { max: 1 });
  const [row] = await sql<{ opt_in: boolean; consents: number }[]>`
    select s.data_contribution_opt_in as opt_in, (select count(*)::int from data_contribution_consents c where c.company_id = s.company_id and c.granted) as consents
    from company_settings s join companies c on c.id = s.company_id where c.name = 'E2E Roofing Co' order by c.created_at desc limit 1`;
  await sql.end();
  expect(row).toEqual({ opt_in: true, consents: 1 });
});
