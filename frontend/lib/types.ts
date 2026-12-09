export type Role = { id: string; key: string; name: string };

export type User = {
  id: string;
  name: string;
  email: string;
  job_title: string | null;
  department: string | null;
  timezone: string | null;
  is_active: boolean;
  two_factor_enabled: boolean;
  last_login_at: string | null;
  created_at: string | null;
  roles?: Role[];
  permissions?: string[];
  is_super_admin?: boolean;
};

export const CLIENT_STATUSES = [
  "not_started",
  "onboarding_in_progress",
  "onboarding_submitted",
  "infrastructure_in_progress",
  "infrastructure_submitted",
  "awaiting_review",
  "changes_requested",
  "approved",
  "ready_for_launch",
  "active",
  "paused",
  "archived",
] as const;
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

export const FORM_STATUSES = ["not_started", "in_progress", "submitted", "changes_requested", "approved"] as const;
export type FormStatus = (typeof FORM_STATUSES)[number];
export type FormKind = "onboarding" | "infrastructure";

export type ClientSummary = {
  id: string;
  reference: string;
  company_name: string;
  website: string | null;
  industry: string | null;
  logo_file_id: string | null;
  primary_contact_name: string | null;
  primary_contact_email: string | null;
  account_manager: { id: string; name: string } | null;
  status: ClientStatus;
  onboarding_status: FormStatus;
  infrastructure_status: FormStatus;
  onboarding_progress: number;
  infrastructure_progress: number;
  readiness_progress: number;
  is_demo: boolean;
  target_launch_date: string | null;
  last_activity_at: string | null;
  created_at: string | null;
  archived_at: string | null;
  deleted_at: string | null;
  open_clarifications_count?: number;
  company?: {
    business_email: string | null;
    linkedin_url: string | null;
    hq_country: string | null;
    hq_city: string | null;
    timezone: string | null;
    company_size: string | null;
    subsidiaries: string | null;
    company_details: Record<string, unknown> | null;
  };
  assignments?: { id: string; role: string; user: { id: string; name: string; email: string } | null }[];
};

export type AccessLink = {
  id: string;
  kind: FormKind;
  status: "active" | "expired" | "revoked" | "used" | string;
  token_hint: string;
  require_otp: boolean;
  expires_at: string | null;
  last_accessed_at: string | null;
  access_count: number;
  last_sent_at: string | null;
  revoked_at: string | null;
  created_at: string | null;
  form: { id: string; status: FormStatus; progress: number; submitted_at: string | null } | null;
};

export type FileSummary = {
  id: string;
  name: string;
  original_name: string;
  mime_type: string;
  extension: string;
  size: number;
  category: string;
  status: "pending_scan" | "clean" | "quarantined" | "scan_failed";
  is_image: boolean;
  field_key: string | null;
  uploaded_by_type: string | null;
  created_at: string | null;
  preview_url?: string | null;
};

export type AuditEntry = {
  id: string | number;
  action: string;
  description?: string | null;
  actor_type?: string | null;
  actor?: { id: string; name: string } | null;
  subject_type?: string | null;
  subject_id?: string | null;
  client_id?: string | null;
  client?: { id: string; company_name: string } | null;
  metadata?: Record<string, unknown> | null;
  created_at: string;
};

/* ---------------- Form schema (mirrors backend FormSchema) ---------------- */

export type ConditionRule = { field: string; operator: ConditionOperator; value?: unknown };
export type ConditionGroup = { logic: "and" | "or"; rules: (ConditionRule | ConditionGroup)[] };
export type ConditionOperator =
  | "equals"
  | "not_equals"
  | "contains"
  | "not_contains"
  | "greater_than"
  | "less_than"
  | "is_empty"
  | "is_not_empty"
  | "includes_option";

export type FieldType =
  | "short_text"
  | "long_text"
  | "rich_text"
  | "email"
  | "phone"
  | "url"
  | "number"
  | "currency"
  | "numeric_range"
  | "date"
  | "time"
  | "country"
  | "timezone"
  | "select"
  | "multi_select"
  | "radio"
  | "checkboxes"
  | "yes_no"
  | "toggle"
  | "tags"
  | "file"
  | "files"
  | "image"
  | "csv_upload"
  | "paste"
  | "repeatable_group"
  | "qa_group"
  | "scenario_set"
  | "heading"
  | "info"
  | "consent"
  | "integration"
  | "blocklist"
  | "reference";

export type FieldOption = { value: string; label: string };

export type FormField = {
  uid: string;
  key: string;
  type: FieldType;
  label: string;
  description?: string | null;
  placeholder?: string | null;
  example?: string | null;
  default_value?: unknown;
  required?: boolean;
  validation?: {
    min?: number | null;
    max?: number | null;
    min_length?: number | null;
    max_length?: number | null;
    min_items?: number | null;
    max_items?: number | null;
    max_files?: number | null;
    max_size_mb?: number | null;
    accept?: string[];
  };
  options?: FieldOption[];
  visibility?: "standard" | "advanced";
  conditions?: ConditionGroup | null;
  sensitivity?: "normal" | "confidential" | "restricted" | string;
  export_visible?: boolean;
  departments?: string[];
  entity_mapping?: { entity: string | null; attribute: string | null } | null;
  settings?: Record<string, unknown>;
  archived?: boolean;
  fields?: FormField[];
};

export type FormSection = {
  uid: string;
  key: string;
  title: string;
  description?: string | null;
  conditions?: ConditionGroup | null;
  settings?: { optional?: boolean; icon?: string | null; [key: string]: unknown };
  fields: FormField[];
};

export type FormSchema = {
  kind: FormKind;
  title: string;
  description?: string | null;
  settings?: { confirmation_title?: string; confirmation_message?: string; review_intro?: string; [key: string]: unknown };
  sections: FormSection[];
};

export type Answers = Record<string, unknown>;
