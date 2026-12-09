"use client";

import { useMemo, useState } from "react";
import { CheckIcon, ChevronsUpDownIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { countryOptions, timezoneOptions } from "@/lib/forms/locale-data";
import { cn } from "@/lib/utils";
import { str, strArray, type FieldProps } from "./types";

type Option = { value: string; label: string };

export function SearchableSelect({
  id,
  options,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
  placeholder,
  searchPlaceholder,
  multiple,
  label,
}: {
  id: string;
  options: Option[];
  value: string | string[] | null;
  onChange: (v: string | string[] | null) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  placeholder: string;
  searchPlaceholder: string;
  multiple?: boolean;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = useMemo(() => (Array.isArray(value) ? value : value ? [value] : []), [value]);
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v;

  const toggle = (v: string) => {
    if (multiple) {
      const next = selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v];
      onChange(next.length ? next : null);
    } else {
      onChange(v === selected[0] ? null : v);
      setOpen(false);
    }
  };

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            disabled={disabled}
            className="h-9 w-full max-w-md justify-between font-normal"
          >
            <span className={cn("truncate", selected.length === 0 && "text-muted-foreground")}>
              {multiple
                ? selected.length
                  ? `${selected.length} selected`
                  : placeholder
                : selected[0]
                  ? labelOf(selected[0])
                  : placeholder}
            </span>
            <ChevronsUpDownIcon className="opacity-50" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
          <Command
            filter={(itemValue, search) => (itemValue.toLowerCase().includes(search.toLowerCase()) ? 1 : 0)}
          >
            <CommandInput placeholder={searchPlaceholder} aria-label={`Search ${label}`} />
            <CommandList>
              <CommandEmpty>No matches.</CommandEmpty>
              <CommandGroup>
                {options.map((o) => (
                  <CommandItem key={o.value} value={`${o.label} ${o.value}`} onSelect={() => toggle(o.value)}>
                    <CheckIcon className={cn("size-4", selected.includes(o.value) ? "opacity-100" : "opacity-0")} aria-hidden />
                    {o.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {multiple && selected.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label={`Selected ${label}`}>
          {selected.map((v) => (
            <li key={v} className="inline-flex items-center gap-1 rounded-md border bg-secondary px-2 py-0.5 text-xs">
              {labelOf(v)}
              {!disabled ? (
                <button
                  type="button"
                  className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  aria-label={`Remove ${labelOf(v)}`}
                  onClick={() => toggle(v)}
                >
                  <XIcon className="size-3" aria-hidden />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Single: 2-letter ISO code (validator size:2). `settings.multiple`: array of codes. */
export function CountryField(p: FieldProps) {
  const multiple = !!p.field.settings?.multiple;
  return (
    <SearchableSelect
      id={p.id}
      label={p.field.label}
      options={countryOptions()}
      value={multiple ? strArray(p.value) : str(p.value) || null}
      onChange={(v) => p.onChange(v)}
      disabled={p.disabled}
      invalid={p.invalid}
      describedBy={p.describedBy}
      multiple={multiple}
      placeholder={p.field.placeholder ?? (multiple ? "Select countries" : "Select a country")}
      searchPlaceholder="Search countries…"
    />
  );
}

export function TimezoneField(p: FieldProps) {
  return (
    <SearchableSelect
      id={p.id}
      label={p.field.label}
      options={timezoneOptions()}
      value={str(p.value) || null}
      onChange={(v) => p.onChange(v)}
      disabled={p.disabled}
      invalid={p.invalid}
      describedBy={p.describedBy}
      placeholder={p.field.placeholder ?? "Select a time zone"}
      searchPlaceholder="Search time zones, e.g. London"
    />
  );
}
