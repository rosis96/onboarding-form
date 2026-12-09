# Revcadence Client OS

Client onboarding, infrastructure collection and campaign-readiness platform for Revcadence. Clients fill in two secure, account-free forms (onboarding and infrastructure). Revcadence teams review, clarify, approve and export everything they need to run outbound campaigns.

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16 (App Router), TypeScript, Tailwind CSS v4, shadcn/ui, TanStack Query & Table, React Hook Form, Zod, dnd-kit, Recharts, Sonner |
| Backend | Laravel 13 (PHP 8.3+), REST API at `/api/v1`, Sanctum SPA cookie auth |
| Database | MySQL 8 (MariaDB 10.6+ works for local development) |
| Workers | Laravel queue worker and scheduler. Redis is used in Docker; the database driver is used locally |
| Files | Private disk, malware scanning via ClamAV, short-lived signed download URLs |

```
backend/          Laravel API (controllers, services, models, migrations, seeders, tests)
frontend/         Next.js application (admin dashboard + client forms)
infrastructure/   Dockerfiles and the Nginx configuration
docs/             API reference, architecture notes, development status
docker-compose.yml
```

## Quick start (Docker)

Requirements: Docker with Compose v2.

```bash
cp .env.docker.example .env
# Fill in DB_PASSWORD and DB_ROOT_PASSWORD, then generate an app key:
docker compose build app
docker compose run --rm --no-deps --entrypoint php app artisan key:generate --show   # paste the value into APP_KEY in .env
docker compose up -d
```

- Application: http://localhost:8080
- Mailpit (captured email): http://localhost:8025

The `app` container runs migrations and seeds reference data on start: roles and permissions, settings, form templates, the reply/meeting scenario library and the readiness checklist. No fictional clients are created outside the `local` environment.

Create the first Super Admin:

```bash
docker compose exec app php artisan revcadence:create-admin you@yourcompany.com --name="Your Name"
```

You will be prompted for a password, which is never echoed. Sign in at `/login` and enable two-factor authentication under **Account → Security**.

## Local development (without Docker)

Requirements: PHP 8.3+ (with the `pdo_mysql`, `intl`, `zip`, `gd`, `mbstring` and `fileinfo` extensions), Composer, Node.js 20+, and MySQL 8 or MariaDB.

```bash
# Backend
cd backend
cp .env.example .env            # set DB_* credentials
composer install
php artisan key:generate
php artisan migrate --seed      # in APP_ENV=local this also seeds demo data unless SEED_DEMO=false
php artisan revcadence:create-admin you@example.com
php artisan serve               # http://127.0.0.1:8000
php artisan queue:work          # separate terminal
php artisan schedule:work       # separate terminal (reminders, retention pruning)

# Frontend
cd frontend
npm install
BACKEND_URL=http://127.0.0.1:8000 npm run dev   # http://localhost:3000
```

The frontend proxies `/api/*` and `/sanctum/*` to `BACKEND_URL`, so the browser only ever talks to one origin. `BACKEND_URL` is server-only and never exposed to the browser.

To capture email locally, run Mailpit (`MAIL_HOST=127.0.0.1`, `MAIL_PORT=1025`) or set `MAIL_MAILER=log`.

## Tests and quality checks

```bash
# Backend: PHPUnit feature and unit tests (uses the revcadence_test database configured in phpunit.xml)
cd backend && php artisan test
vendor/bin/pint --test

# Frontend
cd frontend
npx tsc --noEmit
npm run lint
npm run build
npx playwright test          # end-to-end; see frontend/e2e/README.md
```

## Key concepts

- **Secure links.** Each client gets separate onboarding and infrastructure links.
  - Tokens are looked up by hash. The admin UI shows only a short hint, and authorised staff can re-copy a link through an audit-logged reveal action.
  - Opening a link exchanges the token for an HttpOnly session cookie and removes the token from the address bar.
  - Links can expire, be revoked or regenerated, and optionally require an emailed verification code.
- **Form builder.** Templates are versioned JSON schemas with sections, more than 30 field types, conditional logic, "Show more" fields, sensitivity flags, department visibility and entity mapping.
  - Publishing creates a new version. Existing submissions keep the version they were started with.
- **Entity mapping.** Submitted answers are synced into structured records such as contacts, senders, domains, services, ICPs, case studies, messaging, reply scenarios, meeting rules, calendars and qualification rules. Admins can then manage and approve those records.
- **Review.** Admins review each section, request clarification on individual fields (the client can then edit only those fields), compare revisions and approve.
  - Readiness checklists update from real data.
- **Exports.** CSV, XLSX, JSON, PDF, Markdown, TXT and ZIP exports, with department presets.
  - Exports are permission-filtered and never contain credentials or fields marked sensitive or non-exportable.
- **Integrations.** Calendly, Google Calendar and Microsoft Outlook use real OAuth (Calendly also accepts a personal access token), and manual booking links are supported.
  - A connection is only marked *connected* after the provider verifies it.
  - Credentials are encrypted at rest and never returned by the API.

See [`docs/API.md`](docs/API.md), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`docs/DEVELOPMENT_STATUS.md`](docs/DEVELOPMENT_STATUS.md).

## Production notes

- Serve over HTTPS and set `SESSION_SECURE_COOKIE=true`. `APP_URL`/`FRONTEND_URL` must be the public origin, and `SANCTUM_STATEFUL_DOMAINS` must be its host.
- Use `MALWARE_SCANNER=clamav`. With `none`, uploads are accepted but recorded as unscanned (`scanned_at` empty, with a scan note). Use `none` for local development only.
- Configure calendar provider OAuth apps with this redirect URI: `{APP_URL}/api/v1/integrations/calendar/{calendly|google|microsoft}/callback`.
  - The Calendly webhook URL is `{APP_URL}/api/v1/webhooks/calendly`.
- Never commit `.env` files. All secrets are read from the environment or stored encrypted in the database.
