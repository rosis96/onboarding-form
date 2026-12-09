"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { str, toNumberOrNull, type FieldProps } from "./types";

function common(p: FieldProps) {
  return {
    id: p.id,
    disabled: p.disabled,
    "aria-invalid": p.invalid || undefined,
    "aria-describedby": p.describedBy,
    "aria-required": p.field.required || undefined,
    placeholder: p.field.placeholder ?? undefined,
  };
}

function TextInput({ type, autoComplete, inputMode, ...p }: FieldProps & { type: string; autoComplete?: string; inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"] }) {
  const max = p.field.validation?.max_length ?? undefined;
  return (
    <Input
      {...common(p)}
      type={type}
      inputMode={inputMode}
      autoComplete={autoComplete ?? "off"}
      maxLength={max ?? undefined}
      value={str(p.value)}
      onChange={(e) => p.onChange(e.target.value === "" ? null : e.target.value)}
    />
  );
}

export function ShortTextField(p: FieldProps) {
  return <TextInput {...p} type="text" />;
}

export function EmailField(p: FieldProps) {
  return <TextInput {...p} type="email" autoComplete="email" inputMode="email" />;
}

export function PhoneField(p: FieldProps) {
  return <TextInput {...p} type="tel" autoComplete="tel" inputMode="tel" />;
}

export function UrlField(p: FieldProps) {
  return <TextInput {...p} type="url" inputMode="url" />;
}

function Area({ mono, rows = 4, ...p }: FieldProps & { mono?: boolean; rows?: number }) {
  const max = p.field.validation?.max_length ?? undefined;
  const value = str(p.value);
  return (
    <div className="space-y-1">
      <Textarea
        {...common(p)}
        rows={rows}
        maxLength={max ?? undefined}
        className={cn("min-h-24", mono && "font-mono text-xs")}
        value={value}
        onChange={(e) => p.onChange(e.target.value === "" ? null : e.target.value)}
      />
      {max ? (
        <p className="text-right text-xs text-muted-foreground" aria-live="off">
          {value.length.toLocaleString()} / {max.toLocaleString()}
        </p>
      ) : null}
    </div>
  );
}

export function LongTextField(p: FieldProps) {
  return <Area {...p} />;
}

/** Rich text is stored as plain text with line breaks (no HTML is rendered anywhere). */
export function RichTextField(p: FieldProps) {
  return <Area {...p} rows={6} />;
}

export function PasteField(p: FieldProps) {
  return <Area {...p} rows={8} mono />;
}

export function NumberField(p: FieldProps) {
  const [draft, setDraft] = useState(() => (typeof p.value === "number" || typeof p.value === "string" ? String(p.value) : ""));
  const v = p.field.validation ?? {};
  return (
    <Input
      {...common(p)}
      type="number"
      inputMode="decimal"
      min={v.min ?? undefined}
      max={v.max ?? undefined}
      className="max-w-xs"
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        p.onChange(toNumberOrNull(e.target.value));
      }}
    />
  );
}
