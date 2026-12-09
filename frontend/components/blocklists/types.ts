export const ENTRY_TYPES = ["company_name", "domain", "subdomain", "email", "linkedin_company", "linkedin_profile"] as const;

export const ENTRY_TYPE_LABELS: Record<string, string> = {
  auto: "Detect automatically",
  company_name: "Company name",
  domain: "Domain",
  website: "Website (as domain)",
  subdomain: "Subdomain",
  email: "Email",
  linkedin_company: "LinkedIn company",
  linkedin_profile: "LinkedIn profile",
};

/** Mirrors BlocklistNormalizer::CATEGORIES (stats also returns the live list). */
export const DEFAULT_CATEGORIES: Record<string, string> = {
  existing_customer: "Existing customers",
  previous_customer: "Previous customers",
  active_opportunity: "Active sales opportunities",
  competitor: "Competitors",
  partner: "Strategic partners",
  employee: "Internal employees",
  previously_contacted: "Previously contacted prospects",
  unsubscribed: "Unsubscribed contacts",
  do_not_contact: "Do-not-contact companies",
  other: "Other exclusions",
};

export type BlocklistEntry = {
  id: string;
  entry_type: string;
  original_value: string;
  normalized_value: string;
  category: string;
  notes: string | null;
  source: string;
  is_protected: boolean;
  blocklist_import_id: string | null;
  added_by_type: string;
  created_at: string | null;
  updated_at: string | null;
};

export type BlocklistStats = {
  total: number;
  by_category: Record<string, number>;
  by_type: Record<string, number>;
  protected: number;
  categories: Record<string, string>;
  types: string[];
  confirmed_by_client: string | null;
};

export type BlocklistImport = {
  id: string;
  method: string;
  original_filename: string | null;
  status: string;
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  duplicate_rows: number;
  imported_rows: number;
  default_category: string | null;
  preserve_subdomains: boolean;
  created_by_type: string;
  confirmed_at: string | null;
  created_at: string | null;
};

export type ImportSummary = { valid: number; invalid: number; duplicate_in_file: number; duplicate_existing: number; imported: number };

export type ImportRow = {
  id: string;
  row_number: number;
  original_value: string | null;
  normalized_value: string | null;
  entry_type: string | null;
  category: string | null;
  status: string;
  error: string | null;
};

export type ColumnMapping = { column: number; type: string };
export type Mapping = { columns: ColumnMapping[]; category_column: number | null; notes_column?: number | null; has_header: boolean };

export type UploadResult = { import: BlocklistImport; headers: string[]; sample_rows: string[][]; suggested_mapping: Mapping };

export type CheckJob = {
  id: string;
  status: "queued" | "processing" | "completed" | "failed" | string;
  total_rows: number;
  matched_rows: number;
  unmatched_rows: number;
  summary: { by_reason?: Record<string, number>; samples?: { row: number; values: Record<string, string>; reasons: string[] }[] } | null;
  error: string | null;
  result_file_id: string | null;
  result_url: string | null;
  completed_at: string | null;
};

export const SUPPRESSION_REASONS = ["opt_out", "legal", "complaint", "manual"] as const;

export type GlobalSuppressionEntry = {
  id: string;
  entry_type: string;
  original_value: string;
  normalized_value: string;
  reason: string;
  notes: string | null;
  source_client_id: string | null;
  added_by: string | null;
  created_at: string | null;
};
