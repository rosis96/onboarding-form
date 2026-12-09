import { isEmptyValue, passes } from "@/lib/forms/conditions";
import type { Answers, FormField, FormSchema, FormSection } from "@/lib/types";

/** Mirrors App\Services\Forms\FieldTypes. */
export const DISPLAY_TYPES = ["heading", "info"] as const;
export const COMPONENT_TYPES = ["integration", "blocklist"] as const;
export const GROUP_TYPES = ["repeatable_group", "qa_group", "scenario_set"] as const;
export const FILE_TYPES = ["file", "image", "files", "csv_upload"] as const;

export function holdsValue(type: string): boolean {
  return !(DISPLAY_TYPES as readonly string[]).includes(type) && !(COMPONENT_TYPES as readonly string[]).includes(type);
}

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 26-character ULID for repeatable item `_id`s (the backend accepts up to 26 characters). */
export function ulid(): string {
  let time = Date.now();
  let timePart = "";
  for (let i = 0; i < 10; i++) {
    timePart = CROCKFORD[time % 32] + timePart;
    time = Math.floor(time / 32);
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let rand = "";
  for (let i = 0; i < 16; i++) rand += CROCKFORD[bytes[i]! % 32];
  return timePart + rand;
}

export function mutationId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return ulid();
}

export function activeFields(fields: FormField[] | undefined): FormField[] {
  return (fields ?? []).filter((f) => !f.archived);
}

export function visibleSections(schema: FormSchema, answers: Answers): FormSection[] {
  return (schema.sections ?? []).filter((s) => passes(s.conditions, answers));
}

export function isFieldVisible(field: FormField, context: Answers): boolean {
  return !field.archived && passes(field.conditions, context);
}

/** Context used to evaluate conditions inside a repeatable item: the item merged over top-level answers. */
export function itemContext(answers: Answers, item: unknown): Answers {
  return item && typeof item === "object" && !Array.isArray(item) ? { ...answers, ...(item as Answers) } : answers;
}

function groupItemsComplete(field: FormField, value: unknown, answers: Answers): boolean {
  if (field.type !== "repeatable_group" || !Array.isArray(value)) return true;
  for (const item of value) {
    const ctx = itemContext(answers, item);
    for (const child of activeFields(field.fields)) {
      if (
        child.required &&
        holdsValue(child.type) &&
        isFieldVisible(child, ctx) &&
        isEmptyValue((item as Answers | null)?.[child.key])
      ) {
        return false;
      }
    }
  }
  return true;
}

export function isFieldComplete(field: FormField, answers: Answers): boolean {
  const value = answers[field.key];
  return !isEmptyValue(value) && groupItemsComplete(field, value, answers);
}

/** Per-section completion, mirroring FormSchema::completion on the backend. */
export function sectionCompletion(section: FormSection, answers: Answers): { required: number; answered: number } {
  let required = 0;
  let answered = 0;
  for (const field of activeFields(section.fields)) {
    if (!field.required || !holdsValue(field.type) || !isFieldVisible(field, answers)) continue;
    required++;
    if (isFieldComplete(field, answers)) answered++;
  }
  return { required, answered };
}

export function overallCompletion(schema: FormSchema, answers: Answers): number {
  let required = 0;
  let answered = 0;
  for (const section of visibleSections(schema, answers)) {
    const c = sectionCompletion(section, answers);
    required += c.required;
    answered += c.answered;
  }
  return required === 0 ? 100 : Math.floor((answered / required) * 100);
}

export function findField(schema: FormSchema, key: string): { field: FormField; section: FormSection } | null {
  for (const section of schema.sections ?? []) {
    for (const field of section.fields ?? []) {
      if (field.key === key) return { field, section };
    }
  }
  return null;
}

/** Resolve a dot path (e.g. `services.0.name`) to a field label for error lists. */
export function labelForPath(schema: FormSchema, path: string): string {
  const [top, index, child] = path.split(".");
  const found = findField(schema, top ?? "");
  if (!found) return path;
  if (index !== undefined && child) {
    const childField = found.field.fields?.find((f) => f.key === child);
    const itemLabel = (found.field.settings?.item_label as string | undefined) ?? "Entry";
    return `${found.field.label} › ${itemLabel} ${Number(index) + 1} › ${childField?.label ?? child}`;
  }
  if (index !== undefined) {
    return `${found.field.label} › ${(found.field.settings?.item_label as string | undefined) ?? "Entry"} ${Number(index) + 1}`;
  }
  return found.field.label;
}

/** DOM id for the control of a field path. */
export function fieldDomId(path: string): string {
  return `f-${path.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

/** First non-empty short_text child value: used to title repeatable item cards. */
export function itemTitle(field: FormField, item: Answers, index: number): string {
  const label = (field.settings?.item_label as string | undefined) ?? "Entry";
  const textChildren = activeFields(field.fields).filter((f) => f.type === "short_text" || f.type === "email");
  const first = textChildren[0];
  const parts: string[] = [];
  // Use first + last name pairs where present (common for people).
  if (first && typeof item[first.key] === "string" && (item[first.key] as string).trim()) {
    parts.push((item[first.key] as string).trim());
    const second = textChildren[1];
    if (first.key === "first_name" && second?.key === "last_name" && typeof item[second.key] === "string") {
      parts.push((item[second.key] as string).trim());
    }
  }
  const title = parts.join(" ").trim();
  return title || `${label} ${index + 1}`;
}

/** Only `#rgb`/`#rrggbb` colours are applied from branding. */
export function safeColor(value: string | null | undefined): string | null {
  return value && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? value : null;
}
