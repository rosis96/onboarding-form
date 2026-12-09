import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test.describe("Authentication", () => {
  // These tests start signed out.
  test.use({ storageState: { cookies: [], origins: [] } });

  test("admin pages redirect to sign-in when signed out", async ({ page }) => {
    await page.goto("/admin/clients");
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fclients/);
    await expect(page.getByRole("heading", { name: "Sign in" }).or(page.getByText("Sign in", { exact: true }).first())).toBeVisible();
  });

  test("wrong credentials show an error and do not sign in", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill("nobody@example.com");
    await page.getByLabel("Password", { exact: true }).fill("Not-the-password-1");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("These credentials do not match our records.")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("super admin signs in and sees the overview and full navigation", async ({ page }) => {
    await login(page);
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    for (const item of ["Clients", "Form Builder", "Submissions", "Blocklists", "Exports", "Activity Logs", "Team Management", "Settings"]) {
      await expect(page.getByRole("link", { name: item, exact: true })).toBeVisible();
    }
  });
});
