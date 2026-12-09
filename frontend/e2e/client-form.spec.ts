import { expect, test } from "@playwright/test";
import { apiCall, createClientViaApi, pathOf, openAdmin } from "./helpers";

test.describe("Client form journey", () => {
  test("client opens the onboarding link without an account, autosaves, and resumes later", async ({ browser, page }) => {
    await openAdmin(page);
    const created = await createClientViaApi(page, "Resume Journey Co");

    // The client uses a completely separate browser context: no admin session.
    const clientContext = await browser.newContext();
    const client = await clientContext.newPage();
    await client.goto(pathOf(created.links.onboarding));

    // The token is exchanged for an HttpOnly cookie and removed from the address bar.
    await expect(client).toHaveURL(/\/forms\/session\/[0-9A-Za-z]+/);
    const token = created.links.onboarding.split("/").pop()!;
    expect(client.url()).not.toContain(token);
    const cookies = await clientContext.cookies();
    expect(cookies.find((c) => c.name === "rc_fs_onboarding")?.httpOnly).toBe(true);

    const companyName = client.getByLabel(/^Company name/).first();
    await companyName.fill("Resume Journey Company Ltd");
    await expect(client.getByText(/Saved ·/)).toBeVisible({ timeout: 15_000 });

    // Leave and come back: the answer persists.
    await client.reload();
    await expect(client.getByLabel(/^Company name/).first()).toHaveValue("Resume Journey Company Ltd");

    // The admin can see the autosaved progress in the client's onboarding tab.
    const form = await apiCall<{ data: { answers: Record<string, unknown> } }>(page, "GET", `/clients/${created.data.id}/forms/onboarding`);
    expect(form.status).toBe(200);
    expect(JSON.stringify(form.body)).toContain("Resume Journey Company Ltd");

    await clientContext.close();
  });

  test("a revoked link no longer opens the form", async ({ browser, page }) => {
    await openAdmin(page);
    const created = await createClientViaApi(page, "Revoked Link Co");
    const links = await apiCall<{ data: { id: string; kind: string }[] }>(page, "GET", `/clients/${created.data.id}/links`);
    const onboarding = links.body.data.find((l) => l.kind === "onboarding")!;
    const revoke = await apiCall(page, "POST", `/clients/${created.data.id}/links/${onboarding.id}/revoke`, {});
    expect(revoke.status).toBe(200);

    const clientContext = await browser.newContext();
    const client = await clientContext.newPage();
    await client.goto(pathOf(created.links.onboarding));
    await expect(client.getByText("This link is no longer valid")).toBeVisible();
    await clientContext.close();
  });

  test("an invalid token shows a friendly error", async ({ page }) => {
    await page.goto("/onboarding/this-token-does-not-exist-0000000000000000000000000000");
    await expect(page.getByText("This link is no longer valid")).toBeVisible();
  });
});
