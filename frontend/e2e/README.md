# End-to-end tests (Playwright)

The suite runs against a real Laravel API with its own database (`revcadence_e2e`, recreated on every run) and a
Next.js dev server on port 3101. Nothing is mocked.

```bash
# one-time
npx playwright install chromium
# create the empty database, e.g.: CREATE DATABASE revcadence_e2e;

# each run (from frontend/)
E2E_ADMIN_PASSWORD='Choose-A-Strong-Pass1' npx playwright test
```

Environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `E2E_ADMIN_PASSWORD` | — (required) | Password for the seeded E2E Super Admin |
| `E2E_ADMIN_EMAIL` | `e2e.admin@revcadence.test` | Email of the seeded admin |
| `E2E_PHP` | `php` | PHP 8.3+ binary |
| `E2E_DB_HOST` / `E2E_DB_USERNAME` / `E2E_DB_PASSWORD` / `E2E_DB_DATABASE` | backend `.env` values / `revcadence_e2e` | Database connection |
| `E2E_API_PORT` / `E2E_WEB_PORT` | `8101` / `3101` | Ports for the API and the web app |

Stop any other `next dev` process in this folder first. Next.js allows only one dev server per project directory.
