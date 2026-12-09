import type { Answers, FormField } from "@/lib/types";

export type FieldProps<V = unknown> = {
  field: FormField;
  value: V | undefined;
  onChange: (value: unknown) => void;
  /** Error/dot path, e.g. `services.0.name`. */
  path: string;
  /** Path used for file uploads, e.g. `sender_profiles.photo`. */
  fileKey: string;
  /** DOM id of the primary control. */
  id: string;
  disabled: boolean;
  invalid: boolean;
  /** ids of the description/error elements for aria-describedby. */
  describedBy?: string;
  /** Answers used for conditions/references (item merged over top-level answers inside groups). */
  context: Answers;
};

export function str(v: unknown): string {
  return typeof v === "string" ? v : v === null || v === undefined ? "" : String(v);
}

export function strArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

export function toNumberOrNull(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}
