# Development status

_Last updated: 2026-12-08_

## Summary

| Area | Status |
| --- | --- |
| Laravel API (`/api/v1`, 174 routes) | Complete |
| Database schema (7 migrations, 78 models) | Complete |
| Admin dashboard (all sidebar modules, 21-tab client workspace) | Complete |
| Client onboarding and infrastructure forms | Complete |
| Form builder (versioned, conditional logic, entity mapping) | Complete |
| Exports (CSV, XLSX, JSON, PDF, MD, TXT, ZIP) | Complete |
| Calendar integrations (Calendly, Google, Microsoft, manual) | Implemented; **unverified against real provider credentials** |
| Docker Compose stack | Written; **not yet built on this machine** (no Docker daemon was available) |
| Automated tests | 42 PHPUnit tests and 12 Playwright tests, all passing |

## Test results (2026-12-08)

| Check | Result |
| --- | --- |
| `php artisan test` (PHPUnit, MySQL-compatible test DB) | **42 passed**, 0 failed |
| `vendor/bin/pint --test` | Passed |
| `npx tsc --noEmit` | 0 errors |
| `npx eslint .` | 0 errors, 0 warnings |
| `npm run build` (Next.js production build) | Succeeded, 51 routes |
| `npx playwright test` (real API and database, desktop and Pixel 7 projects) | **12 passed** |
| `php artisan migrate:fresh --seed` | Succeeded |

The PHPUnit suites cover:

- authentication
- authorization and client visibility
- the public form protocol: token hashing, the HttpOnly cookie exchange, revoked links, optimistic-concurrency autosave, conditional validation, submission, clarifications, and cross-client isolation
- blocklist normalisation, imports and protected opt-outs
- calendar providers: verification, no credential leakage, webhook signatures, SSRF-safe manual links
- exports: every format, permissions, formula injection, no credentials
- files: type rules and signed URLs
- dashboard scoping
- concurrency conflicts
- archived-client access

The Playwright suites cover:

- sign-in, failed sign-in and the signed-out redirect
- client creation with two independent links
- the client workspace
- token hygiene
- the client opening a link without an account, autosave, and resuming after a reload
- revoked and invalid links
- mobile layout without horizontal overflow at 360px

## Acceptance criteria (spec §33)

Legend:

- **T** = covered by an automated test.
- **I** = implemented and exercised manually or through the UI build, but not covered by an automated end-to-end test.

| # | Criterion | Status |
| --- | --- | --- |
| 1 | Super Admin logs in securely (2FA available) | T |
| 2 | Admin creates a client | T |
| 3 | Two independent secure links | T |
| 4 | Client opens onboarding link without an account | T |
| 5 | Company info and multiple sender profiles | T (API sync) / I (UI) |
| 6 | Profile pictures stored securely (private disk, scan, signed URLs) | T (file rules) / I |
| 7 | Client opens infrastructure link | I |
| 8 | Multiple services and ICPs | T (record sync) / I |
| 9 | CSV blocklist upload | I (import pipeline T via paste) |
| 10 | Paste blocklist entries | T |
| 11 | Duplicate and invalid entries identified | T |
| 12 | Public and private case studies | I |
| 13 | Case study usage permissions recorded | I |
| 14 | Value propositions and messaging guidelines | I |
| 15 | Reply-handling scenarios (40-scenario library) | I |
| 16 | Meeting qualification requirements (15 meeting scenarios) | I |
| 17 | Multiple calendars via authorised credentials, or manual links | T (provider verification, mocked HTTP) / unverified live |
| 18 | Leave and resume without losing progress | T |
| 19 | Submit infrastructure form | T (API) |
| 20 | Assigned admin notified | I (notification dispatched on submit) |
| 21 | Admins view all submitted data in workspace | I |
| 22 | Clarification on individual questions | T |
| 23 | Client updates requested answers | T |
| 24 | Historical revisions available | I (revision history and compare UI) |
| 25 | Approve submissions | I |
| 26 | Readiness updates from real requirements | I |
| 27 | Export client information | T |
| 28 | Department exports contain only authorised data | T (permission filtering) |
| 29 | Credentials excluded from all exports | T |
| 30 | Add questions via form builder | I |
| 31 | Existing submissions intact after new version | I (instances pin their template version) |
| 32 | Unauthorised users cannot access other clients | T |
| 33 | Revoked links stop working | T |
| 34 | Important actions in audit log | I (AuditLogger on all mutating services) |
| 35 | Works on desktop, tablet and mobile | T (desktop and mobile E2E) / I (tablet) |

**Recommended next step:** extend Playwright with a full submit → clarify → approve → export journey (criteria 19–31) now that the UI is stable.

## Completed features

- **Auth:**
  - Sanctum SPA sessions with login and logout.
  - TOTP 2FA with recovery codes.
  - Forgot and reset password.
  - Invitations, deactivation and rate limiting.
- **RBAC:**
  - Seven default roles and a permission registry.
  - Per-area view and manage permissions.
  - Per-user allow and deny overrides.
  - Role editor.
  - Client visibility based on assignment or account manager.
- **Clients:**
  - Table with search, filters, sorting, column visibility, bulk export, bulk archive and restore.
  - Create flow that shows the links once.
  - 21-tab workspace.
  - Status history.
  - Archive and restore; archived clients are viewable read-only.
- **Secure links:**
  - Hashed tokens, with expiry, revoke, regenerate and resend.
  - Optional email OTP.
  - Audit-logged reveal.
  - The token is removed from the URL, and no-referrer is set.
- **Client forms:**
  - Multi-step layout with a progress indicator and a desktop section rail.
  - Mobile sheet navigation.
  - "Show more" fields and conditional logic.
  - Debounced autosave with conflict handling, an offline retry queue, and an indicator.
  - Save and exit.
  - Review page with jump-to-missing.
  - Submit and a confirmation screen.
  - Clarification mode where only the requested fields are editable.
  - All 35 field types, including repeatable groups (dnd-kit), scenario sets, blocklist manager, calendar connections, CSV-to-group import, and file uploads.
- **Form builder:**
  - Templates, drafts with autosave, publish and version history.
  - Drag-and-drop sections and fields.
  - Inspector with validation, options, sensitivity, departments and entity mapping.
  - Visual condition builder.
  - Preview.
- **Review:**
  - Section reviews and field-level clarification requests with comments.
  - Approve and reopen.
  - Revision compare.
  - Readiness checklist.
- **Structured records:** config-driven management of 21 entity types with approvals, sender authorisations and case study visibility rules, plus global cross-client module pages.
- **Blocklists:**
  - Normalisation, uploads with column mapping, preview of invalid rows and duplicates, and confirm.
  - Lead-list check.
  - Protected opt-outs and global suppression.
- **Calendars:**
  - Calendly OAuth and personal token, Google OAuth, Microsoft OAuth, and manual HTTPS links.
  - Test, sync, event types and webhooks.
- **Files:** private storage, ClamAV, signed URLs, replace, archive and related-record links.
- **Exports:** department presets, custom categories, seven formats, a job history with expiry, and signed downloads.
- **Notifications:** in-app and email. **Audit log:** with filters and CSV export.
- **Settings:** branding, form and reminder options, integration credentials (write-only), readiness templates.
- **Scheduler:**
  - Hourly reminders, sent only for forms whose link was sent and which are not yet submitted.
  - Daily retention pruning.
  - Weekly failed-job pruning.

## Pending features and known limitations

- **Image cropping:** the logo and photo fields upload as-is. The schema setting `crop_aspect` is not yet applied.
- **Scan status refresh:** a newly uploaded file shows "Scanning" until the page reloads. There is no scan-status polling endpoint.
- **Multi-client exports:** these run as one export job per client. There is no combined multi-client export file.
- **Bulk restore:** this loops client-side; there is no bulk-restore endpoint.
- **Calendar edit dialog:** it does not yet set host, backup host, service or ICP links. Those can be set via the meeting host and preference records.
- **Reply scenario template:** `reply_scenario_template_id` cannot be changed from the admin record form.
- **Client settings tab:** it has no toggle for "show infrastructure after onboarding". The value is settable at creation and via the API.
- **Client list logos:** the list shows initials, not logos, because the list endpoint returns no logo URL.
- **Revision views:**
  - `qa_group` answers are displayed as generic question and answer pairs.
  - Files referenced only by old revisions show without names.
- **Form builder:** the list of entity-mapping targets is hard-coded to the 21 backend entities, because the `meta` endpoint does not return them.
- **Not exercised in a browser:**
  - The client form's OTP flow, the 409 conflict dialog and the 423 lock handling.
  - Live calendar OAuth.
  - These paths are covered at the API level.

## Database decisions

- **Engine:** MySQL 8 (utf8mb4). MariaDB 10.6+ works for development.
- **Keys:** ULID primary keys for all application tables, so IDs are opaque and safe to expose.
- **Form templates:** stored as immutable version snapshots (JSON). Each client form instance pins the version it started on. Answers live in a draft JSON document with a `lock_version`, plus immutable revisions per submission.
- **Structured data:** normalised into dedicated tables. Rows created by form sync carry `source` and `source_item_uid`, and admin edits are marked overridden so a later sync does not clobber them.
- **Blocklists:** entries store raw and normalised values per type, with a unique index per client, type and value. Opt-out entries are `is_protected` and cannot be removed by client edits.
- **Soft deletes:** used for clients, records and files. Audit logs are append-only.
- **Encrypted at rest:** calendar credentials, integration secrets, 2FA secrets and the encrypted copy of access tokens all use Laravel encrypted casts.

## API decisions

- REST under `/api/v1`, with JSON envelopes `{data, meta}` and errors `{message, code, errors?}` using stable `code` values (see `docs/API.md`).
- One generic records controller backed by the `ClientEntities` registry, instead of 21 near-identical controllers.
- Optimistic concurrency: `lock_version` plus `mutation_id` for autosave, and `updated_at` for records and clients. Conflicts return 409.
- The public form API uses a separate cookie-authenticated namespace (`/public/forms/{id}`). It never reuses the admin session.
- Long-running work runs on the queue: exports with attachments and lead-list checks.

## Security considerations

See `docs/ARCHITECTURE.md` → *Security controls*. In short:

- **Sessions and tokens:** no tokens in JavaScript or local storage; HttpOnly SameSite cookies; CSRF protection; hashed access tokens.
- **Abuse protection:** rate limits and 2FA.
- **Data protection:**
  - Strict permission filtering on every client-scoped endpoint and export.
  - Credentials are write-only and encrypted.
  - Export sanitiser and formula-injection protection.
  - Malware scanning and signed downloads.
- **Integrations:** SSRF checks on manual links; verified webhook signatures.
- **Input handling:** admins cannot inject HTML or JS into schemas (plain-text descriptions only).
- **Headers:** strict security headers and `Referrer-Policy: no-referrer` on token pages.
- **Configuration:** CORS is limited to configured origins.

## External credentials required

| Integration | Variables / settings | Notes |
| --- | --- | --- |
| Calendly | `CALENDLY_CLIENT_ID`, `CALENDLY_CLIENT_SECRET`, `CALENDLY_WEBHOOK_SIGNING_KEY` | Redirect URI `{APP_URL}/api/v1/integrations/calendar/calendly/callback`; webhook `{APP_URL}/api/v1/webhooks/calendly`. Personal access tokens work without an OAuth app. |
| Google Calendar | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | OAuth consent screen with calendar scopes; redirect URI as above with `google` |
| Microsoft 365 / Outlook | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT` | Entra app registration; redirect URI as above with `microsoft` |
| SMTP | `MAIL_*` | Mailpit is used locally |
| ClamAV | `MALWARE_SCANNER=clamav`, `CLAMAV_HOST`, `CLAMAV_PORT` | Bundled in Docker Compose |

Integration credentials can also be entered in **Settings → Integrations**, where they are stored encrypted and never displayed again. Until real credentials are supplied and a connection test passes, every provider remains **unverified**, and the UI says so.

## Deployment instructions

1. **Images and secrets.** Build the images with `docker compose build`, or the two Dockerfiles in `infrastructure/docker/`. Provide the environment from `.env.docker.example`; never commit it.
2. **TLS and domain settings.**
   - Terminate TLS in front of Nginx and set `APP_URL=https://your-domain`, `SANCTUM_STATEFUL_DOMAINS=your-domain` and `SESSION_SECURE_COOKIE=true`.
   - Rebuild the frontend image if the internal API address changes (`BACKEND_URL` build argument).
3. **Start the stack.** Run `docker compose up -d`. The `app` container runs migrations and seeds reference data, which is idempotent. The `queue` and `scheduler` containers run the worker and `schedule:work`.
4. **First admin.** Create one with `docker compose exec app php artisan revcadence:create-admin you@company.com`, then enable 2FA on that account.
5. **Integrations and backups.**
   - Configure the integrations, then use **Test** on a connection to verify it.
   - Back up the `mysql` and `storage` volumes. The storage volume holds private uploads and exports.

## Local development notes

- **E2E tests:** they use a separate database (`revcadence_e2e`) and PHP's built-in server rather than `artisan serve`, which ignores environment overrides. See `frontend/e2e/README.md`.
- **Leftover demo test data:** during development, test data was entered on the local demo client "Northwind Analytics (Demo)": three blocklist entries, one business-overview answer, the meeting host "Dana Demo", and one enabled scenario. Run `php artisan migrate:fresh --seed` to reset local demo data. This prints new demo credentials.
