import { expect, type Page } from "@playwright/test";

export const DEMO = { email: "demo@industryestimating.com", password: "demo-password-2026" };
export const ADMIN = { email: "admin@industryestimating.com", password: "industry-admin-2026" };

export async function signIn(page: Page, who = DEMO) {
  await page.goto("/sign-in");
  await page.fill("#email", who.email);
  await page.fill("#password", who.password);
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/sign-in"));
}

/** Fails the test on uncaught page errors. */
export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return () => expect(errors, errors.join("\n")).toEqual([]);
}

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page should not scroll horizontally").toBeLessThanOrEqual(1);
}
