# Revcadence Client OS — REST API (v1)

Base path: `/api/v1`. The Next.js frontend proxies `/api/*` and `/sanctum/*` to Laravel (same origin), so every request is first-party.

## Conventions

- JSON in, JSON out. Successful responses wrap payloads in `data` (lists also include `meta` with `current_page`, `last_page`, `total`, and sometimes extra lookups).
- Errors: `{ "message": string, "code": string, "errors"?: { field: string[] } }`.

| HTTP | `code` | Meaning |
| --- | --- | --- |
| 400 | `bad_request` | Malformed request (e.g. sign-in without a browser session) |
| 401 | `unauthenticated` | Not signed in |
| 401 | `form_session_invalid` | Client form session missing/expired — reopen the secure link |
| 403 | `forbidden` | Missing permission or client not visible |
| 403 | `otp_required` | Client form session needs the emailed verification code |
| 404 | `not_found` / `link_invalid` | Resource or access link not found |
| 409 | `conflict` | Optimistic-concurrency conflict (`server_version` may be included) |
| 410 | `gone` | Export expired |
| 419 | `session_expired` | CSRF token mismatch — refresh `/sanctum/csrf-cookie` |
| 422 | `validation_failed` / `unprocessable` | Validation errors (`errors` keyed by field path, e.g. `services.0.name`) |
| 423 | `form_locked` | Form submitted/locked, or only clarification fields are editable |
| 429 | `rate_limited` | Too many requests |

### Authentication (admin)

Sanctum SPA cookie authentication.

1. `GET /sanctum/csrf-cookie` sets the `XSRF-TOKEN` cookie. Send its decoded value as the `X-XSRF-TOKEN` header on every mutating request (`POST/PUT/PATCH/DELETE`). Public form endpoints also need it.
2. `POST /api/v1/auth/login` with `{email, password, remember?}` returns `{data: {two_factor_required: boolean, user?}}`.
3. If `two_factor_required` is true, call `POST /auth/two-factor` with `{code}` or `{recovery_code}`.
4. `GET /auth/me` returns the current user (`UserResource`), including `permissions: string[]` and `is_super_admin`.

`UserResource`: `id, name, email, job_title, department, timezone, is_active, two_factor_enabled, last_login_at, created_at, roles[{id,key,name}], permissions[], is_super_admin`.

### Permissions

Global permissions:

- `clients.view`, `clients.view_all`, `clients.create`, `clients.update`, `clients.archive`, `clients.links.manage`
- `team.manage`, `roles.manage`, `settings.manage`, `templates.manage`, `integrations.manage`
- `audit.view`, `exports.create`, `exports.manage`
- `submissions.view`, `submissions.review`, `submissions.approve`
- `notes.view`, `notes.manage`, `suppression.manage`, `readiness.manage`

Each data area also has `{area}.view` and `{area}.manage` permissions. The areas are: `company`, `contacts`, `senders`, `infrastructure`, `services`, `icp`, `blocklists`, `case_studies`, `messaging`, `reply_handling`, `calendars`, `qualification`, `files`.

A user can see a client if they have `clients.view_all`, or `clients.view` plus an assignment to that client or being its account manager.

### Client-facing form sessions

1. The page `/onboarding/{token}` (or `/infrastructure/{token}`) sends `POST /public/form-sessions` with `{token}`. The response is `{data: {form_id, kind, otp_required, otp_sent_to, branding}}` and sets the HttpOnly `rc_fs_{kind}` cookie.
2. The frontend then replaces the URL with `/forms/session/{form_id}`, so the token leaves the address bar.
3. All further calls go to `/public/forms/{form_id}/...` and are authenticated by the cookie.
4. If `otp_required` is true, call `POST /public/forms/{id}/otp/verify` with `{code}` before anything else.

`GET /public/forms/{id}` returns:

```
{ id, kind, status, progress, editable: {mode: all|fields|none, fields[], sections[]}, last_section_key,
  submitted_at, company_name, contact_name, branding: {company_name, primary_color, accent_color, contact_email, has_logo},
  schema, answers, lock_version, saved_at, files: {fileId: FileSummary}, clarifications[], scenario_templates[],
  next_form_url, autosave_seconds }
```

**Autosave**

- Request: `PATCH /public/forms/{id}/answers` with `{answers: {topLevelKey: value|null}, base_version, mutation_id, last_section_key}`.
- Response: `{data: {lock_version, saved_at, progress, status, replayed}}`.
- A stale `base_version` returns 409. Retry with the same `mutation_id`: a replay is idempotent.

**Validation and submit**

- `POST /validate` returns `{valid, errors, completion: {required, answered, percent, missing[]}}`.
- `POST /submit` with `{lock_version?}` returns `{status, revision_number, submitted_at, next_form_url, confirmation: {title, message}}`.

**Files**

- `POST /files` (multipart `file`, `field_key` such as `logo` or `senders.photo`) returns a `FileSummary`. Store the returned `id` as the answer value.
- `GET /files/{file}/url` returns a short-lived signed URL.
- `DELETE /files/{file}` removes the file.

**Spreadsheet import into a repeatable group**

- `POST /csv-parse` with `{file_id, field_key}`, where the field is a `csv_upload` field. The response is `{target_group, items[], skipped, truncated}`.

**Blocklist** (field type `blocklist`)

- `GET /blocklist` (paginated). `meta` includes `counts`, `categories`, `types` and `confirmed_at`.
- `POST /blocklist` with `{value, category, entry_type?, notes?}`.
- `POST /blocklist/upload` (multipart `file`) returns `{import, headers, sample_rows, suggested_mapping}`.
- `POST /blocklist/preview` with `{import_id | text, mapping?, default_category}` returns `{import, summary, rows}`; `rows` lists up to 200 rows, problem rows first, each with `status` and `error`.
- `POST /blocklist/confirm` with `{import_id}`.
- `POST /blocklist/delete` with `{ids[]}`. Only entries the client added can be removed; opt-out records are protected.
- `POST /blocklist/complete` records the client's confirmation.

**Calendars** (field type `integration`)

- `GET /calendars` returns connections without credentials. `meta.providers` lists `{key, label, oauth, personal_token, configured, enabled}`.
- `POST /calendars` with `{provider, display_name?, booking_url?}`.
- `POST /calendars/{c}/connect` returns `{authorization_url}`. Navigate the browser there; the provider redirects back to `/forms/session/{id}?calendar=connected|denied|failed|expired`.
- `POST /calendars/{c}/token` with `{token}` (Calendly personal access token). It is verified against Calendly before the connection is marked connected.
- `POST /calendars/{c}/test` and `DELETE /calendars/{c}`.

`FileSummary`: `{id, name, original_name, mime_type, extension, size, category, status: pending_scan|clean|quarantined|scan_failed, is_image, field_key, uploaded_by_type, created_at, preview_url}`.

### Form schema

```
schema = { kind, title, description, settings: {confirmation_title, confirmation_message, review_intro}, sections: Section[] }
Section = { uid, key, title, description, conditions, settings: {optional, icon}, fields: Field[] }
Field = { uid, key, type, label, description, placeholder, example, default_value, required,
  validation: {min, max, min_length, max_length, min_items, max_items, max_files, max_size_mb, accept[]},
  options: [{value, label}], visibility: 'standard'|'advanced', conditions, sensitivity, export_visible,
  departments[], entity_mapping: {entity, attribute}, settings: {...}, archived, fields?: Field[] }
Condition = { logic: 'and'|'or', rules: (Rule | Condition)[] }
Rule = { field, operator, value }
operators: equals, not_equals, contains, not_contains, greater_than, less_than, is_empty, is_not_empty, includes_option
```

**Field types**

- Text and numbers: `short_text`, `long_text`, `rich_text`, `email`, `phone`, `url`, `number`, `currency`, `numeric_range`.
- Dates and locations: `date`, `time`, `country`, `timezone`.
- Choices: `select`, `multi_select`, `radio`, `checkboxes`, `yes_no` (values `yes`/`no`/`unsure`), `toggle`, `tags`.
- Files: `file`, `files`, `image`, `csv_upload`, `paste`.
- Groups: `repeatable_group` (items `{_id, ...}`), `qa_group`, `scenario_set`.
- Display and other: `heading`, `info`, `consent`, `integration`, `blocklist`, `reference` (`settings.source_group`, `source_label_key`, `multiple`).

Fields with `visibility: 'advanced'` appear under "Show more". Hidden (condition-false) answers stay in the draft but are neither validated nor submitted.

`scenario_set` values are arrays of `{_id, template_key|null, title, example_message, handling_method, approved_response, instructions, escalation_contact, follow_up_timing, enabled}`. `settings.source` (`reply` | `meeting`) selects which `scenario_templates` (by `kind`) to show; templates with `is_essential` are shown first.

### Generic client records

`/clients/{client}/records/{entity}` supports `GET` (paginated; `search`, `sort`, `direction`, entity filters, `trashed`), `POST`, `PATCH /{id}` (optional `updated_at` for conflict detection), `DELETE /{id}`, `POST /{id}/restore`, `POST /reorder {ids}` and `GET /{id}`.

The entities are: `contacts`, `senders`, `domains`, `email-infrastructure` (singleton; `PUT` without id), `services`, `icps`, `example-companies`, `case-studies`, `value-propositions`, `messaging-profiles`, `approved-claims`, `messaging-restrictions`, `reply-scenarios`, `meeting-scenarios`, `faqs`, `escalation-contacts`, `reply-settings` (singleton), `meeting-hosts`, `meeting-preferences`, `qualification-rules`, `routing-rules`, `notes`.

`GET /records/{entity}` lists records across all visible clients and includes `client`.

**Approval rules**

- Records with approval support take `approval_status: pending|approved|rejected|changes_requested`.
- A sender can only be approved after an authorization is recorded (`POST /clients/{c}/senders/{id}/authorizations`).
- A case study can only be given an external visibility after approval.

## Endpoint reference

| Method | Path | Handler |
| --- | --- | --- |
| `PATCH` | `/api/v1/account` | `Auth\AccountController@update` |
| `GET` | `/api/v1/account/notification-preferences` | `Auth\AccountController@notificationPreferences` |
| `PUT` | `/api/v1/account/notification-preferences` | `Auth\AccountController@updateNotificationPreferences` |
| `PUT` | `/api/v1/account/password` | `Auth\AccountController@changePassword` |
| `POST` | `/api/v1/account/two-factor` | `Auth\AccountController@beginTwoFactor` |
| `DELETE` | `/api/v1/account/two-factor` | `Auth\AccountController@disableTwoFactor` |
| `POST` | `/api/v1/account/two-factor/confirm` | `Auth\AccountController@confirmTwoFactor` |
| `POST` | `/api/v1/account/two-factor/recovery-codes` | `Auth\AccountController@regenerateRecoveryCodes` |
| `GET` | `/api/v1/activity` | `ActivityController@index` |
| `GET` | `/api/v1/activity/export` | `ActivityController@export` |
| `POST` | `/api/v1/auth/forgot-password` | `Auth\AuthController@forgotPassword` |
| `POST` | `/api/v1/auth/login` | `Auth\AuthController@login` |
| `POST` | `/api/v1/auth/logout` | `Auth\AuthController@logout` |
| `GET` | `/api/v1/auth/me` | `Auth\AuthController@me` |
| `POST` | `/api/v1/auth/reset-password` | `Auth\AuthController@resetPassword` |
| `POST` | `/api/v1/auth/two-factor` | `Auth\AuthController@verifyTwoFactor` |
| `GET` | `/api/v1/branding/logo` | `SettingsController@logo` |
| `GET` | `/api/v1/calendars` | `CalendarController@global` |
| `POST` | `/api/v1/clarifications/{clarification}/cancel` | `SubmissionController@cancel` |
| `POST` | `/api/v1/clarifications/{clarification}/comments` | `SubmissionController@comment` |
| `POST` | `/api/v1/clarifications/{clarification}/resolve` | `SubmissionController@resolve` |
| `GET` | `/api/v1/clients` | `ClientController@index` |
| `POST` | `/api/v1/clients` | `ClientController@store` |
| `POST` | `/api/v1/clients/bulk-archive` | `ClientController@bulkArchive` |
| `GET` | `/api/v1/clients/{client}` | `ClientController@show` |
| `PATCH` | `/api/v1/clients/{client}` | `ClientController@update` |
| `DELETE` | `/api/v1/clients/{client}` | `ClientController@destroy` |
| `GET` | `/api/v1/clients/{client}/activity` | `ActivityController@client` |
| `PUT` | `/api/v1/clients/{client}/assignments` | `ClientController@assign` |
| `GET` | `/api/v1/clients/{client}/blocklist` | `BlocklistController@index` |
| `POST` | `/api/v1/clients/{client}/blocklist` | `BlocklistController@store` |
| `POST` | `/api/v1/clients/{client}/blocklist/check` | `BlocklistController@check` |
| `GET` | `/api/v1/clients/{client}/blocklist/check/{job}` | `BlocklistController@checkStatus` |
| `POST` | `/api/v1/clients/{client}/blocklist/delete` | `BlocklistController@bulkDelete` |
| `GET` | `/api/v1/clients/{client}/blocklist/export` | `BlocklistController@export` |
| `GET` | `/api/v1/clients/{client}/blocklist/imports` | `BlocklistController@imports` |
| `POST` | `/api/v1/clients/{client}/blocklist/imports/confirm` | `BlocklistController@importConfirm` |
| `POST` | `/api/v1/clients/{client}/blocklist/imports/preview` | `BlocklistController@importPreview` |
| `POST` | `/api/v1/clients/{client}/blocklist/imports/upload` | `BlocklistController@importUpload` |
| `GET` | `/api/v1/clients/{client}/blocklist/imports/{import}/invalid` | `BlocklistController@exportInvalid` |
| `GET` | `/api/v1/clients/{client}/blocklist/imports/{import}/rows` | `BlocklistController@importRows` |
| `GET` | `/api/v1/clients/{client}/blocklist/stats` | `BlocklistController@stats` |
| `PATCH` | `/api/v1/clients/{client}/blocklist/{entry}` | `BlocklistController@update` |
| `GET` | `/api/v1/clients/{client}/calendars` | `CalendarController@index` |
| `POST` | `/api/v1/clients/{client}/calendars` | `CalendarController@store` |
| `PATCH` | `/api/v1/clients/{client}/calendars/{connection}` | `CalendarController@update` |
| `DELETE` | `/api/v1/clients/{client}/calendars/{connection}` | `CalendarController@destroy` |
| `POST` | `/api/v1/clients/{client}/calendars/{connection}/connect` | `CalendarController@connect` |
| `POST` | `/api/v1/clients/{client}/calendars/{connection}/disconnect` | `CalendarController@disconnect` |
| `PUT` | `/api/v1/clients/{client}/calendars/{connection}/event-types` | `CalendarController@selectEventTypes` |
| `POST` | `/api/v1/clients/{client}/calendars/{connection}/sync` | `CalendarController@sync` |
| `POST` | `/api/v1/clients/{client}/calendars/{connection}/test` | `CalendarController@test` |
| `POST` | `/api/v1/clients/{client}/calendars/{connection}/token` | `CalendarController@token` |
| `GET` | `/api/v1/clients/{client}/clarifications` | `SubmissionController@clarifications` |
| `POST` | `/api/v1/clients/{client}/exports` | `ExportController@store` |
| `GET` | `/api/v1/clients/{client}/files` | `FileController@index` |
| `POST` | `/api/v1/clients/{client}/files` | `FileController@store` |
| `PATCH` | `/api/v1/clients/{client}/files/{file}` | `FileController@update` |
| `DELETE` | `/api/v1/clients/{client}/files/{file}` | `FileController@destroy` |
| `POST` | `/api/v1/clients/{client}/files/{file}/archive` | `FileController@archive` |
| `POST` | `/api/v1/clients/{client}/files/{file}/replace` | `FileController@replace` |
| `POST` | `/api/v1/clients/{client}/files/{file}/restore` | `FileController@restore` |
| `GET` | `/api/v1/clients/{client}/files/{file}/url` | `FileController@downloadUrl` |
| `PUT` | `/api/v1/clients/{client}/form-versions/{version}` | `FormTemplateController@saveOverride` |
| `POST` | `/api/v1/clients/{client}/form-versions/{version}/publish` | `FormTemplateController@publishOverride` |
| `GET` | `/api/v1/clients/{client}/forms/{kind}` | `SubmissionController@show` |
| `GET` | `/api/v1/clients/{client}/forms/{kind}/compare` | `SubmissionController@compare` |
| `POST` | `/api/v1/clients/{client}/forms/{kind}/migrate` | `FormTemplateController@migrate` |
| `GET` | `/api/v1/clients/{client}/forms/{kind}/migration-preview` | `FormTemplateController@migrationPreview` |
| `POST` | `/api/v1/clients/{client}/forms/{kind}/override` | `FormTemplateController@createOverride` |
| `GET` | `/api/v1/clients/{client}/forms/{kind}/revisions/{revision}` | `SubmissionController@revision` |
| `GET` | `/api/v1/clients/{client}/links` | `AccessLinkController@index` |
| `POST` | `/api/v1/clients/{client}/links` | `AccessLinkController@store` |
| `PATCH` | `/api/v1/clients/{client}/links/{link}` | `AccessLinkController@update` |
| `POST` | `/api/v1/clients/{client}/links/{link}/regenerate` | `AccessLinkController@regenerate` |
| `POST` | `/api/v1/clients/{client}/links/{link}/reveal` | `AccessLinkController@reveal` |
| `POST` | `/api/v1/clients/{client}/links/{link}/revoke` | `AccessLinkController@revoke` |
| `POST` | `/api/v1/clients/{client}/links/{link}/send` | `AccessLinkController@send` |
| `GET` | `/api/v1/clients/{client}/overview` | `ClientController@overview` |
| `GET` | `/api/v1/clients/{client}/readiness` | `ReadinessController@show` |
| `PATCH` | `/api/v1/clients/{client}/readiness/{item}` | `ReadinessController@update` |
| `GET` | `/api/v1/clients/{client}/records/{entity}` | `ClientRecordController@index` |
| `POST` | `/api/v1/clients/{client}/records/{entity}` | `ClientRecordController@store` |
| `PUT` | `/api/v1/clients/{client}/records/{entity}` | `ClientRecordController@update` |
| `POST` | `/api/v1/clients/{client}/records/{entity}/reorder` | `ClientRecordController@reorder` |
| `GET` | `/api/v1/clients/{client}/records/{entity}/{record}` | `ClientRecordController@show` |
| `PATCH` | `/api/v1/clients/{client}/records/{entity}/{record}` | `ClientRecordController@update` |
| `DELETE` | `/api/v1/clients/{client}/records/{entity}/{record}` | `ClientRecordController@destroy` |
| `POST` | `/api/v1/clients/{client}/records/{entity}/{record}/restore` | `ClientRecordController@restore` |
| `POST` | `/api/v1/clients/{client}/restore` | `ClientController@restore` |
| `POST` | `/api/v1/clients/{client}/senders/{sender}/authorizations` | `ClientRecordController@authorizeSender` |
| `GET` | `/api/v1/clients/{client}/status-history` | `ClientController@statusHistory` |
| `GET` | `/api/v1/dashboard` | `DashboardController` |
| `GET` | `/api/v1/exports` | `ExportController@index` |
| `GET` | `/api/v1/exports/files/{file}/signed` | `ExportController@signed` |
| `GET` | `/api/v1/exports/options` | `ExportController@options` |
| `GET` | `/api/v1/exports/{export}` | `ExportController@show` |
| `DELETE` | `/api/v1/exports/{export}` | `ExportController@destroy` |
| `GET` | `/api/v1/exports/{export}/files/{file}/url` | `ExportController@downloadUrl` |
| `GET` | `/api/v1/files` | `FileController@global` |
| `GET` | `/api/v1/files/{file}/signed` | `FileController@signed` |
| `GET` | `/api/v1/form-templates` | `FormTemplateController@index` |
| `POST` | `/api/v1/form-templates` | `FormTemplateController@store` |
| `GET` | `/api/v1/form-templates/meta` | `FormTemplateController@meta` |
| `GET` | `/api/v1/form-templates/{template}` | `FormTemplateController@show` |
| `PATCH` | `/api/v1/form-templates/{template}` | `FormTemplateController@update` |
| `PUT` | `/api/v1/form-templates/{template}/draft` | `FormTemplateController@saveDraft` |
| `DELETE` | `/api/v1/form-templates/{template}/draft` | `FormTemplateController@discardDraft` |
| `POST` | `/api/v1/form-templates/{template}/duplicate` | `FormTemplateController@duplicate` |
| `POST` | `/api/v1/form-templates/{template}/preview` | `FormTemplateController@preview` |
| `POST` | `/api/v1/form-templates/{template}/publish` | `FormTemplateController@publish` |
| `GET` | `/api/v1/form-templates/{template}/versions` | `FormTemplateController@versions` |
| `GET` | `/api/v1/form-templates/{template}/versions/{version}` | `FormTemplateController@version` |
| `GET` | `/api/v1/health` | `Closure` |
| `GET` | `/api/v1/integrations` | `SettingsController@integrations` |
| `GET` | `/api/v1/integrations/calendar/{provider}/callback` | `CalendarController@callback` |
| `PUT` | `/api/v1/integrations/{provider}` | `SettingsController@updateIntegration` |
| `GET` | `/api/v1/invitations/{token}` | `Auth\InvitationController@show` |
| `POST` | `/api/v1/invitations/{token}/accept` | `Auth\InvitationController@accept` |
| `GET` | `/api/v1/notifications` | `NotificationController@index` |
| `POST` | `/api/v1/notifications/read-all` | `NotificationController@markAllRead` |
| `POST` | `/api/v1/notifications/{notification}/read` | `NotificationController@markRead` |
| `GET` | `/api/v1/permissions` | `TeamController@permissions` |
| `POST` | `/api/v1/public/form-sessions` | `Public\FormSessionController@store` |
| `GET` | `/api/v1/public/forms/{form}` | `Public\PublicFormController@show` |
| `PATCH` | `/api/v1/public/forms/{form}/answers` | `Public\PublicFormController@patch` |
| `GET` | `/api/v1/public/forms/{form}/blocklist` | `Public\PublicFormController@blocklist` |
| `POST` | `/api/v1/public/forms/{form}/blocklist` | `Public\PublicFormController@blocklistAdd` |
| `POST` | `/api/v1/public/forms/{form}/blocklist/complete` | `Public\PublicFormController@blocklistConfirmComplete` |
| `POST` | `/api/v1/public/forms/{form}/blocklist/confirm` | `Public\PublicFormController@blocklistConfirm` |
| `POST` | `/api/v1/public/forms/{form}/blocklist/delete` | `Public\PublicFormController@blocklistDelete` |
| `POST` | `/api/v1/public/forms/{form}/blocklist/preview` | `Public\PublicFormController@blocklistPreview` |
| `POST` | `/api/v1/public/forms/{form}/blocklist/upload` | `Public\PublicFormController@blocklistUpload` |
| `GET` | `/api/v1/public/forms/{form}/calendars` | `Public\PublicFormController@calendars` |
| `POST` | `/api/v1/public/forms/{form}/calendars` | `Public\PublicFormController@calendarCreate` |
| `DELETE` | `/api/v1/public/forms/{form}/calendars/{connection}` | `Public\PublicFormController@calendarDelete` |
| `POST` | `/api/v1/public/forms/{form}/calendars/{connection}/connect` | `Public\PublicFormController@calendarConnect` |
| `POST` | `/api/v1/public/forms/{form}/calendars/{connection}/test` | `Public\PublicFormController@calendarTest` |
| `POST` | `/api/v1/public/forms/{form}/calendars/{connection}/token` | `Public\PublicFormController@calendarToken` |
| `POST` | `/api/v1/public/forms/{form}/clarifications/{clarification}/reply` | `Public\PublicFormController@replyClarification` |
| `POST` | `/api/v1/public/forms/{form}/csv-parse` | `Public\PublicFormController@parseCsv` |
| `POST` | `/api/v1/public/forms/{form}/files` | `Public\PublicFormController@uploadFile` |
| `DELETE` | `/api/v1/public/forms/{form}/files/{file}` | `Public\PublicFormController@deleteFile` |
| `GET` | `/api/v1/public/forms/{form}/files/{file}/url` | `Public\PublicFormController@fileUrl` |
| `POST` | `/api/v1/public/forms/{form}/otp/resend` | `Public\FormSessionController@resendOtp` |
| `POST` | `/api/v1/public/forms/{form}/otp/verify` | `Public\FormSessionController@verifyOtp` |
| `GET` | `/api/v1/public/forms/{form}/progress` | `Public\PublicFormController@progress` |
| `DELETE` | `/api/v1/public/forms/{form}/session` | `Public\FormSessionController@destroy` |
| `POST` | `/api/v1/public/forms/{form}/submit` | `Public\PublicFormController@submit` |
| `POST` | `/api/v1/public/forms/{form}/validate` | `Public\PublicFormController@validateForm` |
| `GET` | `/api/v1/readiness-templates` | `ReadinessController@templates` |
| `PATCH` | `/api/v1/readiness-templates/{template}/items/{item}` | `ReadinessController@updateTemplateItem` |
| `GET` | `/api/v1/records/{entity}` | `ClientRecordController@global` |
| `GET` | `/api/v1/roles` | `TeamController@roles` |
| `POST` | `/api/v1/roles` | `TeamController@storeRole` |
| `PATCH` | `/api/v1/roles/{role}` | `TeamController@updateRole` |
| `GET` | `/api/v1/settings` | `SettingsController@index` |
| `PUT` | `/api/v1/settings` | `SettingsController@update` |
| `POST` | `/api/v1/settings/logo` | `SettingsController@uploadLogo` |
| `GET` | `/api/v1/submissions` | `SubmissionController@index` |
| `POST` | `/api/v1/submissions/{submission}/approve` | `SubmissionController@approve` |
| `POST` | `/api/v1/submissions/{submission}/clarifications` | `SubmissionController@requestClarifications` |
| `POST` | `/api/v1/submissions/{submission}/reopen` | `SubmissionController@reopen` |
| `POST` | `/api/v1/submissions/{submission}/reviews` | `SubmissionController@review` |
| `GET` | `/api/v1/suppression` | `BlocklistController@globalIndex` |
| `POST` | `/api/v1/suppression` | `BlocklistController@globalStore` |
| `DELETE` | `/api/v1/suppression/{entry}` | `BlocklistController@globalDestroy` |
| `GET` | `/api/v1/team` | `TeamController@index` |
| `GET` | `/api/v1/team/directory` | `TeamController@directory` |
| `POST` | `/api/v1/team/invitations` | `TeamController@invite` |
| `GET` | `/api/v1/team/invitations` | `TeamController@invitations` |
| `DELETE` | `/api/v1/team/invitations/{invitation}` | `TeamController@revokeInvitation` |
| `PATCH` | `/api/v1/team/{user}` | `TeamController@update` |
| `POST` | `/api/v1/webhooks/calendly` | `CalendarController@calendlyWebhook` |
