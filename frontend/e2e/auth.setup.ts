import { test as setup } from "@playwright/test";
import { ADMIN_STORAGE, login } from "./helpers";

/** Signs in once through the real login form and stores the session for the other tests (login is rate-limited). */
setup("sign in as the E2E super admin", async ({ page }) => {
  await login(page);
  await page.context().storageState({ path: ADMIN_STORAGE });
});
