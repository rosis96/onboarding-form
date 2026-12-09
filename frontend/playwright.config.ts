import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

/**
 * End-to-end tests run against a real Laravel API (separate `revcadence_e2e` database) and a Next.js dev server.
 * See e2e/README.md. Required env: E2E_ADMIN_PASSWORD. Optional: E2E_PHP (php binary), E2E_DB_* overrides.
 */
const API_PORT = Number(process.env.E2E_API_PORT ?? 8101);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 3101);
const php = process.env.E2E_PHP ?? "php";
const backendDir = path.resolve(__dirname, "../backend");

export const e2eBackendEnv: Record<string, string> = {
  APP_ENV: "local",
  APP_DEBUG: "true",
  DB_DATABASE: process.env.E2E_DB_DATABASE ?? "revcadence_e2e",
  FRONTEND_URL: `http://localhost:${WEB_PORT}`,
  APP_URL: `http://127.0.0.1:${API_PORT}`,
  SANCTUM_STATEFUL_DOMAINS: `localhost:${WEB_PORT}`,
  CORS_ALLOWED_ORIGINS: `http://localhost:${WEB_PORT}`,
  MAIL_MAILER: "array",
  QUEUE_CONNECTION: "sync",
  MALWARE_SCANNER: "none",
  SEED_DEMO: "false",
  SESSION_DRIVER: "database",
  CACHE_STORE: "database",
};
if (process.env.E2E_DB_HOST) e2eBackendEnv.DB_HOST = process.env.E2E_DB_HOST;
if (process.env.E2E_DB_USERNAME) e2eBackendEnv.DB_USERNAME = process.env.E2E_DB_USERNAME;
if (process.env.E2E_DB_PASSWORD) e2eBackendEnv.DB_PASSWORD = process.env.E2E_DB_PASSWORD;

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], storageState: "e2e/.auth/admin.json" },
      testIgnore: /responsive\.spec\.ts/,
      dependencies: ["setup"],
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"], storageState: "e2e/.auth/admin.json" },
      testMatch: /responsive\.spec\.ts/,
      dependencies: ["setup"],
    },
  ],
  webServer: [
    {
      // PHP built-in server (not `artisan serve`, which rebuilds env from .env and would ignore these overrides).
      command: `"${php}" -S 127.0.0.1:${API_PORT} ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php`,
      cwd: path.join(backendDir, "public"),
      env: { ...e2eBackendEnv },
      url: `http://127.0.0.1:${API_PORT}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npx next dev --port ${WEB_PORT}`,
      env: { BACKEND_URL: `http://127.0.0.1:${API_PORT}` },
      url: `http://localhost:${WEB_PORT}/login`,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
