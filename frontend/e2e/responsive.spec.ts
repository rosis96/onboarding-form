import { expect, test } from "@playwright/test";
import { createClientViaApi, pathOf, openAdmin } from "./helpers";

/** Runs in the "mobile" project (Pixel 7 viewport). */
test.describe("Mobile layout", () => {
  async function expectNoHorizontalOverflow(page: import("@playwright/test").Page) {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }

  test("sign-in page fits the screen", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await context.close();
  });

  test("admin overview and client form are usable on a phone", async ({ browser, page }) => {
    await openAdmin(page);
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const created = await createClientViaApi(page, "Mobile Layout Co");
    const clientContext = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
    const client = await clientContext.newPage();
    await client.goto(pathOf(created.links.onboarding));
    await expect(client.getByLabel(/^Company name/).first()).toBeVisible();
    await expectNoHorizontalOverflow(client);
    await clientContext.close();
  });
});
