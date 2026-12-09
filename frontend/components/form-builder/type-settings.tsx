"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { FormField, FormSchema } from "@/lib/types";
import { CURRENCIES, INTEGRATION_PROVIDERS, OPTION_TYPES, type BuilderMeta } from "./types";

type Settings = Record<string, unknown>;

const str = (v: unknown) => (typeof v === "string" ? v : "");
const NONE = "__none__";

/** Settings whitelisted by FormSchemaManager::normalizeSettings, shown per field type. */
export function TypeSettings({
  field,
  schema,
  meta,
  readOnly,
  onChange,
}: {
  field: FormField;
  schema: FormSchema;
  meta: BuilderMeta;
  readOnly: boolean;
  onChange: (settings: Settings) => void;
}) {
  const s: Settings = field.settings ?? {};
  const set = (key: string, value: unknown) => {
    const next = { ...s };
    if (value === undefined || value === "") delete next[key];
    else next[key] = value;
    onChange(next);
  };
  const id = (k: string) => `ts-${field.uid}-${k}`;
  const groups = schema.sections.flatMap((sec) => sec.fields).filter((f) => f.type === "repeatable_group" && !f.archived);

  const text = (key: string, label: string, help?: string, placeholder?: string) => (
    <Field key={key}>
      <FieldLabel htmlFor={id(key)}>{label}</FieldLabel>
      <Input id={id(key)} value={str(s[key])} placeholder={placeholder} disabled={readOnly} maxLength={255} onChange={(e) => set(key, e.target.value)} />
      {help ? <FieldDescription>{help}</FieldDescription> : null}
    </Field>
  );
  const toggle = (key: string, label: string) => (
    <Field key={key} orientation="horizontal">
      <Switch id={id(key)} checked={!!s[key]} disabled={readOnly} onCheckedChange={(v) => set(key, v)} />
      <FieldLabel htmlFor={id(key)} className="font-normal">
        {label}
      </FieldLabel>
    </Field>
  );
  const groupSelect = (key: string, label: string, help: string) => {
    const current = str(s[key]);
    return (
      <Field key={key}>
        <FieldLabel htmlFor={id(key)}>{label}</FieldLabel>
        <Select value={current || NONE} disabled={readOnly} onValueChange={(v) => set(key, v === NONE ? "" : v)}>
          <SelectTrigger id={id(key)} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>Choose a repeatable group</SelectItem>
            {current && !groups.some((g) => g.key === current) ? <SelectItem value={current}>{current} (not found)</SelectItem> : null}
            {groups.map((g) => (
              <SelectItem key={g.uid} value={g.key}>
                {g.label} ({g.key})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldDescription>{help}</FieldDescription>
      </Field>
    );
  };

  const items: React.ReactNode[] = [];
  const t = field.type;

  if (OPTION_TYPES.includes(t)) items.push(toggle("allow_other", "Allow an “Other” answer"));
  if (t === "yes_no") {
    items.push(text("yes_label", "Label for Yes", undefined, "Yes"), text("no_label", "Label for No", undefined, "No"), toggle("include_unsure", "Offer “Unsure” as a third answer"));
  }
  if (t === "currency") {
    const current = str(s.currency) || "USD";
    items.push(
      <Field key="currency">
        <FieldLabel htmlFor={id("currency")}>Currency</FieldLabel>
        <Select value={current} disabled={readOnly} onValueChange={(v) => set("currency", v)}>
          <SelectTrigger id={id("currency")} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(CURRENCIES.includes(current) ? CURRENCIES : [current, ...CURRENCIES]).map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>,
    );
  }
  if (t === "number" || t === "numeric_range") items.push(text("unit", "Unit", "Shown next to the input, e.g. “employees” or “%”."));
  if (t === "long_text" || t === "rich_text" || t === "paste") {
    items.push(
      <Field key="rows">
        <FieldLabel htmlFor={id("rows")}>Visible rows</FieldLabel>
        <Input
          id={id("rows")}
          type="number"
          min={1}
          max={30}
          value={typeof s.rows === "number" ? s.rows : ""}
          disabled={readOnly}
          onChange={(e) => set("rows", e.target.value === "" ? undefined : Math.max(1, Math.min(30, Number(e.target.value))))}
        />
      </Field>,
    );
  }
  if (t === "country") items.push(toggle("multiple", "Allow several countries"));
  if (t === "tags") {
    items.push(
      <ListSetting
        key="suggestions"
        id={id("suggestions")}
        label="Suggestions"
        help="One per line. Clients can still type their own."
        value={Array.isArray(s.suggestions) ? (s.suggestions as unknown[]).map(String) : []}
        readOnly={readOnly}
        onChange={(v) => set("suggestions", v.length ? v : undefined)}
      />,
    );
  }
  if (t === "image") {
    items.push(
      <Field key="crop_aspect">
        <FieldLabel htmlFor={id("crop_aspect")}>Crop aspect ratio</FieldLabel>
        <Input
          id={id("crop_aspect")}
          type="number"
          step="0.01"
          min={0}
          placeholder="e.g. 1 for square"
          value={typeof s.crop_aspect === "number" ? s.crop_aspect : ""}
          disabled={readOnly}
          onChange={(e) => set("crop_aspect", e.target.value === "" ? undefined : Number(e.target.value))}
        />
        <FieldDescription>Leave empty for no cropping.</FieldDescription>
      </Field>,
    );
  }
  if (t === "repeatable_group") {
    items.push(
      text("item_label", "Item label", "Name of one entry, e.g. “Contact”."),
      text("add_label", "Add button label", undefined, "Add another"),
      toggle("collapsed", "Collapse completed items"),
      toggle("duplicable", "Allow clients to duplicate an item"),
    );
  }
  if (t === "qa_group") {
    items.push(
      <ListSetting
        key="questions"
        id={id("questions")}
        label="Questions"
        help="One question per line. Clients answer each one; nested fields are not supported for this type."
        value={Array.isArray(s.questions) ? (s.questions as unknown[]).map(String) : []}
        readOnly={readOnly}
        onChange={(v) => set("questions", v)}
      />,
      text("add_label", "Add button label", "Lets clients add their own question.", "Add a question"),
    );
  }
  if (t === "scenario_set") {
    const source = str(s.source) || "reply";
    const count = meta.scenario_templates.filter((x) => x.kind === source).length;
    items.push(
      <Field key="source">
        <FieldLabel htmlFor={id("source")}>Scenario library</FieldLabel>
        <Select value={source} disabled={readOnly} onValueChange={(v) => set("source", v)}>
          <SelectTrigger id={id("source")} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="reply">Reply scenarios</SelectItem>
            <SelectItem value="meeting">Meeting scenarios</SelectItem>
          </SelectContent>
        </Select>
        <FieldDescription>
          {count} active {source} scenario template{count === 1 ? "" : "s"}; essential ones are shown first.
        </FieldDescription>
      </Field>,
      text("add_label", "Add button label", undefined, "Add a custom scenario"),
    );
  }
  if (t === "heading") {
    items.push(
      <Field key="level">
        <FieldLabel htmlFor={id("level")}>Heading size</FieldLabel>
        <Select value={String(s.level ?? 2)} disabled={readOnly} onValueChange={(v) => set("level", Number(v))}>
          <SelectTrigger id={id("level")} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="2">Large</SelectItem>
            <SelectItem value="3">Small</SelectItem>
          </SelectContent>
        </Select>
      </Field>,
    );
  }
  if (t === "info") {
    items.push(
      <Field key="content">
        <FieldLabel htmlFor={id("content")}>Content</FieldLabel>
        <Textarea id={id("content")} rows={5} maxLength={10000} value={str(s.content)} disabled={readOnly} onChange={(e) => set("content", e.target.value)} />
        <FieldDescription>Plain text. HTML and scripts are removed by the server.</FieldDescription>
      </Field>,
    );
  }
  if (t === "consent") {
    items.push(
      <Field key="consent_text">
        <FieldLabel htmlFor={id("consent_text")}>Consent text (optional)</FieldLabel>
        <Textarea id={id("consent_text")} rows={3} maxLength={10000} value={str(s.consent_text)} disabled={readOnly} onChange={(e) => set("consent_text", e.target.value)} />
        <FieldDescription>Longer terms shown above the checkbox. The label is the checkbox text.</FieldDescription>
      </Field>,
    );
  }
  if (t === "integration") {
    const providers = Array.isArray(s.providers) ? (s.providers as string[]) : [];
    items.push(
      <fieldset key="providers" className="space-y-2">
        <legend className="mb-1 text-sm font-medium">Providers offered</legend>
        {INTEGRATION_PROVIDERS.map((p) => (
          <div key={p} className="flex items-center gap-2">
            <Checkbox
              id={id(`prov-${p}`)}
              checked={providers.includes(p)}
              disabled={readOnly}
              onCheckedChange={(v) => set("providers", v ? [...providers, p] : providers.filter((x) => x !== p))}
            />
            <label htmlFor={id(`prov-${p}`)} className="text-sm capitalize">
              {p === "google" ? "Google Calendar" : p === "microsoft" ? "Microsoft Outlook" : p}
            </label>
          </div>
        ))}
      </fieldset>,
    );
  }
  if (t === "reference") {
    const group = groups.find((g) => g.key === str(s.source_group));
    const labelKey = str(s.source_label_key);
    items.push(
      groupSelect("source_group", "Source group", "Clients pick from the items they entered in this group."),
      <Field key="source_label_key">
        <FieldLabel htmlFor={id("source_label_key")}>Item label field</FieldLabel>
        <Select value={labelKey || NONE} disabled={readOnly || !group} onValueChange={(v) => set("source_label_key", v === NONE ? "" : v)}>
          <SelectTrigger id={id("source_label_key")} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>Choose a field</SelectItem>
            {labelKey && !group?.fields?.some((c) => c.key === labelKey) ? <SelectItem value={labelKey}>{labelKey}</SelectItem> : null}
            {(group?.fields ?? []).map((c) => (
              <SelectItem key={c.uid} value={c.key}>
                {c.label} ({c.key})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldDescription>Which field of each item is shown as its name.</FieldDescription>
      </Field>,
      toggle("multiple", "Allow several items"),
    );
  }
  if (t === "csv_upload") {
    const group = groups.find((g) => g.key === str(s.target_group));
    items.push(
      groupSelect("target_group", "Import into group", "Parsed rows are added as items of this repeatable group."),
      <ColumnMap
        key="column_map"
        id={id("column_map")}
        value={(s.column_map as Record<string, string>) ?? {}}
        targets={(group?.fields ?? []).map((c) => ({ key: c.key, label: c.label }))}
        readOnly={readOnly}
        onChange={(v) => set("column_map", v)}
      />,
    );
  }

  if (!items.length) return <p className="text-sm text-muted-foreground">This field type has no extra settings.</p>;
  return <FieldGroup className="gap-4">{items}</FieldGroup>;
}

function ListSetting({
  id,
  label,
  help,
  value,
  readOnly,
  onChange,
}: {
  id: string;
  label: string;
  help: string;
  value: string[];
  readOnly: boolean;
  onChange: (v: string[]) => void;
}) {
  // Keep the raw text locally so blank lines can be typed; the schema stores trimmed entries.
  const [raw, setRaw] = useState(value.join("\n"));
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        id={id}
        rows={5}
        value={raw}
        disabled={readOnly}
        onChange={(e) => {
          setRaw(e.target.value);
          onChange(
            e.target.value
              .split("\n")
              .map((x) => x.trim())
              .filter(Boolean),
          );
        }}
      />
      <FieldDescription>{help}</FieldDescription>
    </Field>
  );
}

function ColumnMap({
  id,
  value,
  targets,
  readOnly,
  onChange,
}: {
  id: string;
  value: Record<string, string>;
  targets: { key: string; label: string }[];
  readOnly: boolean;
  onChange: (v: Record<string, string>) => void;
}) {
  const entries = Object.entries(value);
  const setEntries = (list: [string, string][]) => onChange(Object.fromEntries(list));
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium">Column mapping</legend>
      <p className="text-xs text-muted-foreground">CSV column header → field in the group.</p>
      {entries.map(([column, target], i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_28px] items-center gap-2">
          <Input
            id={`${id}-col-${i}`}
            aria-label={`CSV column ${i + 1}`}
            className="h-8 font-mono text-xs"
            value={column}
            disabled={readOnly}
            onChange={(e) => setEntries(entries.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))}
          />
          <Select value={target || NONE} disabled={readOnly} onValueChange={(v) => setEntries(entries.map((x, j) => (j === i ? [x[0], v === NONE ? "" : v] : x)))}>
            <SelectTrigger size="sm" className="w-full" aria-label={`Target field for column ${column || i + 1}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Ignore</SelectItem>
              {target && !targets.some((x) => x.key === target) ? <SelectItem value={target}>{target}</SelectItem> : null}
              {targets.map((x) => (
                <SelectItem key={x.key} value={x.key}>
                  {x.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!readOnly ? (
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove column ${column || i + 1}`} onClick={() => setEntries(entries.filter((_, j) => j !== i))}>
              <Trash2 aria-hidden />
            </Button>
          ) : null}
        </div>
      ))}
      {!readOnly ? (
        <Button
          type="button"
          size="xs"
          variant="outline"
          onClick={() => {
            let n = entries.length + 1;
            while (`column_${n}` in value) n++;
            onChange({ ...value, [`column_${n}`]: "" });
          }}
        >
          <Plus aria-hidden />
          Add column
        </Button>
      ) : null}
    </fieldset>
  );
}
