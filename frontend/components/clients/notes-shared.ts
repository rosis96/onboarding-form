import { ApiError } from "@/lib/api";

export const NOTE_DEPARTMENTS = ["account_management", "infrastructure", "lead_research", "copywriting", "reply_handling", "general"] as const;
export const NOTE_TYPES = ["observation", "instruction", "issue", "strategy", "follow_up", "department"] as const;

/**
 * The backend compares `updated_at` with Carbon::toIso8601String() ("2026-12-08T10:00:00+00:00", app timezone UTC),
 * while JSON serialization yields "2026-12-08T10:00:00.000000Z". Convert so conflict detection works.
 */
export function toServerTimestamp(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return undefined;
  return `${d.toISOString().slice(0, 19)}+00:00`;
}

export function isConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409;
}

/** ISO string -> value for <input type="datetime-local"> in the user's local time. */
export function toLocalInput(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** datetime-local value -> ISO string (UTC) or null. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
