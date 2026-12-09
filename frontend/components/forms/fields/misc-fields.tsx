"use client";

import { InfoIcon } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import type { FormField } from "@/lib/types";
import { str, strArray, type FieldProps } from "./types";

export function HeadingField({ field }: { field: FormField }) {
  return (
    <div className="border-b pt-2 pb-1">
      <h3 className="text-sm font-medium">{field.label}</h3>
      {field.description ? <p className="mt-0.5 text-sm whitespace-pre-line text-muted-foreground">{field.description}</p> : null}
    </div>
  );
}

/** Plain text only: content is rendered as text with line breaks, never as HTML. */
export function InfoField({ field }: { field: FormField }) {
  const content = (field.settings?.content as string | undefined) ?? field.description ?? "";
  return (
    <div className="flex gap-3 rounded-lg border bg-secondary/60 p-3 text-sm" role="note">
      <InfoIcon className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
      <div className="space-y-1">
        <p className="font-medium">{field.label}</p>
        {content ? <p className="whitespace-pre-line text-muted-foreground">{content}</p> : null}
      </div>
    </div>
  );
}

export function referenceOptions(field: FormField, context: Record<string, unknown>): { value: string; label: string }[] {
  const group = field.settings?.source_group as string | undefined;
  const labelKey = (field.settings?.source_label_key as string | undefined) ?? "name";
  const items = group && Array.isArray(context[group]) ? (context[group] as Record<string, unknown>[]) : [];
  return items
    .filter((i) => i && typeof i._id === "string")
    .map((item, index) => ({
      value: item._id as string,
      label: (typeof item[labelKey] === "string" && (item[labelKey] as string).trim()) || `Entry ${index + 1} (unnamed)`,
    }));
}

/**
 * Points at items of another repeatable group in the current answers (stores the item `_id`).
 * `settings.multiple` stores an array of ids.
 */
export function ReferenceField(p: FieldProps) {
  const multiple = !!p.field.settings?.multiple;
  const opts = referenceOptions(p.field, p.context);

  if (opts.length === 0) {
    return (
      <p id={p.id} tabIndex={-1} className="text-sm text-muted-foreground">
        Nothing to choose from yet. Add entries in the related section first and they will appear here.
      </p>
    );
  }

  if (multiple) {
    const value = strArray(p.value);
    return (
      <div className="grid gap-2" aria-describedby={p.describedBy}>
        {opts.map((o, i) => {
          const id = i === 0 ? p.id : `${p.id}-${i}`;
          return (
            <div key={o.value} className="flex items-center gap-2.5">
              <Checkbox
                id={id}
                checked={value.includes(o.value)}
                disabled={p.disabled}
                onCheckedChange={(c) => {
                  const next = c === true ? [...value, o.value] : value.filter((x) => x !== o.value);
                  p.onChange(next.length ? next : null);
                }}
              />
              <Label htmlFor={id} className="font-normal">
                {o.label}
              </Label>
            </div>
          );
        })}
      </div>
    );
  }

  const value = str(p.value);
  const known = opts.some((o) => o.value === value);
  return (
    <div className="flex max-w-md items-center gap-2">
      <Select value={known ? value : ""} disabled={p.disabled} onValueChange={(v) => p.onChange(v)}>
        <SelectTrigger id={p.id} className="w-full" aria-invalid={p.invalid || undefined} aria-describedby={p.describedBy}>
          <SelectValue placeholder="Select…" />
        </SelectTrigger>
        <SelectContent>
          {opts.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {value && !p.disabled ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => p.onChange(null)}>
          Clear
        </Button>
      ) : null}
    </div>
  );
}
