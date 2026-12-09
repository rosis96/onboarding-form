"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ulid } from "@/lib/forms/schema-utils";
import { useFormRuntime } from "../runtime";
import { str, type FieldProps } from "./types";

type QaItem = { _id: string; question?: string; answer?: string; [k: string]: unknown };

/**
 * Question and answer pairs: a list of `{_id, question, answer}` objects (validated as a list with ids).
 * `settings.questions` (string[]) may pre-define questions the client only answers.
 */
export function QaGroupField(p: FieldProps) {
  const { errors } = useFormRuntime();
  const items: QaItem[] = Array.isArray(p.value) ? (p.value as QaItem[]).filter((i) => i && typeof i === "object") : [];
  const preset = Array.isArray(p.field.settings?.questions) ? (p.field.settings?.questions as unknown[]).filter((q): q is string => typeof q === "string") : [];
  const addLabel = (p.field.settings?.add_label as string | undefined) ?? "Add a question";

  // Preset questions appear even before they are answered.
  const rows: QaItem[] = [
    ...preset.map((q) => items.find((i) => i.question === q) ?? { _id: "", question: q }),
    ...items.filter((i) => !preset.includes(str(i.question))),
  ];

  const emit = (next: QaItem[]) => p.onChange(next.length ? next : null);

  const update = (row: QaItem, patch: Partial<QaItem>) => {
    const id = row._id || ulid();
    const updated = { ...row, ...patch, _id: id };
    const exists = items.some((i) => i._id === row._id && row._id);
    emit(exists ? items.map((i) => (i._id === row._id ? updated : i)) : [...items, updated]);
  };

  const remove = (row: QaItem) => emit(items.filter((i) => i._id !== row._id));

  return (
    <div className="space-y-3">
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">No questions added yet.</p> : null}
      <ol className="space-y-3">
        {rows.map((row, index) => {
          const isPreset = preset.includes(str(row.question)) && index < preset.length;
          const itemIndex = items.findIndex((i) => i._id === row._id && row._id);
          const errorKey = itemIndex >= 0 ? Object.keys(errors).find((k) => k.startsWith(`${p.path}.${itemIndex}`)) : undefined;
          const qId = index === 0 ? p.id : `${p.id}-${index}-q`;
          const aId = `${p.id}-${index}-a`;
          return (
            <li key={row._id || `preset-${index}`} className="space-y-3 rounded-lg border p-3">
              {isPreset ? (
                <p className="text-sm font-medium">{row.question}</p>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor={qId}>Question</Label>
                  <Input id={qId} value={str(row.question)} disabled={p.disabled} onChange={(e) => update(row, { question: e.target.value })} />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor={isPreset && index === 0 ? p.id : aId} className={isPreset ? "sr-only" : undefined}>
                  Answer{isPreset ? ` to: ${row.question}` : ""}
                </Label>
                <Textarea
                  id={isPreset && index === 0 ? p.id : aId}
                  rows={3}
                  value={str(row.answer)}
                  disabled={p.disabled}
                  onChange={(e) => update(row, { answer: e.target.value })}
                />
              </div>
              {errorKey ? (
                <p className="text-sm text-destructive" role="alert">
                  {errors[errorKey]?.[0]}
                </p>
              ) : null}
              {!p.disabled && !isPreset && row._id ? (
                <ConfirmDialog
                  title="Remove this question?"
                  destructive
                  confirmLabel="Remove"
                  onConfirm={() => remove(row)}
                  trigger={
                    <Button type="button" variant="ghost" size="sm">
                      <Trash2Icon aria-hidden />
                      Remove
                    </Button>
                  }
                />
              ) : null}
            </li>
          );
        })}
      </ol>
      {!p.disabled ? (
        <Button type="button" variant="outline" onClick={() => emit([...items, { _id: ulid(), question: "", answer: "" }])}>
          <PlusIcon aria-hidden />
          {addLabel}
        </Button>
      ) : null}
    </div>
  );
}
