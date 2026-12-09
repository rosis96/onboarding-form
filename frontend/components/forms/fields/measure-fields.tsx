"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CURRENCIES } from "@/lib/forms/locale-data";
import { str, toNumberOrNull, type FieldProps } from "./types";

type Currency = { amount?: number | null; currency?: string | null };
type Range = { min?: number | null; max?: number | null };

function asObject<T>(v: unknown): T {
  return (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as T;
}

/** Value shape: `{amount: number, currency: "USD"}` (validator: array:amount,currency + required amount). */
export function CurrencyField(p: FieldProps) {
  const value = asObject<Currency>(p.value);
  const fallbackCurrency = (p.field.settings?.currency as string | undefined) ?? "USD";
  const currency = value.currency || fallbackCurrency;
  const [draft, setDraft] = useState(() => (value.amount === null || value.amount === undefined ? "" : String(value.amount)));
  const options = CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES];

  const emit = (amountRaw: string, cur: string) => {
    const amount = toNumberOrNull(amountRaw);
    p.onChange(amount === null ? null : { amount, currency: cur });
  };

  return (
    <div className="flex max-w-sm gap-2">
      <Select
        value={currency}
        disabled={p.disabled}
        onValueChange={(cur) => emit(draft, cur)}
      >
        <SelectTrigger className="w-24 shrink-0" aria-label={`${p.field.label}: currency`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((c) => (
            <SelectItem key={c} value={c}>
              {c}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        id={p.id}
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        disabled={p.disabled}
        aria-invalid={p.invalid || undefined}
        aria-describedby={p.describedBy}
        placeholder={p.field.placeholder ?? "Amount"}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          emit(e.target.value, currency);
        }}
      />
    </div>
  );
}

/** Value shape: `{min: number|null, max: number|null}`. */
export function NumericRangeField(p: FieldProps) {
  const value = asObject<Range>(p.value);
  const [min, setMin] = useState(() => (value.min === null || value.min === undefined ? "" : String(value.min)));
  const [max, setMax] = useState(() => (value.max === null || value.max === undefined ? "" : String(value.max)));

  const emit = (a: string, b: string) => {
    const nMin = toNumberOrNull(a);
    const nMax = toNumberOrNull(b);
    p.onChange(nMin === null && nMax === null ? null : { min: nMin, max: nMax });
  };

  return (
    <div className="grid max-w-sm grid-cols-2 gap-3">
      <div className="space-y-1">
        <Label htmlFor={p.id} className="text-xs font-normal text-muted-foreground">
          Minimum
        </Label>
        <Input
          id={p.id}
          type="number"
          inputMode="decimal"
          disabled={p.disabled}
          aria-invalid={p.invalid || undefined}
          aria-describedby={p.describedBy}
          value={min}
          onChange={(e) => {
            setMin(e.target.value);
            emit(e.target.value, max);
          }}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${p.id}-max`} className="text-xs font-normal text-muted-foreground">
          Maximum
        </Label>
        <Input
          id={`${p.id}-max`}
          type="number"
          inputMode="decimal"
          disabled={p.disabled}
          aria-invalid={p.invalid || undefined}
          aria-describedby={p.describedBy}
          value={max}
          onChange={(e) => {
            setMax(e.target.value);
            emit(min, e.target.value);
          }}
        />
      </div>
    </div>
  );
}

/** Value: `YYYY-MM-DD` (validator date_format:Y-m-d). */
export function DateField(p: FieldProps) {
  return (
    <Input
      id={p.id}
      type="date"
      className="max-w-xs"
      disabled={p.disabled}
      aria-invalid={p.invalid || undefined}
      aria-describedby={p.describedBy}
      value={str(p.value)}
      onChange={(e) => p.onChange(e.target.value || null)}
    />
  );
}

/** Value: `HH:mm` (validator date_format:H:i). */
export function TimeField(p: FieldProps) {
  return (
    <Input
      id={p.id}
      type="time"
      step={60}
      className="max-w-[10rem]"
      disabled={p.disabled}
      aria-invalid={p.invalid || undefined}
      aria-describedby={p.describedBy}
      value={str(p.value).slice(0, 5)}
      onChange={(e) => p.onChange(e.target.value ? e.target.value.slice(0, 5) : null)}
    />
  );
}
