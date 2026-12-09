"use client";

import { LockIcon } from "lucide-react";
import { fieldDomId } from "@/lib/forms/schema-utils";
import type { Answers, FieldType, FormField } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useFormRuntime } from "./runtime";
import { BlocklistField } from "./fields/blocklist-field";
import { CheckboxesField, ConsentField, MultiSelectField, RadioField, SelectField, TagsField, ToggleField, YesNoField } from "./fields/choice-fields";
import { CountryField, TimezoneField } from "./fields/combobox-fields";
import { CsvUploadField } from "./fields/csv-upload-field";
import { FileField } from "./fields/file-fields";
import { IntegrationField } from "./fields/integration-field";
import { CurrencyField, DateField, NumericRangeField, TimeField } from "./fields/measure-fields";
import { HeadingField, InfoField, ReferenceField } from "./fields/misc-fields";
import { QaGroupField } from "./fields/qa-group-field";
import { RepeatableGroupField } from "./fields/repeatable-group-field";
import { ScenarioSetField } from "./fields/scenario-set-field";
import { EmailField, LongTextField, NumberField, PasteField, PhoneField, RichTextField, ShortTextField, UrlField } from "./fields/text-fields";
import type { FieldProps } from "./fields/types";

type Layout = "label" | "fieldset" | "self";

const REGISTRY: Record<Exclude<FieldType, "heading" | "info">, { component: React.ComponentType<FieldProps>; layout: Layout; liveOnly?: boolean }> = {
  short_text: { component: ShortTextField, layout: "label" },
  long_text: { component: LongTextField, layout: "label" },
  rich_text: { component: RichTextField, layout: "label" },
  email: { component: EmailField, layout: "label" },
  phone: { component: PhoneField, layout: "label" },
  url: { component: UrlField, layout: "label" },
  number: { component: NumberField, layout: "label" },
  currency: { component: CurrencyField, layout: "label" },
  numeric_range: { component: NumericRangeField, layout: "fieldset" },
  date: { component: DateField, layout: "label" },
  time: { component: TimeField, layout: "label" },
  country: { component: CountryField, layout: "label" },
  timezone: { component: TimezoneField, layout: "label" },
  select: { component: SelectField, layout: "label" },
  multi_select: { component: MultiSelectField, layout: "fieldset" },
  radio: { component: RadioField, layout: "fieldset" },
  checkboxes: { component: CheckboxesField, layout: "fieldset" },
  yes_no: { component: YesNoField, layout: "fieldset" },
  toggle: { component: ToggleField, layout: "label" },
  tags: { component: TagsField, layout: "label" },
  file: { component: FileField, layout: "label", liveOnly: true },
  files: { component: FileField, layout: "label", liveOnly: true },
  image: { component: FileField, layout: "label", liveOnly: true },
  csv_upload: { component: CsvUploadField, layout: "label", liveOnly: true },
  paste: { component: PasteField, layout: "label" },
  repeatable_group: { component: RepeatableGroupField, layout: "fieldset" },
  qa_group: { component: QaGroupField, layout: "fieldset" },
  scenario_set: { component: ScenarioSetField, layout: "fieldset" },
  consent: { component: ConsentField, layout: "self" },
  integration: { component: IntegrationField, layout: "fieldset", liveOnly: true },
  blocklist: { component: BlocklistField, layout: "fieldset", liveOnly: true },
  reference: { component: ReferenceField, layout: "label" },
};

export function RequiredMark({ required }: { required?: boolean }) {
  return required ? (
    <>
      <span aria-hidden className="text-destructive">
        *
      </span>
      <span className="sr-only">(required)</span>
    </>
  ) : (
    <span className="text-xs font-normal text-muted-foreground">(optional)</span>
  );
}

export type FieldRendererProps = {
  field: FormField;
  value: unknown;
  onChange: (value: unknown) => void;
  path: string;
  fileKey: string;
  context: Answers;
  disabled: boolean;
};

export function FieldRenderer({ field, value, onChange, path, fileKey, context, disabled }: FieldRendererProps) {
  const { errors, adapter } = useFormRuntime();
  if (field.type === "heading") return <HeadingField field={field} />;
  if (field.type === "info") return <InfoField field={field} />;

  const entry = REGISTRY[field.type];
  if (!entry) {
    return <p className="text-sm text-muted-foreground">This question type is not supported.</p>;
  }

  const id = fieldDomId(path);
  const fieldErrors = errors[path] ?? [];
  const invalid = fieldErrors.length > 0;
  const descId = field.description || field.example ? `${id}-desc` : undefined;
  const errId = invalid ? `${id}-error` : undefined;
  const describedBy = [descId, errId].filter(Boolean).join(" ") || undefined;
  const preview = entry.liveOnly && adapter.mode === "preview";
  const Component = entry.component;
  const sensitive = field.sensitivity === "confidential" || field.sensitivity === "restricted";

  const control = preview ? (
    <div
      id={id}
      aria-disabled
      className="rounded-lg border border-dashed bg-secondary/50 p-4 text-sm text-muted-foreground"
    >
      Available in the live form
    </div>
  ) : (
    <Component
      field={field}
      value={value}
      onChange={onChange}
      path={path}
      fileKey={fileKey}
      id={id}
      disabled={disabled}
      invalid={invalid}
      describedBy={describedBy}
      context={context}
    />
  );

  const help = (
    <>
      {field.description && entry.layout !== "self" ? (
        <p id={descId} className="text-sm whitespace-pre-line text-muted-foreground">
          {field.description}
          {field.example ? <span className="block">e.g. {field.example}</span> : null}
        </p>
      ) : field.example ? (
        <p id={descId} className="text-sm text-muted-foreground">
          e.g. {field.example}
        </p>
      ) : null}
    </>
  );

  const errorBlock = invalid ? (
    <div id={errId} className="text-sm text-destructive" role="alert">
      {fieldErrors.map((m, i) => (
        <p key={i}>{m}</p>
      ))}
    </div>
  ) : null;

  const labelRow = (
    <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm leading-snug font-medium">
      <span>{field.label}</span>
      {field.type === "integration" || field.type === "blocklist" ? null : <RequiredMark required={field.required} />}
      {sensitive ? (
        <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
          <LockIcon className="size-3" aria-hidden />
          Confidential
        </span>
      ) : null}
    </span>
  );

  if (entry.layout === "self") {
    return (
      <div data-field-path={path} className="scroll-mt-24 space-y-2">
        {control}
        {field.description ? (
          <p id={descId} className="text-sm text-muted-foreground">
            {field.description}
          </p>
        ) : null}
        {errorBlock}
      </div>
    );
  }

  if (entry.layout === "fieldset") {
    return (
      <fieldset data-field-path={path} className="min-w-0 scroll-mt-24 space-y-2" aria-describedby={describedBy}>
        <legend className="mb-2">{labelRow}</legend>
        <div className={cn("space-y-2", field.description || field.example ? "-mt-1" : null)}>
          {help}
          {control}
          {errorBlock}
        </div>
      </fieldset>
    );
  }

  return (
    <div data-field-path={path} className="min-w-0 scroll-mt-24 space-y-2">
      <label htmlFor={id} className="block">
        {labelRow}
      </label>
      {help}
      {control}
      {errorBlock}
    </div>
  );
}
