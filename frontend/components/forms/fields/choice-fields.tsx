"use client";

import { useState } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { str, strArray, type FieldProps } from "./types";

const OTHER = "__other__";

function options(p: FieldProps) {
  return p.field.options ?? [];
}

function OtherInput({ p, value }: { p: FieldProps; value: string }) {
  return (
    <Input
      id={`${p.id}-other`}
      aria-label={`${p.field.label}: other (please specify)`}
      placeholder="Please specify"
      className="mt-2 max-w-md"
      disabled={p.disabled}
      value={value}
      onChange={(e) => p.onChange(e.target.value === "" ? null : e.target.value)}
    />
  );
}

export function SelectField(p: FieldProps) {
  const opts = options(p);
  const allowOther = !!p.field.settings?.allow_other;
  const value = str(p.value);
  const isKnown = opts.some((o) => o.value === value);
  const [otherChosen, setOtherChosen] = useState(() => allowOther && value !== "" && !isKnown);
  const showOther = allowOther && (otherChosen || (value !== "" && !isKnown));
  const selectValue = showOther ? OTHER : isKnown ? value : "";

  return (
    <div>
      <div className="flex max-w-md items-center gap-2">
        <Select
          value={selectValue}
          disabled={p.disabled}
          onValueChange={(v) => {
            if (v === OTHER) {
              setOtherChosen(true);
              p.onChange(null);
            } else {
              setOtherChosen(false);
              p.onChange(v);
            }
          }}
        >
          <SelectTrigger
            id={p.id}
            className="w-full"
            aria-invalid={p.invalid || undefined}
            aria-describedby={p.describedBy}
          >
            <SelectValue placeholder={p.field.placeholder ?? "Select an option"} />
          </SelectTrigger>
          <SelectContent>
            {opts.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
            {allowOther ? <SelectItem value={OTHER}>Other…</SelectItem> : null}
          </SelectContent>
        </Select>
        {selectValue && !p.disabled && !p.field.required ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setOtherChosen(false);
              p.onChange(null);
            }}
          >
            Clear
          </Button>
        ) : null}
      </div>
      {showOther ? <OtherInput p={p} value={isKnown ? "" : value} /> : null}
    </div>
  );
}

export function RadioField(p: FieldProps) {
  const opts = options(p);
  const allowOther = !!p.field.settings?.allow_other;
  const value = str(p.value);
  const isKnown = opts.some((o) => o.value === value);
  const [otherChosen, setOtherChosen] = useState(() => allowOther && value !== "" && !isKnown);
  const showOther = allowOther && (otherChosen || (value !== "" && !isKnown));

  return (
    <div>
      <RadioGroup
        value={showOther ? OTHER : value}
        onValueChange={(v) => {
          if (v === OTHER) {
            setOtherChosen(true);
            p.onChange(null);
          } else {
            setOtherChosen(false);
            p.onChange(v);
          }
        }}
        disabled={p.disabled}
        aria-invalid={p.invalid || undefined}
        aria-describedby={p.describedBy}
        className="gap-2"
      >
        {opts.map((o, i) => (
          <div key={o.value} className="flex items-center gap-2.5">
            <RadioGroupItem id={i === 0 ? p.id : `${p.id}-${i}`} value={o.value} />
            <Label htmlFor={i === 0 ? p.id : `${p.id}-${i}`} className="font-normal">
              {o.label}
            </Label>
          </div>
        ))}
        {allowOther ? (
          <div className="flex items-center gap-2.5">
            <RadioGroupItem id={`${p.id}-other-opt`} value={OTHER} />
            <Label htmlFor={`${p.id}-other-opt`} className="font-normal">
              Other
            </Label>
          </div>
        ) : null}
      </RadioGroup>
      {showOther ? <OtherInput p={p} value={isKnown ? "" : value} /> : null}
    </div>
  );
}

export function CheckboxesField(p: FieldProps) {
  const opts = options(p);
  const value = strArray(p.value);
  const max = p.field.validation?.max_items ?? undefined;
  const toggle = (v: string, checked: boolean) => {
    const next = checked ? [...value, v] : value.filter((x) => x !== v);
    p.onChange(next.length ? next : null);
  };
  return (
    <div
      className={cn("grid gap-2", opts.length > 6 && "sm:grid-cols-2")}
      aria-describedby={p.describedBy}
      aria-invalid={p.invalid || undefined}
    >
      {opts.map((o, i) => {
        const id = i === 0 ? p.id : `${p.id}-${i}`;
        const checked = value.includes(o.value);
        return (
          <div key={o.value} className="flex items-start gap-2.5">
            <Checkbox
              id={id}
              checked={checked}
              disabled={p.disabled || (!checked && max !== undefined && value.length >= max)}
              onCheckedChange={(c) => toggle(o.value, c === true)}
              className="mt-0.5"
            />
            <Label htmlFor={id} className="font-normal leading-snug">
              {o.label}
            </Label>
          </div>
        );
      })}
      {max ? <p className="text-xs text-muted-foreground">Choose up to {max}.</p> : null}
    </div>
  );
}

/** multi_select shares the checkbox list UI; values are arrays of option values. */
export const MultiSelectField = CheckboxesField;

const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "unsure", label: "Not sure" },
];

export function YesNoField(p: FieldProps) {
  const value = str(p.value);
  return (
    <RadioGroup
      value={value}
      onValueChange={(v) => p.onChange(v)}
      disabled={p.disabled}
      aria-invalid={p.invalid || undefined}
      aria-describedby={p.describedBy}
      className="flex flex-wrap gap-2"
    >
      {YES_NO.map((o, i) => {
        const id = i === 0 ? p.id : `${p.id}-${o.value}`;
        return (
          <Label
            key={o.value}
            htmlFor={id}
            className={cn(
              "flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 font-normal has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50",
              value === o.value && "border-foreground/40 bg-secondary",
              p.disabled && "cursor-not-allowed opacity-60",
            )}
          >
            <RadioGroupItem id={id} value={o.value} />
            {o.label}
          </Label>
        );
      })}
    </RadioGroup>
  );
}

export function ToggleField(p: FieldProps) {
  const checked = p.value === true;
  return (
    <div className="flex items-center gap-2.5">
      <Switch
        id={p.id}
        checked={checked}
        disabled={p.disabled}
        aria-describedby={p.describedBy}
        onCheckedChange={(c) => p.onChange(c)}
      />
      <span className="text-sm text-muted-foreground" aria-hidden>
        {checked ? "Yes" : "No"}
      </span>
    </div>
  );
}

/** Consent renders its own label (the field label is the statement being agreed to). */
export function ConsentField(p: FieldProps) {
  const text = p.field.settings?.consent_text as string | undefined;
  return (
    <div className="flex items-start gap-3 rounded-lg border p-3">
      <Checkbox
        id={p.id}
        checked={p.value === true}
        disabled={p.disabled}
        aria-invalid={p.invalid || undefined}
        aria-describedby={p.describedBy}
        aria-required={p.field.required || undefined}
        onCheckedChange={(c) => p.onChange(c === true ? true : null)}
        className="mt-0.5"
      />
      <div className="space-y-1">
        <Label htmlFor={p.id} className="leading-snug font-normal">
          {p.field.label}
          {p.field.required ? (
            <>
              <span aria-hidden className="ml-1 text-destructive">
                *
              </span>
              <span className="sr-only">(required)</span>
            </>
          ) : null}
        </Label>
        {text ? <p className="text-sm whitespace-pre-line text-muted-foreground">{text}</p> : null}
      </div>
    </div>
  );
}

export function TagsField(p: FieldProps) {
  const tags = strArray(p.value);
  const [draft, setDraft] = useState("");
  const max = p.field.validation?.max_items ?? 200;
  const suggestions = ((p.field.settings?.suggestions as string[] | undefined) ?? []).filter((s) => !tags.includes(s));

  const add = (raw: string) => {
    const parts = raw
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .filter((s) => !tags.includes(s));
    if (!parts.length) return;
    p.onChange([...tags, ...parts].slice(0, max));
    setDraft("");
  };
  const remove = (t: string) => {
    const next = tags.filter((x) => x !== t);
    p.onChange(next.length ? next : null);
  };

  return (
    <div className="space-y-2">
      {tags.length ? (
        <ul className="flex flex-wrap gap-1.5" aria-label={`${p.field.label}: added items`}>
          {tags.map((t) => (
            <li key={t} className="inline-flex max-w-full items-center gap-1 rounded-md border bg-secondary py-0.5 pr-0.5 pl-2 text-sm">
              <span className="truncate">{t}</span>
              {!p.disabled ? (
                <button
                  type="button"
                  className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  aria-label={`Remove ${t}`}
                  onClick={() => remove(t)}
                >
                  <XIcon className="size-3.5" aria-hidden />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {!p.disabled ? (
        <div className="flex max-w-md gap-2">
          <Input
            id={p.id}
            value={draft}
            aria-invalid={p.invalid || undefined}
            aria-describedby={p.describedBy}
            placeholder={p.field.placeholder ?? "Type and press Enter"}
            disabled={tags.length >= max}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                add(draft);
              } else if (e.key === "Backspace" && draft === "" && tags.length) {
                remove(tags[tags.length - 1]!);
              }
            }}
            onBlur={() => draft.trim() && add(draft)}
          />
          <Button type="button" variant="outline" onClick={() => add(draft)} disabled={!draft.trim()}>
            <PlusIcon aria-hidden />
            Add
          </Button>
        </div>
      ) : tags.length === 0 ? (
        <p className="text-sm text-muted-foreground">No entries.</p>
      ) : null}
      {!p.disabled && suggestions.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Suggestions:</span>
          {suggestions.map((s) => (
            <Button key={s} type="button" variant="outline" size="xs" onClick={() => add(s)}>
              <PlusIcon aria-hidden />
              {s}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
