import { humanize } from "@/lib/format";
import type { FieldDef, Option, RecordRow } from "./types";

export const opts = (...values: string[]): Option[] => values.map((value) => ({ value, label: humanize(value) }));

export const APPROVAL_STATUSES = opts("pending", "approved", "rejected", "changes_requested");

/** Dotted-path getter (e.g. "permissions.use_customer_name"). */
export function getPath(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => (acc && typeof acc === "object" ? (acc as Record<string, unknown>)[key] : undefined), obj);
}

export function setPath(obj: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.split(".");
  let cur = obj;
  keys.slice(0, -1).forEach((k) => {
    if (!cur[k] || typeof cur[k] !== "object") cur[k] = {};
    cur = cur[k] as Record<string, unknown>;
  });
  cur[keys[keys.length - 1]] = value;
}

/** The record's `updated_at`, sent back exactly as the API returned it for optimistic-concurrency checks. */
export function concurrencyStamp(updatedAt: unknown): string | undefined {
  return typeof updatedAt === "string" && updatedAt ? updatedAt : undefined;
}

function emptyFor(field: FieldDef): unknown {
  switch (field.type) {
    case "boolean":
      return false;
    case "multiselect":
    case "tags":
    case "relation-multi":
    case "repeater":
      return [];
    case "keyvalue":
      return {};
    default:
      return "";
  }
}

function toFormValue(field: FieldDef, raw: unknown): unknown {
  if (raw === null || raw === undefined) return emptyFor(field);
  switch (field.type) {
    case "boolean":
      return Boolean(raw);
    case "number":
      return String(raw);
    case "date":
      return typeof raw === "string" ? raw.slice(0, 10) : "";
    case "multiselect":
    case "tags":
    case "relation-multi":
      return Array.isArray(raw) ? raw.map((v) => (typeof v === "object" && v && "id" in v ? String((v as { id: unknown }).id) : String(v))) : [];
    case "repeater":
      return Array.isArray(raw)
        ? raw.map((item) => {
            const row: Record<string, unknown> = {};
            (field.itemFields ?? []).forEach((f) => setPath(row, f.name, toFormValue(f, getPath(item, f.name))));
            return row;
          })
        : [];
    case "keyvalue":
      return typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    default:
      return typeof raw === "object" ? JSON.stringify(raw) : String(raw);
  }
}

/** Build react-hook-form default values from a record (or blank for create). */
export function defaultsFor(fields: FieldDef[], record?: RecordRow | null): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  fields.forEach((field) => {
    const raw = record ? (field.read ? field.read(record) : getPath(record, field.name)) : undefined;
    setPath(values, field.name, record ? toFormValue(field, raw) : emptyFor(field));
  });
  return values;
}

function toServerValue(field: FieldDef, value: unknown): unknown {
  switch (field.type) {
    case "boolean":
      return Boolean(value);
    case "number": {
      if (value === "" || value === null || value === undefined) return null;
      const n = Number(value);
      return Number.isNaN(n) ? value : n;
    }
    case "multiselect":
    case "tags":
    case "relation-multi":
      return Array.isArray(value) ? value : [];
    case "repeater":
      return Array.isArray(value)
        ? value.map((item) => {
            const out: Record<string, unknown> = {};
            (field.itemFields ?? []).forEach((f) => setPath(out, f.name, toServerValue(f, getPath(item, f.name))));
            return out;
          })
        : [];
    case "keyvalue":
      return value && typeof value === "object" ? value : null;
    default: {
      if (typeof value !== "string") return value ?? null;
      const trimmed = value.trim();
      if (trimmed === "") return null;
      return field.size === 3 ? trimmed.toUpperCase() : trimmed;
    }
  }
}

/** Only top-level keys that changed are sent on edit; everything on create. */
export function serialize(fields: FieldDef[], values: Record<string, unknown>, dirty?: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  fields.forEach((field) => {
    const top = field.name.split(".")[0];
    if (dirty && !dirty[top]) return;
    const value = toServerValue(field, getPath(values, field.name));
    if (!dirty && (value === null || (Array.isArray(value) && value.length === 0 && field.type !== "repeater"))) return;
    setPath(out, field.name, value);
  });
  return out;
}

export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length ? value.map((v) => (typeof v === "object" && v && "name" in v ? String((v as { name: unknown }).name) : String(v))).join(", ") : "—";
  if (typeof value === "object") return "name" in (value as object) ? String((value as { name: unknown }).name) : "—";
  return String(value);
}

export function hasActiveAuthorization(row: RecordRow): boolean {
  const auths = Array.isArray(row.authorizations) ? (row.authorizations as { revoked_at?: string | null }[]) : [];
  return auths.some((a) => !a.revoked_at);
}

export const idsOf = (key: string) => (row: RecordRow) => (Array.isArray(row[key]) ? (row[key] as { id: string }[]).map((r) => r.id) : []);
