"use client";

import { PencilIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isEmptyValue } from "@/lib/forms/conditions";
import { countryName, HANDLING_METHODS } from "@/lib/forms/locale-data";
import { activeFields, holdsValue, isFieldVisible, itemContext, itemTitle } from "@/lib/forms/schema-utils";
import type { Answers, FormField, FormSection } from "@/lib/types";
import { useFormRuntime } from "./runtime";
import { referenceOptions } from "./fields/misc-fields";
import type { Scenario } from "./fields/scenario-set-field";

const Empty = () => <span className="text-muted-foreground">Not answered</span>;

function formatMoney(amount: number, currency: string | undefined): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "USD", maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${currency ?? ""} ${amount}`.trim();
  }
}

function optionLabel(field: FormField, v: string): string {
  return field.options?.find((o) => o.value === v)?.label ?? v;
}

export function SummaryValue({ field, value, context }: { field: FormField; value: unknown; context: Answers }) {
  const { files } = useFormRuntime();
  if (field.type === "integration") return <span className="text-muted-foreground">Managed in the calendar section</span>;
  if (field.type === "blocklist") return <span className="text-muted-foreground">Managed in the blocklist section</span>;
  if (isEmptyValue(value)) return <Empty />;

  switch (field.type) {
    case "currency": {
      const v = value as { amount?: number; currency?: string };
      if (typeof v.amount !== "number") return <Empty />;
      return <>{formatMoney(v.amount, v.currency)}</>;
    }
    case "numeric_range": {
      const v = value as { min?: number | null; max?: number | null };
      return <>{`${v.min ?? "…"} – ${v.max ?? "…"}`}</>;
    }
    case "country":
      return <>{(Array.isArray(value) ? value : [value]).map((c) => countryName(String(c))).join(", ")}</>;
    case "select":
    case "radio":
      return <>{optionLabel(field, String(value))}</>;
    case "multi_select":
    case "checkboxes":
      return <>{(value as unknown[]).map((v) => optionLabel(field, String(v))).join(", ")}</>;
    case "yes_no":
      return <>{value === "yes" ? "Yes" : value === "no" ? "No" : "Not sure"}</>;
    case "toggle":
    case "consent":
      return <>{value === true ? "Yes" : "No"}</>;
    case "tags":
      return <>{(value as unknown[]).map(String).join(", ")}</>;
    case "file":
    case "image":
    case "csv_upload":
    case "files": {
      const ids = Array.isArray(value) ? (value as string[]) : [String(value)];
      return (
        <ul>
          {ids.map((id) => (
            <li key={id} className="truncate">
              {files[id]?.original_name ?? files[id]?.name ?? "Uploaded file"}
            </li>
          ))}
        </ul>
      );
    }
    case "reference": {
      const opts = referenceOptions(field, context);
      const ids = Array.isArray(value) ? (value as string[]) : [String(value)];
      return <>{ids.map((id) => opts.find((o) => o.value === id)?.label ?? "Removed entry").join(", ")}</>;
    }
    case "repeatable_group": {
      const items = (Array.isArray(value) ? value : []) as Answers[];
      return (
        <ol className="space-y-2">
          {items.map((item, i) => {
            const ctx = itemContext(context, item);
            const children = activeFields(field.fields).filter((c) => holdsValue(c.type) && isFieldVisible(c, ctx) && !isEmptyValue(item[c.key]));
            return (
              <li key={(item._id as string) ?? i} className="rounded-md border p-2.5">
                <p className="mb-1 text-sm font-medium">{itemTitle(field, item, i)}</p>
                <dl className="grid gap-1 text-sm">
                  {children.map((c) => (
                    <div key={c.key} className="grid gap-x-3 sm:grid-cols-[minmax(0,12rem)_1fr]">
                      <dt className="text-muted-foreground">{c.label}</dt>
                      <dd className="min-w-0 break-words whitespace-pre-line">
                        <SummaryValue field={c} value={item[c.key]} context={ctx} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            );
          })}
        </ol>
      );
    }
    case "qa_group": {
      const items = (Array.isArray(value) ? value : []) as { _id: string; question?: string; answer?: string }[];
      return (
        <dl className="space-y-1.5">
          {items.map((q) => (
            <div key={q._id}>
              <dt className="font-medium">{q.question || "Untitled question"}</dt>
              <dd className="whitespace-pre-line">{q.answer || <Empty />}</dd>
            </div>
          ))}
        </dl>
      );
    }
    case "scenario_set": {
      const items = ((Array.isArray(value) ? value : []) as Scenario[]).filter((s) => s.enabled);
      if (!items.length) return <span className="text-muted-foreground">No scenarios selected</span>;
      return (
        <ul className="space-y-1">
          {items.map((s) => (
            <li key={s._id}>
              <span className="font-medium">{s.title || "Custom scenario"}</span>
              {s.handling_method ? (
                <span className="text-muted-foreground"> · {HANDLING_METHODS.find((m) => m.value === s.handling_method)?.label ?? s.handling_method}</span>
              ) : null}
            </li>
          ))}
        </ul>
      );
    }
    default:
      return <>{typeof value === "object" ? JSON.stringify(value) : String(value)}</>;
  }
}

/** Read-only summary of a section's visible answers. */
export function SectionSummary({
  section,
  answers,
  onEdit,
  editLabel = "Edit",
  missing,
}: {
  section: FormSection;
  answers: Answers;
  onEdit?: () => void;
  editLabel?: string;
  missing?: Set<string>;
}) {
  const fields = activeFields(section.fields).filter((f) => f.type !== "heading" && f.type !== "info" && isFieldVisible(f, answers));
  return (
    <section className="rounded-lg border" aria-labelledby={`summary-${section.key}`}>
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
        <h3 id={`summary-${section.key}`} className="text-sm font-medium">
          {section.title}
        </h3>
        {onEdit ? (
          <Button type="button" variant="ghost" size="sm" onClick={onEdit} aria-label={`${editLabel} ${section.title}`}>
            <PencilIcon aria-hidden />
            {editLabel}
          </Button>
        ) : null}
      </div>
      {fields.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">No questions in this section.</p>
      ) : (
        <dl className="divide-y">
          {fields.map((f) => (
            <div key={f.key} className="grid gap-1 px-4 py-2.5 text-sm sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-4">
              <dt className="text-muted-foreground">
                {f.type === "consent" ? "Confirmation" : f.label}
                {missing?.has(f.key) ? <span className="ml-1.5 text-xs text-destructive">Required</span> : null}
              </dt>
              <dd className="min-w-0 break-words whitespace-pre-line">
                {f.type === "consent" ? (
                  <>
                    <span className="block text-muted-foreground">{f.label}</span>
                    <SummaryValue field={f} value={answers[f.key]} context={answers} />
                  </>
                ) : (
                  <SummaryValue field={f} value={answers[f.key]} context={answers} />
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
