"use client";

import { useState } from "react";
import { GitBranch, MousePointerClick, Plus, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { humanize } from "@/lib/format";
import type { FormField, FormSchema } from "@/lib/types";
import { ConditionBuilder } from "./condition-builder";
import type { EditorOps } from "./editor-ops";
import { OptionsEditor } from "./options-editor";
import { earlierFields, KEY_HELP, slugify, topLevelKeys, uniqueKey, type Issue } from "./schema-utils";
import { TypeSettings } from "./type-settings";
import {
  ACCEPT_EXTENSIONS,
  ATTRIBUTE_PATTERN,
  COMPONENT_TYPES,
  DISPLAY_TYPES,
  ENTITIES,
  FIELD_TYPE_INFO,
  FILE_TYPES,
  GROUP_TYPES,
  KEY_PATTERN,
  KNOWN_DEPARTMENTS,
  MULTI_TYPES,
  NUMERIC_TYPES,
  OPTION_TYPES,
  TEXT_TYPES,
  typeLabel,
  type BuilderMeta,
} from "./types";

type Selected = { field: FormField; parent: FormField | null } | null;

export function Inspector({
  schema,
  selected,
  readOnly,
  meta,
  issues,
  publishedKeys,
  autoKey,
  ops,
}: {
  schema: FormSchema;
  selected: Selected;
  readOnly: boolean;
  meta: BuilderMeta;
  issues: Issue[];
  publishedKeys: Map<string, string>;
  autoKey: boolean;
  ops: EditorOps;
}) {
  if (!selected) {
    return (
      <aside aria-label="Field inspector" className="rounded-lg border bg-background p-6 text-center text-sm text-muted-foreground xl:sticky xl:top-4">
        <MousePointerClick className="mx-auto mb-2 size-5" aria-hidden />
        Select a field to edit its settings.
      </aside>
    );
  }
  return (
    <FieldInspector
      key={selected.field.uid}
      schema={schema}
      field={selected.field}
      parent={selected.parent}
      readOnly={readOnly}
      meta={meta}
      issues={issues.filter((i) => i.fieldUid === selected.field.uid)}
      publishedKey={publishedKeys.get(selected.field.uid)}
      autoKey={autoKey}
      ops={ops}
    />
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 px-4 py-4">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

function NumberField({
  id,
  label,
  value,
  readOnly,
  min = 0,
  step,
  onChange,
}: {
  id: string;
  label: string;
  value: number | null | undefined;
  readOnly: boolean;
  min?: number;
  step?: string;
  onChange: (v: number | undefined) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="number"
        min={min}
        step={step}
        value={value ?? ""}
        disabled={readOnly}
        onChange={(e) => onChange(e.target.value === "" || Number.isNaN(Number(e.target.value)) ? undefined : Number(e.target.value))}
      />
    </Field>
  );
}

function FieldInspector({
  schema,
  field,
  parent,
  readOnly,
  meta,
  issues,
  publishedKey,
  autoKey,
  ops,
}: {
  schema: FormSchema;
  field: FormField;
  parent: FormField | null;
  readOnly: boolean;
  meta: BuilderMeta;
  issues: Issue[];
  publishedKey: string | undefined;
  autoKey: boolean;
  ops: EditorOps;
}) {
  const [newDept, setNewDept] = useState("");
  const uid = field.uid;
  const id = (k: string) => `insp-${uid}-${k}`;
  const set = (patch: Partial<FormField>) => ops.updateField(uid, (f) => ({ ...f, ...patch }));
  const setValidation = (key: keyof NonNullable<FormField["validation"]>, value: unknown) =>
    ops.updateField(uid, (f) => {
      const v = { ...(f.validation ?? {}) } as Record<string, unknown>;
      if (value === undefined || value === null) delete v[key];
      else v[key] = value;
      return { ...f, validation: v };
    });

  const t = field.type;
  const isDisplay = DISPLAY_TYPES.includes(t);
  const isComponent = COMPONENT_TYPES.includes(t);
  const holds = !isDisplay && !isComponent;
  const takenKeys = parent ? new Set((parent.fields ?? []).filter((c) => c.uid !== uid).map((c) => c.key)) : topLevelKeys(schema, uid);
  const keyInvalid = !KEY_PATTERN.test(field.key);
  const keyTaken = takenKeys.has(field.key);
  const sources = earlierFields(schema, { kind: "field", uid });
  const v = field.validation ?? {};
  const departments = field.departments ?? [];
  const deptOptions = [...new Set([...KNOWN_DEPARTMENTS, ...departments])];
  const mapping = field.entity_mapping ?? null;
  const attrInvalid = !!mapping?.attribute && !ATTRIBUTE_PATTERN.test(mapping.attribute);
  const Icon = FIELD_TYPE_INFO[t]?.icon;

  const setMapping = (patch: { entity?: string | null; attribute?: string | null }) => {
    const next = { entity: mapping?.entity ?? null, attribute: mapping?.attribute ?? null, ...patch };
    set({ entity_mapping: next.entity || next.attribute ? next : null });
  };

  return (
    <aside aria-label="Field inspector" className="rounded-lg border bg-background xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto">
      <div className="flex items-start gap-2 border-b px-4 py-3">
        {Icon ? <Icon className="mt-0.5 size-4 text-muted-foreground" aria-hidden /> : null}
        <div className="min-w-0">
          <h2 className="text-sm font-medium">{typeLabel(t)}</h2>
          {parent ? <p className="text-xs text-muted-foreground">Inside group “{parent.label}”</p> : null}
        </div>
        {field.archived ? <Badge variant="secondary" className="ml-auto">Archived</Badge> : null}
      </div>

      {issues.length ? (
        <ul className="space-y-1 border-b bg-destructive/5 px-4 py-3 text-sm" role="alert">
          {issues.map((i, n) => (
            <li key={n} className={`flex gap-2 ${i.severity === "error" ? "text-destructive" : "text-warning"}`}>
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                {i.message}
                {i.source === "server" ? " (server)" : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <Section title="Basics">
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor={id("label")}>{t === "consent" ? "Checkbox text" : isDisplay ? "Text" : "Label"}</FieldLabel>
            <Textarea
              id={id("label")}
              rows={2}
              className="min-h-0"
              value={field.label}
              maxLength={500}
              disabled={readOnly}
              onChange={(e) => {
                const label = e.target.value;
                if (autoKey) set({ label, key: uniqueKey(slugify(label), takenKeys) });
                else set({ label });
              }}
            />
          </Field>
          <Field data-invalid={keyInvalid || keyTaken}>
            <FieldLabel htmlFor={id("key")}>Key</FieldLabel>
            <Input
              id={id("key")}
              className="font-mono text-xs"
              value={field.key}
              maxLength={100}
              disabled={readOnly}
              aria-invalid={keyInvalid || keyTaken}
              aria-describedby={id("key-help")}
              onChange={(e) => {
                ops.stopAutoKey(uid);
                set({ key: e.target.value.toLowerCase().replace(/\s+/g, "_") });
              }}
            />
            <FieldDescription id={id("key-help")}>
              {keyInvalid ? (
                <span className="text-destructive">{KEY_HELP}</span>
              ) : keyTaken ? (
                <span className="text-destructive">Another field {parent ? "in this group " : ""}already uses this key.</span>
              ) : autoKey ? (
                "Generated from the label until you edit it."
              ) : (
                "Stable identifier for answers, exports and conditions."
              )}
              {publishedKey && publishedKey !== field.key ? (
                <span className="mt-1 block text-warning">
                  Published as “{publishedKey}”. Changing the key of a published field changes exports, integrations and conditions that use it.
                  Collected answers are matched by the field’s internal id during migration.
                </span>
              ) : null}
            </FieldDescription>
          </Field>
          {!isDisplay ? (
            <Field>
              <FieldLabel htmlFor={id("description")}>Help text</FieldLabel>
              <Textarea
                id={id("description")}
                rows={2}
                maxLength={5000}
                value={field.description ?? ""}
                disabled={readOnly}
                onChange={(e) => set({ description: e.target.value || null })}
              />
              <FieldDescription>Plain text only.</FieldDescription>
            </Field>
          ) : null}
          {holds && !GROUP_TYPES.includes(t) && !FILE_TYPES.includes(t) && t !== "consent" && t !== "toggle" && t !== "yes_no" ? (
            <Field>
              <FieldLabel htmlFor={id("placeholder")}>Placeholder</FieldLabel>
              <Input id={id("placeholder")} maxLength={255} value={field.placeholder ?? ""} disabled={readOnly} onChange={(e) => set({ placeholder: e.target.value || null })} />
            </Field>
          ) : null}
          {holds && t !== "consent" ? (
            <Field>
              <FieldLabel htmlFor={id("example")}>Example answer</FieldLabel>
              <Textarea id={id("example")} rows={2} maxLength={5000} value={field.example ?? ""} disabled={readOnly} onChange={(e) => set({ example: e.target.value || null })} />
            </Field>
          ) : null}
          <DefaultValue field={field} readOnly={readOnly} id={id("default")} onChange={(default_value) => set({ default_value })} />
          {holds ? (
            <Field orientation="horizontal">
              <Switch id={id("required")} checked={!!field.required} disabled={readOnly} onCheckedChange={(required) => set({ required })} />
              <FieldLabel htmlFor={id("required")} className="font-normal">
                Required
              </FieldLabel>
            </Field>
          ) : null}
        </FieldGroup>
      </Section>

      {OPTION_TYPES.includes(t) ? (
        <>
          <Separator />
          <Section title="Options">
            <OptionsEditor idPrefix={id("options")} options={field.options ?? []} readOnly={readOnly} onChange={(options) => set({ options })} />
          </Section>
        </>
      ) : null}

      {holds && (TEXT_TYPES.includes(t) || NUMERIC_TYPES.includes(t) || MULTI_TYPES.includes(t) || GROUP_TYPES.includes(t) || FILE_TYPES.includes(t)) ? (
        <>
          <Separator />
          <Section title="Validation">
            <div className="grid grid-cols-2 gap-3">
              {TEXT_TYPES.includes(t) ? (
                <>
                  <NumberField id={id("min_length")} label="Min length" value={v.min_length} readOnly={readOnly} onChange={(x) => setValidation("min_length", x)} />
                  <NumberField id={id("max_length")} label="Max length" value={v.max_length} readOnly={readOnly} onChange={(x) => setValidation("max_length", x)} />
                </>
              ) : null}
              {NUMERIC_TYPES.includes(t) ? (
                <>
                  <NumberField id={id("min")} label="Minimum" min={-1e12} step="any" value={v.min} readOnly={readOnly} onChange={(x) => setValidation("min", x)} />
                  <NumberField id={id("max")} label="Maximum" min={-1e12} step="any" value={v.max} readOnly={readOnly} onChange={(x) => setValidation("max", x)} />
                </>
              ) : null}
              {MULTI_TYPES.includes(t) || GROUP_TYPES.includes(t) ? (
                <>
                  <NumberField id={id("min_items")} label="Min items" value={v.min_items} readOnly={readOnly} onChange={(x) => setValidation("min_items", x)} />
                  <NumberField id={id("max_items")} label="Max items" value={v.max_items} readOnly={readOnly} onChange={(x) => setValidation("max_items", x)} />
                </>
              ) : null}
              {FILE_TYPES.includes(t) ? (
                <>
                  {t === "files" ? (
                    <NumberField id={id("max_files")} label="Max files" value={v.max_files} readOnly={readOnly} onChange={(x) => setValidation("max_files", x)} />
                  ) : null}
                  <NumberField id={id("max_size_mb")} label="Max size (MB)" step="any" value={v.max_size_mb} readOnly={readOnly} onChange={(x) => setValidation("max_size_mb", x)} />
                </>
              ) : null}
            </div>
            {FILE_TYPES.includes(t) ? (
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Accepted file types</legend>
                <div className="grid grid-cols-3 gap-2">
                  {ACCEPT_EXTENSIONS.map((ext) => {
                    const accept = v.accept ?? [];
                    return (
                      <div key={ext} className="flex items-center gap-2">
                        <Checkbox
                          id={id(`accept-${ext}`)}
                          checked={accept.includes(ext)}
                          disabled={readOnly}
                          onCheckedChange={(on) => setValidation("accept", on ? [...accept, ext] : accept.filter((x) => x !== ext))}
                        />
                        <label htmlFor={id(`accept-${ext}`)} className="font-mono text-xs">
                          .{ext}
                        </label>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Leave all unchecked to allow every supported type.</p>
              </fieldset>
            ) : null}
          </Section>
        </>
      ) : null}

      <Separator />
      <Section title={`${typeLabel(t)} settings`}>
        <TypeSettings field={field} schema={schema} meta={meta} readOnly={readOnly} onChange={(settings) => set({ settings })} />
      </Section>

      <Separator />
      <Section title="Visibility">
        <FieldGroup className="gap-4">
          {!parent ? (
            <Field>
              <FieldLabel htmlFor={id("visibility")}>Placement</FieldLabel>
              <Select value={field.visibility ?? "standard"} disabled={readOnly} onValueChange={(x) => set({ visibility: x as "standard" | "advanced" })}>
                <SelectTrigger id={id("visibility")} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="standard">Standard (always shown)</SelectItem>
                  <SelectItem value="advanced">Advanced (under “Show more”)</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          <div>
            <h4 className="mb-1 flex items-center gap-2 text-sm font-medium">
              <GitBranch className="size-4 text-muted-foreground" aria-hidden />
              Show this field only when…
            </h4>
            <ConditionBuilder
              idPrefix={id("cond")}
              value={field.conditions ?? null}
              sources={sources}
              operators={meta.operators}
              readOnly={readOnly}
              onChange={(conditions) => set({ conditions })}
              emptyHint={parent ? "Always shown. Can depend on earlier fields in the group or the form." : "Always shown."}
            />
          </div>
        </FieldGroup>
      </Section>

      {holds ? (
        <>
          <Separator />
          <Section title="Data handling">
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor={id("sensitivity")}>Sensitivity</FieldLabel>
                <Select value={field.sensitivity ?? "normal"} disabled={readOnly} onValueChange={(sensitivity) => set({ sensitivity })}>
                  <SelectTrigger id={id("sensitivity")} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="normal">Normal</SelectItem>
                    <SelectItem value="confidential">Confidential</SelectItem>
                    <SelectItem value="restricted">Restricted</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field orientation="horizontal">
                <Switch id={id("export")} checked={field.export_visible !== false} disabled={readOnly} onCheckedChange={(export_visible) => set({ export_visible })} />
                <FieldLabel htmlFor={id("export")} className="font-normal">
                  Include in exports
                </FieldLabel>
              </Field>
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Departments</legend>
                <div className="space-y-2">
                  {deptOptions.map((d) => (
                    <div key={d} className="flex items-center gap-2">
                      <Checkbox
                        id={id(`dept-${d}`)}
                        checked={departments.includes(d)}
                        disabled={readOnly}
                        onCheckedChange={(on) => set({ departments: on ? [...departments, d] : departments.filter((x) => x !== d) })}
                      />
                      <label htmlFor={id(`dept-${d}`)} className="text-sm">
                        {humanize(d)}
                      </label>
                    </div>
                  ))}
                </div>
                {!readOnly ? (
                  <div className="mt-2 flex gap-2">
                    <Input
                      aria-label="Add a department"
                      placeholder="Other department"
                      className="h-8"
                      maxLength={50}
                      value={newDept}
                      onChange={(e) => setNewDept(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          const d = slugify(newDept).replace(/^f_/, "");
                          if (newDept.trim() && !departments.includes(d)) set({ departments: [...departments, d] });
                          setNewDept("");
                        }
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label="Add department"
                      disabled={!newDept.trim()}
                      onClick={() => {
                        const d = slugify(newDept).replace(/^f_/, "");
                        if (!departments.includes(d)) set({ departments: [...departments, d] });
                        setNewDept("");
                      }}
                    >
                      <Plus aria-hidden />
                    </Button>
                  </div>
                ) : null}
              </fieldset>
            </FieldGroup>
          </Section>

          <Separator />
          <Section title="Entity mapping">
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor={id("entity")}>Entity</FieldLabel>
                <Select
                  value={mapping?.entity || "__none__"}
                  disabled={readOnly}
                  onValueChange={(x) => setMapping({ entity: x === "__none__" ? null : x })}
                >
                  <SelectTrigger id={id("entity")} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">{parent ? "Inherit from group" : "Not mapped"}</SelectItem>
                    {ENTITIES.map((e) => (
                      <SelectItem key={e} value={e}>
                        {humanize(e)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>
                  {t === "repeatable_group" || t === "scenario_set"
                    ? "Each item becomes a record of this entity on submission."
                    : parent
                      ? `Child fields write to the group’s entity${parent.entity_mapping?.entity ? ` (${humanize(parent.entity_mapping.entity)})` : ""}.`
                      : "Singleton fields usually map to Client."}
                </FieldDescription>
              </Field>
              <Field data-invalid={attrInvalid}>
                <FieldLabel htmlFor={id("attribute")}>Attribute</FieldLabel>
                <Input
                  id={id("attribute")}
                  className="font-mono text-xs"
                  placeholder="e.g. company_name or company_details.description"
                  maxLength={100}
                  value={mapping?.attribute ?? ""}
                  disabled={readOnly}
                  aria-invalid={attrInvalid}
                  aria-describedby={id("attribute-help")}
                  onChange={(e) => setMapping({ attribute: e.target.value.trim() || null })}
                />
                <FieldDescription id={id("attribute-help")}>
                  {attrInvalid ? <span className="text-destructive">Use lowercase letters, numbers, underscores and dots.</span> : "Column name; use dots for JSON paths."}
                </FieldDescription>
              </Field>
            </FieldGroup>
          </Section>
        </>
      ) : null}

      {!readOnly ? (
        <>
          <Separator />
          <div className="flex flex-wrap gap-2 px-4 py-4">
            <Button size="sm" variant="outline" onClick={() => ops.duplicateField(uid)}>
              Duplicate
            </Button>
            <Button size="sm" variant="outline" onClick={() => ops.setArchived(uid, !field.archived)}>
              {field.archived ? "Restore field" : "Archive field"}
            </Button>
          </div>
        </>
      ) : null}
    </aside>
  );
}

function DefaultValue({ field, readOnly, id, onChange }: { field: FormField; readOnly: boolean; id: string; onChange: (v: unknown) => void }) {
  const t = field.type;
  const value = field.default_value;
  if (["short_text", "long_text", "email", "phone", "url", "number", "currency"].includes(t)) {
    const numeric = t === "number" || t === "currency";
    return (
      <Field>
        <FieldLabel htmlFor={id}>Default value</FieldLabel>
        <Input
          id={id}
          type={numeric ? "number" : "text"}
          value={value === null || value === undefined ? "" : String(value)}
          disabled={readOnly}
          onChange={(e) => onChange(e.target.value === "" ? null : numeric ? Number(e.target.value) : e.target.value)}
        />
      </Field>
    );
  }
  if (t === "select" || t === "radio" || t === "yes_no") {
    const opts = t === "yes_no" ? [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }] : (field.options ?? []).filter((o) => o.value.trim());
    const current = typeof value === "string" && value ? value : "__none__";
    return (
      <Field>
        <FieldLabel htmlFor={id}>Default answer</FieldLabel>
        <Select value={current} disabled={readOnly} onValueChange={(x) => onChange(x === "__none__" ? null : x)}>
          <SelectTrigger id={id} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">No default</SelectItem>
            {current !== "__none__" && !opts.some((o) => o.value === current) ? <SelectItem value={current}>{current}</SelectItem> : null}
            {opts.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label || o.value}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    );
  }
  if (t === "toggle") {
    return (
      <Field orientation="horizontal">
        <Switch id={id} checked={value === true} disabled={readOnly} onCheckedChange={(x) => onChange(x ? true : null)} />
        <FieldLabel htmlFor={id} className="font-normal">
          On by default
        </FieldLabel>
      </Field>
    );
  }
  return null;
}

