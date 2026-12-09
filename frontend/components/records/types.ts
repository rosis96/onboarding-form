import type { ReactNode } from "react";

/** A generic structured record as returned by /clients/{c}/records/{entity}. */
export type RecordRow = {
  id: string;
  client_id?: string;
  source?: string | null;
  overridden_fields?: string[] | null;
  approval_status?: string | null;
  approved_at?: string | null;
  position?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  deleted_at?: string | null;
  client?: { id: string; company_name: string; reference?: string | null; status?: string | null } | null;
  [key: string]: unknown;
};

export type Option = { value: string; label: string };

export type FieldType =
  | "text"
  | "textarea"
  | "email"
  | "url"
  | "number"
  | "date"
  | "boolean"
  | "select"
  | "multiselect"
  | "tags"
  | "relation"
  | "relation-multi"
  | "repeater"
  | "keyvalue";

export type RelationSource = {
  /** Generic records entity slug (fetched from /clients/{c}/records/{entity}). */
  entity?: string;
  /** Or a client-scoped path returning `{data: []}` (e.g. "/calendars"). */
  path?: string;
  /** Permission area needed to read the source; used to explain an empty list. */
  area: string;
  label: (row: Record<string, unknown>) => string;
};

export type FieldDef = {
  /** Attribute name; dotted paths (e.g. "permissions.use_customer_name") build nested objects. */
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  integer?: boolean;
  options?: Option[];
  description?: string;
  placeholder?: string;
  relation?: RelationSource;
  /** For relation-multi: how to read the current ids from a record (e.g. icp_profiles -> ids). */
  read?: (record: RecordRow) => unknown;
  /** For repeaters: the item fields and an item noun. */
  itemFields?: FieldDef[];
  itemLabel?: string;
  maxItems?: number;
  /** Visual group heading inside the form. */
  section?: string;
  /** Exact length (e.g. ISO currency). */
  size?: number;
};

export type ColumnSpec = {
  key: string;
  label: string;
  sortKey?: string;
  render?: (row: RecordRow) => ReactNode;
  className?: string;
};

export type FilterSpec = {
  key: string;
  label: string;
  options?: Option[];
  relation?: RelationSource;
};

export type EntityConfig = {
  slug: string;
  label: string;
  plural: string;
  /** Permission area (`{area}.view` / `{area}.manage`). */
  area: string;
  description?: string;
  fields: FieldDef[];
  columns: ColumnSpec[];
  /** Main text column used as the record title. */
  title: (row: RecordRow) => string;
  search?: boolean;
  sorts?: string[];
  filters?: FilterSpec[];
  approval?: boolean;
  singleton?: boolean;
  /** Supports POST reorder (has a position column and position sort). */
  orderable?: boolean;
  /** Supports soft delete + restore. */
  restorable?: boolean;
  /** Client workspace tab where records of this entity live. */
  tab: string;
};
