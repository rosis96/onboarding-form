import type { ConditionGroup, ConditionRule, FieldType, FormField, FormKind, FormSchema, FormSection } from "@/lib/types";
import {
  ATTRIBUTE_PATTERN,
  FILE_TYPES,
  GROUP_TYPES,
  KEY_PATTERN,
  NOT_NESTABLE,
  OPTION_TYPES,
  holdsValue,
  typeLabel,
} from "./types";

export const KEY_HELP = "Start with a lowercase letter; use only lowercase letters, numbers and underscores (max 100).";

/* ---------------- Identifiers ---------------- */

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * Stable uid in ULID format. The backend keeps any 26-character alphanumeric uid and replaces anything
 * else (including UUIDs) with a fresh ULID on every save, so we must generate ULIDs to keep uids stable.
 */
export function newUid(): string {
  let time = Date.now();
  let out = "";
  for (let i = 0; i < 10; i++) {
    out = CROCKFORD[time % 32] + out;
    time = Math.floor(time / 32);
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  for (const b of bytes) out += CROCKFORD[b % 32];
  return out;
}

export function slugify(value: string): string {
  let s = value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60)
    .replace(/_+$/g, "");
  if (!s) s = "field";
  if (!/^[a-z]/.test(s)) s = `f_${s}`;
  return s;
}

export function uniqueKey(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base}_${i}`)) i++;
  return `${base}_${i}`;
}

/* ---------------- Lookups ---------------- */

export type FieldLoc = { sIdx: number; fIdx: number; cIdx: number | null };

export function findField(schema: FormSchema, uid: string): { field: FormField; loc: FieldLoc; parent: FormField | null } | null {
  for (let s = 0; s < schema.sections.length; s++) {
    const fields = schema.sections[s].fields;
    for (let f = 0; f < fields.length; f++) {
      if (fields[f].uid === uid) return { field: fields[f], loc: { sIdx: s, fIdx: f, cIdx: null }, parent: null };
      const children = fields[f].fields ?? [];
      for (let c = 0; c < children.length; c++) {
        if (children[c].uid === uid) return { field: children[c], loc: { sIdx: s, fIdx: f, cIdx: c }, parent: fields[f] };
      }
    }
  }
  return null;
}

export function topLevelKeys(schema: FormSchema, exceptUid?: string): Set<string> {
  const keys = new Set<string>();
  for (const s of schema.sections) for (const f of s.fields) if (f.uid !== exceptUid) keys.add(f.key);
  return keys;
}

export function sectionKeys(schema: FormSchema, exceptUid?: string): Set<string> {
  return new Set(schema.sections.filter((s) => s.uid !== exceptUid).map((s) => s.key));
}

export function allUids(schema: FormSchema | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const s of schema?.sections ?? []) {
    out.add(s.uid);
    for (const f of s.fields) {
      out.add(f.uid);
      for (const c of f.fields ?? []) out.add(c.uid);
    }
  }
  return out;
}

/** uid -> key for fields in a schema (used to detect key changes on published fields). */
export function keysByUid(schema: FormSchema | null | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of schema?.sections ?? []) {
    out.set(s.uid, s.key);
    for (const f of s.fields) {
      out.set(f.uid, f.key);
      for (const c of f.fields ?? []) out.set(c.uid, c.key);
    }
  }
  return out;
}

/* ---------------- Immutable updates ---------------- */

export function updateSection(schema: FormSchema, uid: string, fn: (s: FormSection) => FormSection): FormSchema {
  return { ...schema, sections: schema.sections.map((s) => (s.uid === uid ? fn(s) : s)) };
}

export function updateField(schema: FormSchema, uid: string, fn: (f: FormField) => FormField): FormSchema {
  return {
    ...schema,
    sections: schema.sections.map((s) => ({
      ...s,
      fields: s.fields.map((f) => {
        if (f.uid === uid) return fn(f);
        if (f.fields?.some((c) => c.uid === uid)) return { ...f, fields: f.fields.map((c) => (c.uid === uid ? fn(c) : c)) };
        return f;
      }),
    })),
  };
}

export function removeField(schema: FormSchema, uid: string): FormSchema {
  return {
    ...schema,
    sections: schema.sections.map((s) => ({
      ...s,
      fields: s.fields.filter((f) => f.uid !== uid).map((f) => (f.fields?.some((c) => c.uid === uid) ? { ...f, fields: f.fields.filter((c) => c.uid !== uid) } : f)),
    })),
  };
}

export function insertField(schema: FormSchema, sectionUid: string, index: number, field: FormField): FormSchema {
  return updateSection(schema, sectionUid, (s) => {
    const fields = [...s.fields];
    fields.splice(Math.max(0, Math.min(index, fields.length)), 0, field);
    return { ...s, fields };
  });
}

export function insertChild(schema: FormSchema, groupUid: string, index: number, child: FormField): FormSchema {
  return updateField(schema, groupUid, (g) => {
    const fields = [...(g.fields ?? [])];
    fields.splice(Math.max(0, Math.min(index, fields.length)), 0, child);
    return { ...g, fields };
  });
}

/** Move a top-level field to a section/index. */
export function moveField(schema: FormSchema, uid: string, toSectionUid: string, toIndex: number): FormSchema {
  const found = findField(schema, uid);
  if (!found || found.loc.cIdx !== null) return schema;
  const without = removeField(schema, uid);
  return insertField(without, toSectionUid, toIndex, found.field);
}

export function arrayMove<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Deep copy with fresh uids (sections, fields and children). */
export function cloneWithNewUids(field: FormField): FormField {
  return { ...structuredClone(field), uid: newUid(), fields: (field.fields ?? []).map((c) => ({ ...structuredClone(c), uid: newUid() })) };
}

/* ---------------- Factories ---------------- */

export function createField(type: FieldType, takenKeys: Set<string>): FormField {
  const label = defaultLabel(type);
  const base: FormField = {
    uid: newUid(),
    key: uniqueKey(slugify(label), takenKeys),
    type,
    label,
    description: null,
    placeholder: null,
    example: null,
    default_value: null,
    required: false,
    validation: {},
    options: [],
    visibility: "standard",
    conditions: null,
    sensitivity: "normal",
    export_visible: true,
    departments: [],
    entity_mapping: null,
    settings: {},
    archived: false,
    fields: [],
  };
  if (OPTION_TYPES.includes(type)) {
    base.options = [
      { value: "option_1", label: "Option 1" },
      { value: "option_2", label: "Option 2" },
    ];
  }
  switch (type) {
    case "currency":
      base.settings = { currency: "USD" };
      break;
    case "yes_no":
      base.settings = { include_unsure: false };
      break;
    case "repeatable_group":
      base.settings = { item_label: "Item", add_label: "Add another" };
      base.fields = [{ ...createField("short_text", new Set()), key: "name", label: "Name" }];
      break;
    case "qa_group":
      base.settings = { questions: ["First question"], add_label: "Add a question" };
      break;
    case "scenario_set":
      base.settings = { source: "reply", add_label: "Add a custom scenario" };
      break;
    case "heading":
      base.settings = { level: 2 };
      base.export_visible = false;
      break;
    case "info":
      base.settings = { content: "" };
      base.export_visible = false;
      break;
    case "integration":
      base.settings = { providers: ["calendly", "google", "microsoft", "manual"] };
      break;
    case "reference":
      base.settings = { source_group: "", source_label_key: "name", multiple: false };
      break;
    case "csv_upload":
      base.validation = { accept: ["csv"], max_size_mb: 5, max_files: 1 };
      base.settings = { target_group: "", column_map: {} };
      break;
    case "image":
      base.validation = { accept: ["jpg", "jpeg", "png", "webp"], max_size_mb: 5, max_files: 1 };
      break;
    case "file":
      base.validation = { max_size_mb: 20, max_files: 1 };
      break;
    case "files":
      base.validation = { max_size_mb: 20, max_files: 10 };
      break;
  }
  return base;
}

function defaultLabel(type: FieldType): string {
  switch (type) {
    case "heading":
      return "New heading";
    case "info":
      return "Information";
    case "consent":
      return "I confirm the information above is accurate.";
    default:
      return `New ${typeLabel(type).toLowerCase()} question`;
  }
}

export function createSection(takenKeys: Set<string>, index: number): FormSection {
  const title = `Section ${index + 1}`;
  return {
    uid: newUid(),
    key: uniqueKey(slugify(title), takenKeys),
    title,
    description: null,
    conditions: null,
    settings: { optional: false, icon: null },
    fields: [],
  };
}

export function emptySchema(kind: FormKind): FormSchema {
  return { kind, title: "", description: null, settings: {}, sections: [createSection(new Set(), 0)] };
}

/** Fill gaps (missing uids, arrays) so the editor can rely on the shape. */
export function hydrateSchema(schema: FormSchema | null | undefined, kind: FormKind): FormSchema {
  if (!schema || !Array.isArray(schema.sections)) return emptySchema(kind);
  const field = (f: FormField): FormField => ({
    ...f,
    uid: f.uid && /^[0-9A-Za-z]{26}$/.test(f.uid) ? f.uid : newUid(),
    options: f.options ?? [],
    validation: f.validation ?? {},
    settings: f.settings ?? {},
    departments: f.departments ?? [],
    fields: (f.fields ?? []).map(field),
  });
  return {
    ...schema,
    kind: schema.kind ?? kind,
    settings: schema.settings ?? {},
    sections: schema.sections.map((s) => ({
      ...s,
      uid: s.uid && /^[0-9A-Za-z]{26}$/.test(s.uid) ? s.uid : newUid(),
      settings: s.settings ?? {},
      fields: (s.fields ?? []).map(field),
    })),
  };
}

/* ---------------- Conditions ---------------- */

export function isGroup(rule: ConditionRule | ConditionGroup): rule is ConditionGroup {
  return typeof rule === "object" && rule !== null && "rules" in rule;
}

export function conditionRefs(cond: ConditionGroup | null | undefined): string[] {
  if (!cond) return [];
  return cond.rules.flatMap((r) => (isGroup(r) ? conditionRefs(r) : [r.field]));
}

export function countRules(cond: ConditionGroup | null | undefined): number {
  if (!cond) return 0;
  return cond.rules.reduce((n, r) => n + (isGroup(r) ? countRules(r) : 1), 0);
}

export type SourceField = FormField & { sectionTitle: string };

/**
 * Fields a target may reference in its conditions: value-holding, non-archived fields that come earlier.
 * For a child of a repeatable group: earlier siblings plus top-level fields before the group.
 */
export function earlierFields(
  schema: FormSchema,
  target: { kind: "section"; uid: string } | { kind: "field"; uid: string },
): SourceField[] {
  const out: SourceField[] = [];
  const ok = (f: FormField) => !f.archived && holdsValue(f.type);
  for (const s of schema.sections) {
    if (target.kind === "section" && s.uid === target.uid) return out;
    for (const f of s.fields) {
      if (target.kind === "field" && f.uid === target.uid) return out;
      const childIdx = (f.fields ?? []).findIndex((c) => c.uid === target.uid);
      if (target.kind === "field" && childIdx >= 0) {
        const siblings = (f.fields ?? []).slice(0, childIdx).filter(ok).map((c) => ({ ...c, sectionTitle: `${f.label} (in group)` }));
        return [...out, ...siblings];
      }
      if (ok(f)) out.push({ ...f, sectionTitle: s.title });
    }
  }
  return out;
}

/* ---------------- Validation (mirrors FormSchemaManager::normalize) ---------------- */

export type Issue = {
  severity: "error" | "warning";
  message: string;
  sectionUid?: string;
  fieldUid?: string;
  source: "local" | "server";
};

export function validateSchema(schema: FormSchema, operators: string[]): Issue[] {
  const issues: Issue[] = [];
  const err = (message: string, sectionUid?: string, fieldUid?: string, severity: Issue["severity"] = "error") =>
    issues.push({ message, sectionUid, fieldUid, severity, source: "local" });

  if (schema.sections.length === 0) err("A form requires at least one section.");
  const sKeys = new Map<string, number>();
  const topKeys = new Map<string, number>();
  for (const s of schema.sections) {
    sKeys.set(s.key, (sKeys.get(s.key) ?? 0) + 1);
    for (const f of s.fields) topKeys.set(f.key, (topKeys.get(f.key) ?? 0) + 1);
  }
  const allTop = new Set(topKeys.keys());

  const checkConditions = (cond: ConditionGroup | null | undefined, sectionUid: string, fieldUid: string | undefined, allowed: Set<string>, earlier: Set<string>, self?: string, depth = 0) => {
    if (!cond) return;
    if (depth > 3) err("Conditions may be nested at most three levels deep.", sectionUid, fieldUid);
    for (const r of cond.rules) {
      if (isGroup(r)) {
        checkConditions(r, sectionUid, fieldUid, allowed, earlier, self, depth + 1);
        continue;
      }
      if (!r.field) err("A condition rule has no field selected.", sectionUid, fieldUid);
      else if (r.field === self || !allowed.has(r.field)) err(`A condition references an unknown field "${r.field}".`, sectionUid, fieldUid);
      else if (!earlier.has(r.field)) err(`A condition references "${r.field}", which comes later in the form.`, sectionUid, fieldUid, "warning");
      if (!operators.includes(r.operator)) err(`Unsupported operator "${r.operator}".`, sectionUid, fieldUid);
    }
  };

  const checkField = (f: FormField, sectionUid: string, nested: boolean) => {
    const where = `"${f.label || f.key}"`;
    if (!KEY_PATTERN.test(f.key)) err(`${where}: keys must start with a letter and use only lowercase letters, numbers and underscores.`, sectionUid, f.uid);
    if (nested && NOT_NESTABLE.includes(f.type)) err(`${where}: groups and secure components cannot be nested in a repeatable group.`, sectionUid, f.uid);
    if (OPTION_TYPES.includes(f.type)) {
      const opts = f.options ?? [];
      if (opts.length === 0) err(`${where}: choice fields require at least one option.`, sectionUid, f.uid);
      if (opts.some((o) => !o.value?.trim())) err(`${where}: every option needs a value.`, sectionUid, f.uid);
      const values = opts.map((o) => o.value.trim());
      if (new Set(values).size !== values.length) err(`${where}: option values must be unique.`, sectionUid, f.uid, "warning");
    }
    if (f.type === "repeatable_group") {
      const children = f.fields ?? [];
      if (children.length === 0) err(`${where}: repeatable groups require at least one field.`, sectionUid, f.uid);
      const seen = new Set<string>();
      for (const c of children) {
        if (seen.has(c.key)) err(`Duplicate key "${c.key}" in group ${where}.`, sectionUid, c.uid);
        seen.add(c.key);
        checkField(c, sectionUid, true);
      }
    }
    const attr = f.entity_mapping?.attribute;
    if (attr && !ATTRIBUTE_PATTERN.test(attr)) err(`${where}: invalid entity attribute "${attr}".`, sectionUid, f.uid);
    if (f.type === "reference" && !f.settings?.source_group) err(`${where}: choose the group this reference reads from.`, sectionUid, f.uid, "warning");
    if (f.type === "csv_upload" && !f.settings?.target_group) err(`${where}: choose the group rows are imported into.`, sectionUid, f.uid, "warning");
    if (FILE_TYPES.includes(f.type) && (f.validation?.max_size_mb ?? 1) <= 0) err(`${where}: the maximum file size must be positive.`, sectionUid, f.uid);
    if (GROUP_TYPES.includes(f.type) && f.type !== "repeatable_group" && (f.fields?.length ?? 0) > 0) {
      err(`${where}: nested fields are only kept for repeatable groups.`, sectionUid, f.uid, "warning");
    }
  };

  const earlier = new Set<string>();
  for (const s of schema.sections) {
    if (!KEY_PATTERN.test(s.key)) err(`Section "${s.title}": keys must start with a letter and use only lowercase letters, numbers and underscores.`, s.uid);
    if ((sKeys.get(s.key) ?? 0) > 1) err(`Duplicate section key "${s.key}".`, s.uid);
    checkConditions(s.conditions, s.uid, undefined, allTop, new Set(earlier));
    for (const f of s.fields) {
      if ((topKeys.get(f.key) ?? 0) > 1) err(`Duplicate field key "${f.key}".`, s.uid, f.uid);
      checkField(f, s.uid, false);
      checkConditions(f.conditions, s.uid, f.uid, allTop, new Set(earlier), f.key);
      const siblings = (f.fields ?? []).map((c) => c.key);
      const before = new Set(earlier);
      for (const c of f.fields ?? []) {
        checkConditions(c.conditions, s.uid, c.uid, new Set([...allTop, ...siblings]), new Set(before), c.key);
        before.add(c.key);
      }
      earlier.add(f.key);
    }
  }
  return issues;
}

/**
 * Map Laravel validation keys from FormSchemaManager::normalize onto the schema that was sent.
 * Keys look like `sections.0.fields.2.fields.1.key`, `sections.1.conditions.rules.0.field`,
 * `conditions.<fieldKey>`, `conditions.<groupKey>.<childKey>` or `conditions.<sectionKey>`.
 */
export function mapServerErrors(errors: Record<string, string[]>, schema: FormSchema): Issue[] {
  const out: Issue[] = [];
  for (const [path, messages] of Object.entries(errors)) {
    const message = messages[0] ?? "Invalid value.";
    let sectionUid: string | undefined;
    let fieldUid: string | undefined;
    const m = path.match(/^sections\.(\d+)(?:\.fields\.(\d+)(?:\.fields\.(\d+))?)?/);
    if (m) {
      const s = schema.sections[Number(m[1])];
      sectionUid = s?.uid;
      if (s && m[2] !== undefined) {
        const f = s.fields[Number(m[2])];
        fieldUid = f?.uid;
        if (f && m[3] !== undefined) fieldUid = f.fields?.[Number(m[3])]?.uid ?? fieldUid;
      }
    } else if (path.startsWith("conditions.")) {
      const [first, second] = path.slice("conditions.".length).split(".");
      for (const s of schema.sections) {
        const f = s.fields.find((x) => x.key === first);
        if (f) {
          sectionUid = s.uid;
          fieldUid = second ? (f.fields?.find((c) => c.key === second)?.uid ?? f.uid) : f.uid;
          break;
        }
      }
      if (!sectionUid) sectionUid = schema.sections.find((s) => s.key === first)?.uid;
    }
    out.push({ severity: "error", message, sectionUid, fieldUid, source: "server" });
  }
  return out;
}
