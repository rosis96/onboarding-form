import type { Answers, ClientSummary, FileSummary, FormKind, FormSchema, FormStatus } from "@/lib/types";

/** GET /clients/{id} (ClientResource on the show route: includes company when permitted, plus assignments). */
export type ClientDetail = ClientSummary;

export type ReadinessStatus = "complete" | "incomplete" | "not_applicable" | "blocked";

export type ReadinessItem = {
  id: string;
  client_id: string;
  key: string;
  label: string;
  department: string | null;
  is_blocking: boolean;
  rule: string;
  auto_status: string;
  manual_status: ReadinessStatus | null;
  status: ReadinessStatus;
  detail: string | null;
  notes: string | null;
  completed_at: string | null;
  position: number;
  updater?: { id: string; name: string } | null;
};

export type ReadinessSummary = {
  percent: number;
  total: number;
  complete: number;
  blocking_open: number;
  optional_open: number;
  departments: Record<string, { total: number; complete: number; percent: number }>;
};

export type MissingItem = { section: string; field: string; label: string };

export type ActivityEntry = {
  id: number;
  actor_type: string;
  actor_label: string | null;
  action: string;
  resource_type: string | null;
  resource_id?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at: string;
};

export type ClientOverview = {
  client: ClientSummary;
  forms: {
    id: string;
    kind: FormKind;
    status: FormStatus;
    progress: number;
    submitted_at: string | null;
    approved_at: string | null;
    last_section_key: string | null;
    is_enabled: boolean;
  }[];
  readiness: ReadinessSummary;
  blocking_items: { key: string; label: string; department: string | null; detail: string | null }[];
  missing_information: Partial<Record<FormKind, MissingItem[]>>;
  pending_clarifications: number;
  counts: Record<string, number | null>;
  blocklist_by_category: Record<string, number> | null;
  recent_activity: ActivityEntry[];
};

export type ClarificationResponse = {
  id: string;
  clarification_request_id: string;
  responder_type: "user" | "client" | string;
  responder_id: string | null;
  responder_label: string | null;
  message: string | null;
  answer_value: unknown;
  created_at: string | null;
};

export type ClarificationStatus = "open" | "responded" | "resolved" | "cancelled";

export type Clarification = {
  id: string;
  client_id: string;
  client_form_instance_id: string;
  submission_revision_id: string | null;
  section_key: string | null;
  field_key: string | null;
  field_label: string | null;
  message: string;
  status: ClarificationStatus;
  previous_value: { value: unknown } | null;
  requested_by: string | null;
  client_notified_at: string | null;
  responded_at: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  responses?: ClarificationResponse[];
  requester?: { id: string; name: string } | null;
  resolver?: { id: string; name: string } | null;
  form_instance?: { id: string; kind: FormKind } | null;
};

export type SectionReviewStatus = "pending" | "reviewed" | "approved" | "flagged";

export type SectionReview = {
  id: string;
  section_key: string;
  status: SectionReviewStatus;
  comment: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  reviewer?: { id: string; name: string } | null;
};

export type RevisionSummary = {
  id: string;
  revision_number: number;
  reason: string | null;
  changed_keys: string[] | null;
  submitted_by_type: string | null;
  submitted_by_label: string | null;
  created_at: string | null;
};

export type ScenarioTemplate = {
  id: string;
  key: string;
  kind: string;
  title: string;
  [key: string]: unknown;
};

/** GET /clients/{id}/forms/{kind} */
export type FormReviewData = {
  instance: {
    id: string;
    kind: FormKind;
    status: FormStatus;
    progress: number;
    editable_scope: { mode: "all" | "fields" | "none"; fields?: string[]; sections?: string[] } | null;
    submitted_at: string | null;
    approved_at: string | null;
    is_enabled: boolean;
    template: { id: string; name: string };
    version: { id: string; number: number; client_override: boolean };
  };
  submission_id: string | null;
  schema: FormSchema;
  draft_answers: Answers;
  lock_version: number | null;
  latest_revision: { id: string; number: number; data: Answers; changed_keys: string[] | null; created_at: string | null } | null;
  revisions: RevisionSummary[];
  completion: { required: number; answered: number; percent: number; missing: MissingItem[] };
  section_reviews: SectionReview[];
  clarifications: Clarification[];
  files: Record<string, FileSummary>;
  scenario_templates: ScenarioTemplate[];
};

export type RevisionChange = { key: string; label: string | null; section: string | null; before: unknown; after: unknown };

export type FileItem = FileSummary & {
  metadata?: Record<string, unknown> | null;
  archived_at?: string | null;
  links?: { type: string; id: string; purpose: string | null }[];
};

export type InternalNote = {
  id: string;
  client_id: string;
  author_id: string | null;
  department: string | null;
  type: string | null;
  title: string | null;
  body: string;
  is_pinned: boolean;
  is_task: boolean;
  due_at: string | null;
  completed_at: string | null;
  completed_by: string | null;
  related_section: string | null;
  created_at: string | null;
  updated_at: string | null;
  deleted_at?: string | null;
  author?: { id: string; name: string } | null;
};

export type DirectoryUser = { id: string; name: string; email: string; department: string | null; roles: string[] };

export const ASSIGNMENT_ROLES = ["account_manager", "infrastructure", "lead_research", "copywriting", "reply_handling", "other"] as const;
