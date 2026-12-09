import { expect, test } from "@playwright/test";
import { apiCall, createClientViaApi, openAdmin } from "./helpers";

test.describe("Client management", () => {
  test("admin creates a client and receives two independent secure links", async ({ page }) => {
    await openAdmin(page);
    await page.goto("/admin/clients/new");
    await page.getByLabel("Company name").fill("Northwind Test Co");
    await page.getByRole("button", { name: "Create client" }).click();

    await expect(page.getByText("Northwind Test Co is ready")).toBeVisible();
    const onboarding = await page.getByRole("textbox", { name: "Onboarding form link" }).inputValue();
    const infrastructure = await page.getByRole("textbox", { name: "Infrastructure form link" }).inputValue();
    expect(onboarding).toMatch(/\/onboarding\/[A-Za-z0-9_-]{40,}$/);
    expect(infrastructure).toMatch(/\/infrastructure\/[A-Za-z0-9_-]{40,}$/);
    expect(onboarding.split("/").pop()).not.toEqual(infrastructure.split("/").pop());

    await page.goto("/admin/clients");
    await expect(page.getByRole("link", { name: "Northwind Test Co" }).first()).toBeVisible();
  });

  test("client workspace opens with its tabs", async ({ page }) => {
    await openAdmin(page);
    const created = await createClientViaApi(page, "Workspace Tabs Co");
    await page.goto(`/admin/clients/${created.data.id}`);
    await expect(page.getByRole("heading", { name: "Workspace Tabs Co" })).toBeVisible();
    for (const tab of ["Overview", "Onboarding", "Infrastructure", "Senders", "Blocklists", "Calendars", "Settings"]) {
      await expect(page.getByRole("link", { name: tab, exact: true }).first()).toBeVisible();
    }
  });

  test("the access token never appears in admin list responses", async ({ page }) => {
    await openAdmin(page);
    const created = await createClientViaApi(page, "Token Hygiene Co");
    const token = created.links.onboarding.split("/").pop()!;
    const links = await apiCall<{ data: { token_hint: string }[] }>(page, "GET", `/clients/${created.data.id}/links`);
    expect(links.status).toBe(200);
    expect(JSON.stringify(links.body)).not.toContain(token);
    expect(links.body.data[0].token_hint.length).toBeLessThan(12);
  });
});
