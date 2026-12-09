import type { Answers, FileSummary, FormKind, FormSchema, FormStatus } from "@/lib/types";

/** Shapes returned by the client-facing form API (`/public/...`). Mirrors PublicFormController. */

export type Branding = {
  company_name: string | null;
  primary_color: string | null;
  accent_color: string | null;
  contact_email: string | null;
  has_logo: boolean;
};

export type SessionStart = {
  form_id: string;
  kind: FormKind;
  otp_required: boolean;
  otp_sent_to: string | null;
  branding: Branding;
};

export type Editability = { mode: "all" | "fields" | "none"; fields: string[]; sections: string[] };

export type ClarificationResponse = { message: string; from: "you" | "team"; created_at: string | null };

export type Clarification = {
  id: string;
  field_key: string | null;
  section_key: string | null;
  field_label: string | null;
  message: string;
  status: "open" | "responded" | string;
  created_at: string | null;
  responses: ClarificationResponse[];
};

export type ScenarioTemplate = {
  id: string;
  key: string;
  kind: "reply" | "meeting" | string;
  title: string;
  example_message: string | null;
  default_handling_method: string | null;
  guidance: string | null;
  is_essential: boolean;
  enforces_suppression: boolean;
};

export type PublicForm = {
  id: string;
  kind: FormKind;
  status: FormStatus;
  progress: number;
  editable: Editability;
  last_section_key: string | null;
  submitted_at: string | null;
  company_name: string | null;
  contact_name: string | null;
  branding: Branding;
  schema: FormSchema;
  answers: Answers;
  lock_version: number;
  saved_at: string | null;
  files: Record<string, FileSummary> | FileSummary[];
  clarifications: Clarification[];
  scenario_templates: ScenarioTemplate[];
  next_form_url: string | null;
  autosave_seconds: number;
};

export type PatchResult = { lock_version: number; saved_at: string; progress: number; status: FormStatus; replayed: boolean };

export type Completion = {
  required: number;
  answered: number;
  percent: number;
  missing: { section: string; field: string; label: string }[];
};

export type ValidateResult = { valid: boolean; errors: Record<string, string[]>; completion: Completion };

export type SubmitResult = {
  status: FormStatus;
  revision_number: number;
  submitted_at: string | null;
  next_form_url: string | null;
  confirmation: { title: string; message: string };
};

export type CsvParseResult = {
  target_group: string | null;
  items: Record<string, unknown>[];
  skipped: number;
  truncated: boolean;
  headers?: string[];
};

/* ---------- Calendars ---------- */

export type CalendarProvider = {
  key: string;
  label: string;
  oauth: boolean;
  personal_token: boolean;
  configured: boolean;
  enabled: boolean;
};

export type CalendarConnection = {
  id: string;
  provider: string;
  provider_label: string;
  display_name: string | null;
  account_owner: string | null;
  account_email: string | null;
  booking_url: string | null;
  status: string;
  connection_method: string | null;
  is_verified: boolean;
  is_test: boolean;
  is_enabled: boolean;
  has_credentials: boolean;
  credential_hint: string | null;
  last_tested_at: string | null;
  last_synced_at: string | null;
  last_error: string | null;
  can_remove?: boolean;
  event_types?: { id: string; name: string; duration_minutes: number | null; booking_url: string | null; is_active: boolean; is_selected: boolean }[];
};

/* ---------- Blocklist ---------- */

export type BlocklistEntry = {
  id: string;
  entry_type: string;
  original_value: string;
  normalized_value: string;
  category: string;
  notes: string | null;
  added_by_type: string | null;
  is_protected: boolean;
  created_at: string | null;
  can_remove: boolean;
};

export type BlocklistMeta = {
  current_page: number;
  last_page: number;
  total: number;
  counts: Record<string, number> | unknown[];
  categories: Record<string, string>;
  types: string[];
  confirmed_at: string | null;
};

export type BlocklistImport = {
  id: string;
  method: string;
  original_filename: string | null;
  status: string;
  total_rows: number | null;
  valid_rows: number | null;
  invalid_rows: number | null;
  duplicate_rows: number | null;
  imported_rows: number | null;
};

export type BlocklistMapping = {
  columns: { column: number; type: string }[];
  category_column: number | null;
  notes_column?: number | null;
  has_header: boolean;
};

export type BlocklistUploadResult = {
  import: BlocklistImport;
  headers: string[];
  sample_rows?: unknown[][];
  sample?: unknown[][];
  suggested_mapping: BlocklistMapping;
};

export type BlocklistSummary = {
  valid: number;
  invalid: number;
  duplicate_in_file: number;
  duplicate_existing: number;
  imported: number;
};
