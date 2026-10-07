import { expect, test } from "@playwright/test";
import { expectNoHorizontalOverflow, signIn } from "./helpers";

test("mobile: key pages fit the screen", async ({ page }) => {
  for (const path of ["/", "/pricing", "/sign-in"]) {
    await page.goto(path);
    await expectNoHorizontalOverflow(page);
  }
  await signIn(page);
  for (const path of ["/app", "/app/new", "/app/projects", "/app/catalog", "/app/analytics", "/app/company", "/app/settings/estimating", "/app/price-intelligence"]) {
    await page.goto(path);
    await expect(page.locator("h1").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
  // Open the first estimate workspace.
  await page.goto("/app/projects");
  const project = page.locator("a[href^='/app/projects/']").first();
  await project.click();
  const estimate = page.locator("a[href^='/app/estimates/']").first();
  if (await estimate.count()) {
    await estimate.click();
    await page.waitForURL(/\/app\/estimates\//);
    await expectNoHorizontalOverflow(page);
  }
});
