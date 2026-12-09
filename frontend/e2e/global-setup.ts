import { execFileSync } from "node:child_process";
import path from "node:path";
import { e2eBackendEnv } from "../playwright.config";

/** Rebuilds the E2E database and seeds reference data + the E2E admin before the run. */
export default function globalSetup() {
  if (!process.env.E2E_ADMIN_PASSWORD) {
    throw new Error("Set E2E_ADMIN_PASSWORD (12+ chars, mixed case and a number) before running Playwright.");
  }
  execFileSync(process.env.E2E_PHP ?? "php", ["artisan", "migrate:fresh", "--force", "--seeder=E2eSeeder"], {
    cwd: path.resolve(__dirname, "../../backend"),
    env: { ...process.env, ...e2eBackendEnv },
    stdio: "inherit",
  });
}
