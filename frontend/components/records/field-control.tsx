"use client";

import { useState } from "react";
import { Controller, useFieldArray, type Control, type FieldValues, type RegisterOptions } from "react-hook-form";
import { Plus, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { humanize } from "@/lib/format";
import type { FieldDef, Option } from "./types";
import { useRelationOptions } from "./use-relation-options";

const NONE = "__none__";

const idFor = (name: string) => `f-${name.replace(/[^a-zA-Z0-9_-]/g, "-")}`;

function rulesFor(field: FieldDef): RegisterOptions {
  const rules: RegisterOptions = {};
  if (field.required) {
    rules.validate = {
      required: (v: unknown) => (Array.isArray(v) ? v.length > 0 : v !== "" && v !== null && v !== undefined) || `${field.label} is required.`,
    };
  }
  const extra: Record<string, (v: unknown) => true | string> = {};
  if (field.maxLength) extra.maxLength = (v) => typeof v !== "string" || v.length <= field.maxLength! || `Use at most ${field.maxLength} characters.`;
  if (field.size) extra.size = (v) => typeof v !== "string" || v === "" || /^[A-Za-z]{3}$/.test(v.trim()) || "Use a 3-letter ISO code.";
  if (field.type === "email") extra.email = (v) => typeof v !== "string" || v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || "Enter a valid email address.";
  if (field.type === "url")
    extra.url = (v) => {
      if (typeof v !== "string" || v === "") return true;
      try {
        const u = new URL(v);
        return ["http:", "https:"].includes(u.protocol) || "Enter a valid URL starting with https://";
      } catch {
        return "Enter a valid URL starting with https://";
      }
    };
  if (field.type === "number")
    extra.number = (v) => {
      if (v === "" || v === null || v === undefined) return true;
      const n = Number(v);
      if (Number.isNaN(n)) return "Enter a number.";
      if (field.integer && !Number.isInteger(n)) return "Enter a whole number.";
      if (field.min !== undefined && n < field.min) return `Must be at least ${field.min}.`;
      if (field.max !== undefined && n > field.max) return `Must be at most ${field.max}.`;
      return true;
    };
  if (field.maxItems) extra.maxItems = (v) => !Array.isArray(v) || v.length <= field.maxItems! || `Add at most ${field.maxItems} items.`;
  rules.validate = { ...(rules.validate as object), ...extra };
  return rules;
}

type Props = {
  field: FieldDef;
  name?: string;
  control: Control<FieldValues>;
  clientId?: string;
  disabled?: boolean;
  overridden?: boolean;
  /** Options to disable in a select (value -> reason). */
  disabledOptions?: Record<string, string>;
};

export function FieldControl({ field, name = field.name, control, clientId, disabled, overridden, disabledOptions }: Props) {
  if (field.type === "repeater") return <RepeaterControl field={field} name={name} control={control} clientId={clientId} disabled={disabled} overridden={overridden} />;

  const id = idFor(name);
  const descId = `${id}-desc`;
  const errId = `${id}-err`;
  const label = (
    <span className="flex items-center gap-2">
      {field.label}
      {field.required ? <span aria-hidden className="text-destructive">*</span> : null}
      {overridden ? (
        <Badge variant="outline" className="font-normal text-info">
          Admin override
        </Badge>
      ) : null}
    </span>
  );

  return (
    <Controller
      name={name}
      control={control}
      rules={rulesFor(field)}
      render={({ field: f, fieldState }) => {
        const invalid = !!fieldState.error;
        const describedBy = [field.description ? descId : null, invalid ? errId : null].filter(Boolean).join(" ") || undefined;
        const common = { id, "aria-invalid": invalid || undefined, "aria-describedby": describedBy, disabled };
        const error = fieldState.error ? <FieldError id={errId}>{fieldState.error.message}</FieldError> : null;
        const desc = field.description ? <FieldDescription id={descId}>{field.description}</FieldDescription> : null;

        if (field.type === "boolean") {
          return (
            <Field orientation="horizontal" data-invalid={invalid || undefined}>
              <Switch {...common} checked={!!f.value} onCheckedChange={(v) => f.onChange(v)} onBlur={f.onBlur} />
              <FieldLabel htmlFor={id} className="font-normal">
                {label}
              </FieldLabel>
              {desc}
              {error}
            </Field>
          );
        }

        if (field.type === "multiselect" || field.type === "relation-multi") {
          return (
            <FieldSet data-invalid={invalid || undefined}>
              <FieldLegend variant="label">{label}</FieldLegend>
              {desc}
              <MultiCheck field={field} clientId={clientId} value={(f.value as string[]) ?? []} onChange={f.onChange} disabled={disabled} idBase={id} />
              {error}
            </FieldSet>
          );
        }

        let control: React.ReactNode;
        switch (field.type) {
          case "textarea":
            control = <Textarea {...common} name={f.name} ref={f.ref} value={(f.value as string) ?? ""} onChange={f.onChange} onBlur={f.onBlur} placeholder={field.placeholder} rows={4} />;
            break;
          case "select":
            control = (
              <Select value={(f.value as string) || NONE} onValueChange={(v) => f.onChange(v === NONE ? "" : v)} disabled={disabled}>
                <SelectTrigger {...common} className="w-full" onBlur={f.onBlur}>
                  <SelectValue placeholder="Select…" />
                </SelectTrigger>
                <SelectContent>
                  {!field.required ? <SelectItem value={NONE}>Not set</SelectItem> : null}
                  {(field.options ?? []).map((o) => (
                    <SelectItem key={o.value} value={o.value} disabled={!!disabledOptions?.[o.value]}>
                      {o.label}
                      {disabledOptions?.[o.value] ? <span className="text-xs text-muted-foreground"> ({disabledOptions[o.value]})</span> : null}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            );
            break;
          case "relation":
            control = <RelationSelect field={field} clientId={clientId} value={(f.value as string) ?? ""} onChange={f.onChange} common={common} />;
            break;
          case "tags":
            control = <TagsInput id={id} value={(f.value as string[]) ?? []} onChange={f.onChange} disabled={disabled} describedBy={describedBy} invalid={invalid} />;
            break;
          case "keyvalue":
            control = <KeyValueEditor id={id} value={(f.value as Record<string, unknown>) ?? {}} onChange={f.onChange} disabled={disabled} />;
            break;
          default:
            control = (
              <Input
                {...common}
                name={f.name}
                ref={f.ref}
                type={field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "email" ? "email" : field.type === "url" ? "url" : "text"}
                inputMode={field.type === "number" ? "decimal" : undefined}
                step={field.type === "number" ? (field.integer ? 1 : "any") : undefined}
                value={(f.value as string) ?? ""}
                onChange={f.onChange}
                onBlur={f.onBlur}
                placeholder={field.placeholder}
              />
            );
        }

        return (
          <Field data-invalid={invalid || undefined}>
            <FieldLabel htmlFor={id}>{label}</FieldLabel>
            {control}
            {desc}
            {error}
          </Field>
        );
      }}
    />
  );
}

function RelationSelect({
  field,
  clientId,
  value,
  onChange,
  common,
}: {
  field: FieldDef;
  clientId?: string;
  value: string;
  onChange: (v: string) => void;
  common: { id: string; disabled?: boolean; "aria-invalid"?: boolean; "aria-describedby"?: string };
}) {
  const { options, isLoading, allowed } = useRelationOptions(clientId, field.relation);
  const known = options.some((o) => o.value === value);
  return (
    <>
      <Select value={value || NONE} onValueChange={(v) => onChange(v === NONE ? "" : v)} disabled={common.disabled || isLoading}>
        <SelectTrigger {...common} className="w-full">
          <SelectValue placeholder={isLoading ? "Loading…" : "Select…"} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>Not set</SelectItem>
          {value && !known && !isLoading ? <SelectItem value={value}>Current selection</SelectItem> : null}
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!allowed ? <p className="text-xs text-muted-foreground">You do not have access to list these records.</p> : null}
      {allowed && !isLoading && options.length === 0 ? <p className="text-xs text-muted-foreground">No records to link yet.</p> : null}
    </>
  );
}

function MultiCheck({
  field,
  clientId,
  value,
  onChange,
  disabled,
  idBase,
}: {
  field: FieldDef;
  clientId?: string;
  value: string[];
  onChange: (v: string[]) => void;
  disabled?: boolean;
  idBase: string;
}) {
  const relation = useRelationOptions(field.type === "relation-multi" ? clientId : undefined, field.type === "relation-multi" ? field.relation : undefined);
  const options: Option[] = field.type === "relation-multi" ? relation.options : (field.options ?? []);
  if (field.type === "relation-multi" && relation.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (field.type === "relation-multi" && !relation.allowed) return <p className="text-sm text-muted-foreground">You do not have access to list these records.</p>;
  if (!options.length) return <p className="text-sm text-muted-foreground">No records to link yet.</p>;
  const toggle = (v: string, on: boolean) => onChange(on ? [...value, v] : value.filter((x) => x !== v));
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map((o) => {
        const id = `${idBase}-${o.value}`;
        return (
          <div key={o.value} className="flex items-center gap-2">
            <Checkbox id={id} checked={value.includes(o.value)} onCheckedChange={(c) => toggle(o.value, !!c)} disabled={disabled} />
            <label htmlFor={id} className="text-sm">
              {o.label}
            </label>
          </div>
        );
      })}
    </div>
  );
}

function TagsInput({
  id,
  value,
  onChange,
  disabled,
  describedBy,
  invalid,
}: {
  id: string;
  value: string[];
  onChange: (v: string[]) => void;
  disabled?: boolean;
  describedBy?: string;
  invalid?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const parts = draft
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && !value.includes(s));
    if (parts.length) onChange([...value, ...parts]);
    setDraft("");
  };
  return (
    <div className="space-y-2">
      {value.length ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Added values">
          {value.map((tag) => (
            <li key={tag}>
              <Badge variant="secondary" className="gap-1 pr-0.5 font-normal">
                {tag}
                <button
                  type="button"
                  className="inline-flex size-6 items-center justify-center rounded hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  onClick={() => onChange(value.filter((v) => v !== tag))}
                  aria-label={`Remove ${tag}`}
                  disabled={disabled}
                >
                  <X className="size-3" aria-hidden />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex gap-2">
        <Input
          id={id}
          value={draft}
          disabled={disabled}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          placeholder="Type and press Enter (comma-separated allowed)"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          onBlur={() => draft.trim() && add()}
        />
        <Button type="button" variant="outline" onClick={add} disabled={disabled || !draft.trim()}>
          Add
        </Button>
      </div>
    </div>
  );
}

/**
 * Editor for free-form JSON objects captured from the client form. String values are editable as text,
 * booleans as switches and string lists as comma-separated text; other structures are shown read-only.
 */
function KeyValueEditor({ id, value, onChange, disabled }: { id: string; value: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void; disabled?: boolean }) {
  const [newKey, setNewKey] = useState("");
  const entries = Object.entries(value ?? {});
  const set = (k: string, v: unknown) => onChange({ ...value, [k]: v });
  const remove = (k: string) => {
    const next = { ...value };
    delete next[k];
    onChange(next);
  };
  const addKey = () => {
    const key = newKey
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    if (!key || key in (value ?? {})) return;
    set(key, "");
    setNewKey("");
  };

  return (
    <div className="space-y-3 rounded-lg border p-3">
      {entries.length === 0 ? <p className="text-sm text-muted-foreground">No values yet.</p> : null}
      {entries.map(([k, v]) => {
        const fid = `${id}-${k}`;
        const isList = Array.isArray(v) && v.every((x) => typeof x === "string" || typeof x === "number");
        return (
          <div key={k} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={fid} className="text-sm font-medium">
                {humanize(k)}
              </label>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => remove(k)} disabled={disabled} aria-label={`Remove ${humanize(k)}`}>
                <Trash2 aria-hidden />
              </Button>
            </div>
            {typeof v === "boolean" ? (
              <div className="flex items-center gap-2">
                <Switch id={fid} checked={v} onCheckedChange={(c) => set(k, c)} disabled={disabled} />
                <span className="text-sm text-muted-foreground">{v ? "Yes" : "No"}</span>
              </div>
            ) : typeof v === "string" || typeof v === "number" || v === null ? (
              <Textarea id={fid} rows={2} value={v === null ? "" : String(v)} onChange={(e) => set(k, e.target.value)} disabled={disabled} />
            ) : isList ? (
              <>
                <Input
                  id={fid}
                  value={(v as unknown[]).join(", ")}
                  onChange={(e) =>
                    set(
                      k,
                      e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    )
                  }
                  disabled={disabled}
                />
                <p className="text-xs text-muted-foreground">Comma-separated list.</p>
              </>
            ) : (
              <pre id={fid} className="max-h-40 overflow-auto rounded-md bg-secondary p-2 text-xs whitespace-pre-wrap">
                {JSON.stringify(v, null, 2)}
              </pre>
            )}
          </div>
        );
      })}
      <div className="flex gap-2 border-t pt-3">
        <label htmlFor={`${id}-new`} className="sr-only">
          New value name
        </label>
        <Input id={`${id}-new`} value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="New value name" disabled={disabled} />
        <Button type="button" variant="outline" onClick={addKey} disabled={disabled || !newKey.trim()}>
          <Plus aria-hidden />
          Add
        </Button>
      </div>
    </div>
  );
}

function RepeaterControl({ field, name, control, clientId, disabled, overridden }: { field: FieldDef; name: string; control: Control<FieldValues>; clientId?: string; disabled?: boolean; overridden?: boolean }) {
  const { fields, append, remove } = useFieldArray({ control, name });
  const noun = field.itemLabel ?? "item";
  const blank = () => {
    const row: Record<string, unknown> = {};
    (field.itemFields ?? []).forEach((f) => {
      row[f.name] = f.type === "boolean" ? f.name === "is_active" || f.name === "is_included" : "";
    });
    return row;
  };
  const full = field.maxItems !== undefined && fields.length >= field.maxItems;
  return (
    <FieldSet>
      <FieldLegend variant="label" className="flex items-center gap-2">
        {field.label}
        {overridden ? (
          <Badge variant="outline" className="font-normal text-info">
            Admin override
          </Badge>
        ) : null}
      </FieldLegend>
      {fields.length === 0 ? <p className="text-sm text-muted-foreground">No {noun}s added.</p> : null}
      <div className="space-y-3">
        {fields.map((item, index) => (
          <div key={item.id} className="space-y-3 rounded-lg border p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                {humanize(noun)} {index + 1}
              </span>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => remove(index)} disabled={disabled} aria-label={`Remove ${noun} ${index + 1}`}>
                <Trash2 aria-hidden />
              </Button>
            </div>
            {(field.itemFields ?? []).map((sub) => (
              <FieldControl key={sub.name} field={sub} name={`${name}.${index}.${sub.name}`} control={control} clientId={clientId} disabled={disabled} />
            ))}
          </div>
        ))}
      </div>
      <div>
        <Button type="button" variant="outline" size="sm" onClick={() => append(blank())} disabled={disabled || full}>
          <Plus aria-hidden />
          Add {noun}
        </Button>
        {full ? <p className="mt-1 text-xs text-muted-foreground">Maximum of {field.maxItems} reached.</p> : null}
      </div>
    </FieldSet>
  );
}
