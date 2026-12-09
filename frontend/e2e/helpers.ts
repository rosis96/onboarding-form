import { expect, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";

export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "e2e.admin@revcadence.test";
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "";

export const ADMIN_STORAGE = "e2e/.auth/admin.json";

/** Signs in through the login form (used once by auth.setup.ts and by the login test). */
export async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

/** Opens the admin area with the stored session. */
export async function openAdmin(page: Page) {
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
}

async function xsrf(context: BrowserContext): Promise<string> {
  const cookie = (await context.cookies()).find((c) => c.name === "XSRF-TOKEN");
  return cookie ? decodeURIComponent(cookie.value) : "";
}

/** Calls the API with the signed-in browser session (same cookies, XSRF header, same origin). */
export async function apiCall<T = unknown>(
  page: Page,
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  data?: unknown,
): Promise<{ status: number; body: T }> {
  const request: APIRequestContext = page.request;
  const res = await request.fetch(`/api/v1${path}`, {
    method,
    data,
    headers: { Accept: "application/json", "X-XSRF-TOKEN": await xsrf(page.context()), Referer: page.url() || "http://localhost/" },
  });
  const text = await res.text();
  return { status: res.status(), body: (text ? JSON.parse(text) : null) as T };
}

export type CreatedClient = { data: { id: string; company_name: string }; links: Record<"onboarding" | "infrastructure", string> };

/** Creates a client through the API and returns the one-time link URLs. */
export async function createClientViaApi(page: Page, companyName: string): Promise<CreatedClient> {
  const res = await apiCall<CreatedClient>(page, "POST", "/clients", { company_name: companyName, primary_contact_email: "client.contact@example.com" });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}

/** Converts an absolute link (FRONTEND_URL based) into a path for the current baseURL. */
export function pathOf(url: string): string {
  const u = new URL(url);
  return u.pathname + u.search;
}
