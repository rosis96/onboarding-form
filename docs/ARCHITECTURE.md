# Architecture

## Overview

```
Browser ──► Nginx ──┬──► Next.js (UI: admin dashboard, client forms)
                    └──► PHP-FPM / Laravel  (/api/*, /sanctum/*)
                              │
                              ├── MySQL 8      (all application data)
                              ├── Redis        (cache, sessions, queues in Docker)
                              ├── Queue worker (exports with attachments, notifications, blocklist checks)
                              ├── Scheduler    (form reminders hourly, retention pruning daily)
                              ├── ClamAV       (upload malware scanning)
                              └── SMTP         (Mailpit locally)
```

The browser talks to a single origin. Nginx sends `/api` and `/sanctum` straight to Laravel. In development, Next.js rewrites the same paths to `BACKEND_URL`. Sanctum session cookies are therefore first-party, and no API token is ever held in JavaScript. Next.js has no API logic of its own.

## Backend (Laravel)

| Area | Location |
| --- | --- |
| Controllers | `app/Http/Controllers/Api/V1` (thin; request validation + service calls) |
| Business logic | `app/Services/*` (see below) |
| Authorization | `app/Support/Permissions.php` (permission registry + default roles), `EnsurePermission` middleware, `client-area` gate, `Client::visibleTo($user)` scope |
| Public form sessions | `ResolveFormSession` middleware (`form.session`, `form.session:otp`) |
| Generic client records | `app/Support/ClientEntities.php` registry + `ClientRecordController` |
| Jobs | `RunExport`, `RunBlocklistCheck`, `SendFormReminders` |
| Console | `revcadence:create-admin`, `revcadence:prune` |

### Services

- `Forms/*`:
  - `FormSchema` and `FieldTypes`: schema normalisation, allowed field types and settings. Scripts and HTML are stripped.
  - `FormSchemaManager`: templates, drafts and immutable published versions.
  - `ConditionEvaluator`: conditional logic. The frontend has a mirror in `frontend/lib/forms/conditions.ts`.
  - `FormValidator`: server-side validation of visible fields only.
  - `AnswerService`: autosave with optimistic locking (`lock_version`) and idempotent `mutation_id`.
  - `SubmissionService`: submit, revisions and clarification resubmission.
  - `EntitySyncService`: maps answers into structured records. Admin-overridden values are kept, and opt-out suppression entries are never removed.
- `ReviewService`: section reviews, field-level clarification requests, approve and reopen, revision diffs.
- `AccessLinkService`: creates hashed tokens and handles expiry, revocation and regeneration. `FormSessionService` handles the token → cookie exchange and OTP.
- `Blocklists/*`: value normalisation (domain, email, company, URL), imports with preview, duplicate and invalid detection, lead-list checks, global suppression.
- `Calendar/*`: one provider class each for Calendly, Google, Microsoft and manual links, all behind `CalendarProvider`.
  - OAuth state is hashed and cached, and tokens are encrypted at rest.
  - A connection is marked verified only after a successful provider API call.
  - The Calendly webhook signature is verified.
- `Exports/*`:
  - `ExportDataBuilder`: collects data by category or department preset, filtered by permission. It strips forbidden keys and fields marked sensitive or not exportable.
  - `ExportRenderer`: produces CSV, XLSX, JSON, PDF, MD, TXT and ZIP. CSV and XLSX output is protected against formula injection.
- `Files/*`: private storage with ClamAV scanning (quarantine on detection) and signed, short-lived download URLs.
- `ReadinessService`: readiness checklist items computed from real records and form state.
- `ClientStatusService`: client lifecycle and status history.
- `NotificationDispatcher`: in-app and email notifications.
- `AuditLogger`: writes the append-only audit log.
- `SettingsService`, `TwoFactorService` (TOTP and recovery codes).

### Data model (summary)

Seven migrations create 78 models. The main groups:

- **Identity:** `users`, `roles`, `permissions`, role and user permission pivots (allow/deny overrides), invitations, 2FA secrets (encrypted).
- **Clients:** `clients`, assignments, status history, internal notes and tasks.
- **Forms:** templates, immutable template versions, per-client form instances (with pinned template version), access links (hashed tokens), drafts and answers, revisions, section reviews, clarification requests and comments.
- **Structured records:**
  - Contacts.
  - Senders: sender profiles with authorizations, domains, email infrastructure.
  - Services and offers.
  - ICPs: ICP profiles with industries and example companies.
  - Case studies with outcomes and usage permissions.
  - Value propositions and messaging: value propositions, messaging profiles, approved claims, restrictions.
  - Reply handling: reply scenarios, reply settings, escalation contacts.
  - Meetings: meeting scenarios, hosts and preferences.
  - Qualification and routing rules, FAQs.
- **Blocklists:** entries (normalised value plus a protected flag for opt-outs), imports, lead-list check jobs, global suppression.
- **Integrations:** calendar connections (encrypted credentials), event types, webhook events (deduplication), integration settings (encrypted secrets).
- **Platform:** uploaded files and relationships, exports and export files, notifications, audit logs, application settings, readiness templates and items.

Primary keys are ULIDs. Opaque IDs avoid enumeration.

### Security controls

- **Sessions:** Sanctum SPA cookie sessions are encrypted, HttpOnly and SameSite=Lax. CSRF uses the XSRF token. Login is throttled and requires a browser session.
- **Admin accounts:** two-factor authentication (TOTP) with recovery codes; deactivated users are blocked by the `active` middleware.
- **Client access tokens:** stored as SHA-256 hashes only.
  - The token is exchanged for an HttpOnly, SameSite=Strict cookie.
  - An encrypted copy lets authorised staff re-copy a link (`links.manage`); every reveal is audit-logged.
  - The token is removed from the URL, and `Referrer-Policy: no-referrer` is set on token pages.
  - Rate limiting applies.
  - Optional email OTP.
- **Rate limiters:** `api`, `login`, `password-reset`, `form-session`, `public-forms`, `uploads`, `otp`, `webhooks`.
- **Authorization:**
  - Every client-scoped route checks client visibility (assignment, account manager or `clients.view_all`).
  - Every data area checks `{area}.view` and `{area}.manage`.
  - Controllers whitelist writable attributes.
- **Credentials:**
  - Calendar and OAuth secrets use Laravel encrypted casts and are never serialised.
  - Exports run through a forbidden-key sanitizer.
  - Form schemas mark credential-like fields as `restricted`, and these are excluded from exports.
- **Files:**
  - Type and extension allow-lists and size limits.
  - Malware scanning.
  - Private disk.
  - Downloads only through signed URLs that expire in minutes.
  - Quarantined files cannot be downloaded.
- **Audit log:** covers authentication, link, review, approval, export, file, blocklist, settings, team and integration actions.
- **Data retention:** expired exports and stale temporary data are pruned daily.

## Frontend (Next.js)

| Path | Purpose |
| --- | --- |
| `app/(auth)/*` | Login (with 2FA), password reset, invitation acceptance |
| `app/admin/*` | Admin dashboard. `app/admin/layout.tsx` holds the shell (sidebar, notifications, auth gate) |
| `app/admin/clients/[clientId]/*` | Client workspace, one route per tab (`components/clients/workspace-tabs.ts`) |
| `app/onboarding/[token]`, `app/infrastructure/[token]` | Token exchange, then redirect to `/forms/session/[formId]` |
| `app/forms/session/[formId]` | Multi-step client form (autosave, review, submit, clarifications) |
| `lib/api.ts` | Fetch wrapper (credentials, XSRF, typed `ApiError`) |
| `lib/auth.tsx` | Current user and permission helpers (`can`, `canAny`) |
| `components/app/*` | Shared building blocks (DataTable, PageHeader, StatusBadge, ConfirmDialog, empty and error states) |
| `components/forms/*` | Client form renderer and field components (also used for the builder preview) |
| `components/form-builder/*` | Drag-and-drop form builder |
| `components/records/*` | Config-driven CRUD for structured client records |
| `proxy.ts` | Optimistic redirect to `/login` when no session cookie exists |

Server state lives in TanStack Query. Nothing sensitive is written to local or session storage. Permissions in the UI only hide or disable controls; the API enforces them.
