export type ExportFileInfo = { id: string; filename: string; size: number | null; mime_type: string | null; download_count: number };

export type ExportJob = {
  id: string;
  client: { id: string; company_name: string } | null;
  requested_by: string | null;
  format: string;
  department: string | null;
  categories: string[];
  include_internal_notes: boolean;
  include_attachments: boolean;
  status: "queued" | "processing" | "completed" | "failed" | string;
  error: string | null;
  created_at: string | null;
  completed_at: string | null;
  expires_at: string | null;
  files: ExportFileInfo[];
};

export type ExportOptions = {
  formats: string[];
  categories: { key: string; label: string; allowed: boolean }[];
  departments: { key: string; categories: string[] }[];
  can_include_notes: boolean;
};

export const FORMAT_LABELS: Record<string, string> = {
  csv: "CSV",
  xlsx: "Excel (.xlsx)",
  json: "JSON",
  pdf: "PDF",
  md: "Markdown",
  txt: "Plain text",
  zip: "ZIP archive",
};
