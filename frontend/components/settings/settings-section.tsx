"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { api, ApiError, errorMessage } from "@/lib/api";

export type Settings = Record<string, unknown>;
export const settingsKey = ["settings"] as const;

export type SettingField =
  | { key: string; label: string; type: "text" | "email"; description?: string; max?: number; placeholder?: string; list?: string[] }
  | { key: string; label: string; type: "color"; description?: string }
  | { key: string; label: string; type: "number"; description?: string; min: number; max: number; suffix?: string }
  | { key: string; label: string; type: "boolean"; description?: string }
  | { key: string; label: string; type: "template"; kind: "onboarding" | "infrastructure"; description?: string }
  | { key: string; label: string; type: "multi"; options: string[]; description?: string }
  | { key: string; label: string; type: "emails"; description?: string };

const NONE = "__none__";

type Template = { id: string; name: string; published_version: unknown };

function useTemplates(kind: string, enabled: boolean) {
  return useQuery({
    queryKey: ["form-templates", { kind }],
    queryFn: async () => (await api.get<{ data: Template[] }>("/form-templates", { kind })).data,
    enabled,
  });
}

const toForm = (f: SettingField, v: unknown): unknown => {
  if (f.type === "emails") return Array.isArray(v) ? (v as string[]).join(", ") : "";
  if (f.type === "multi") return Array.isArray(v) ? v : [];
  if (f.type === "boolean") return !!v;
  if (f.type === "number") return v === null || v === undefined ? "" : String(v);
  if (f.type === "template") return (v as string | null) ?? NONE;
  return (v as string | null) ?? "";
};

const fromForm = (f: SettingField, v: unknown): unknown => {
  if (f.type === "emails")
    return String(v)
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  if (f.type === "number") return v === "" ? null : Number(v);
  if (f.type === "template") return v === NONE ? null : v;
  if ((f.type === "email" || f.type === "text") && v === "") return f.type === "email" ? null : "";
  return v;
};

/**
 * One settings card. Saves only changed keys via PUT /settings {settings: {"group.key": value}}.
 */
export function SettingsSection({ id, title, description, fields, settings }: { id: string; title: string; description?: string; fields: SettingField[]; settings: Settings }) {
  const queryClient = useQueryClient();
  const initial = useMemo(() => Object.fromEntries(fields.map((f) => [f.key, toForm(f, settings[f.key])])), [fields, settings]);
  const [values, setValues] = useState<Record<string, unknown>>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const hasTemplates = fields.some((f) => f.type === "template");
  const onboarding = useTemplates("onboarding", hasTemplates);
  const infrastructure = useTemplates("infrastructure", hasTemplates);

  const changed = fields.filter((f) => JSON.stringify(values[f.key]) !== JSON.stringify(initial[f.key]));
  const set = (key: string, v: unknown) => setValues((prev) => ({ ...prev, [key]: v }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changed.length) return;
    setSaving(true);
    setErrors({});
    try {
      const payload = Object.fromEntries(changed.map((f) => [f.key, fromForm(f, values[f.key])]));
      const res = await api.put<{ data: Settings }>("/settings", { settings: payload });
      queryClient.setQueryData(settingsKey, res.data);
      toast.success(`${title} saved.`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.errors).length) {
        const mapped: Record<string, string> = {};
        for (const [k, msgs] of Object.entries(err.errors)) {
          const field = fields.find((f) => k === f.key || k.startsWith(`${f.key}.`));
          mapped[field?.key ?? "_"] = msgs[0] ?? "Invalid value.";
        }
        setErrors(mapped);
      } else {
        toast.error(errorMessage(err));
      }
    } finally {
      setSaving(false);
    }
  };

  const renderField = (f: SettingField) => {
    const fid = `s-${f.key.replace(/\./g, "-")}`;
    const err = errors[f.key];
    const descId = f.description ? `${fid}-desc` : undefined;
    const errId = err ? `${fid}-err` : undefined;
    const describedBy = [descId, errId].filter(Boolean).join(" ") || undefined;
    const v = values[f.key];

    if (f.type === "boolean") {
      return (
        <Field key={f.key} orientation="horizontal" data-invalid={!!err}>
          <Switch id={fid} checked={!!v} onCheckedChange={(c) => set(f.key, c)} aria-describedby={describedBy} />
          <div>
            <FieldLabel htmlFor={fid} className="font-normal">
              {f.label}
            </FieldLabel>
            {f.description ? (
              <FieldDescription id={descId} className="text-xs">
                {f.description}
              </FieldDescription>
            ) : null}
            {err ? (
              <p id={errId} className="text-xs text-destructive">
                {err}
              </p>
            ) : null}
          </div>
        </Field>
      );
    }

    let control: React.ReactNode;
    if (f.type === "template") {
      const q = f.kind === "onboarding" ? onboarding : infrastructure;
      control = (
        <Select value={String(v)} onValueChange={(x) => set(f.key, x)}>
          <SelectTrigger id={fid} className="w-full" aria-invalid={!!err} aria-describedby={describedBy}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>Marked default template</SelectItem>
            {(q.data ?? [])
              .filter((t) => t.published_version)
              .map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      );
    } else if (f.type === "multi") {
      const arr = (v as string[]) ?? [];
      control = (
        <div role="group" aria-labelledby={`${fid}-label`} aria-describedby={describedBy} className="flex flex-wrap gap-x-4 gap-y-2">
          {f.options.map((o) => (
            <div key={o} className="flex items-center gap-1.5">
              <Checkbox id={`${fid}-${o}`} checked={arr.includes(o)} onCheckedChange={(c) => set(f.key, c ? [...arr, o] : arr.filter((x) => x !== o))} />
              <Label htmlFor={`${fid}-${o}`} className="font-normal">
                .{o}
              </Label>
            </div>
          ))}
        </div>
      );
    } else if (f.type === "color") {
      const color = String(v || "#000000");
      control = (
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label={`${f.label} picker`}
            value={/^#[0-9a-f]{6}$/i.test(color) ? color : "#000000"}
            onChange={(e) => set(f.key, e.target.value.toUpperCase())}
            className="h-8 w-10 cursor-pointer rounded border bg-transparent p-0.5"
          />
          <Input id={fid} value={color} maxLength={7} className="w-28 font-mono" aria-invalid={!!err} aria-describedby={describedBy} onChange={(e) => set(f.key, e.target.value)} />
        </div>
      );
    } else if (f.type === "number") {
      control = (
        <div className="flex items-center gap-2">
          <Input id={fid} type="number" min={f.min} max={f.max} value={String(v)} className="w-32" aria-invalid={!!err} aria-describedby={describedBy} onChange={(e) => set(f.key, e.target.value)} />
          {f.suffix ? <span className="text-sm text-muted-foreground">{f.suffix}</span> : null}
        </div>
      );
    } else {
      const listId = f.type === "text" && f.list ? `${fid}-list` : undefined;
      control = (
        <>
          <Input
            id={fid}
            type={f.type === "email" ? "email" : "text"}
            value={String(v ?? "")}
            maxLength={"max" in f ? f.max : undefined}
            placeholder={"placeholder" in f ? f.placeholder : undefined}
            list={listId}
            aria-invalid={!!err}
            aria-describedby={describedBy}
            onChange={(e) => set(f.key, e.target.value)}
          />
          {listId && f.type === "text" ? (
            <datalist id={listId}>
              {f.list!.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          ) : null}
        </>
      );
    }

    return (
      <Field key={f.key} data-invalid={!!err} className={f.type === "multi" ? "sm:col-span-2" : undefined}>
        <FieldLabel htmlFor={f.type === "multi" ? undefined : fid} id={`${fid}-label`}>
          {f.label}
        </FieldLabel>
        {control}
        {f.description ? <FieldDescription id={descId}>{f.description}</FieldDescription> : null}
        {err ? (
          <p id={errId} className="text-sm text-destructive">
            {err}
          </p>
        ) : null}
      </Field>
    );
  };

  return (
    <Card id={id} className="scroll-mt-20">
      <form onSubmit={save} noValidate>
        <CardHeader>
          <CardTitle className="text-base font-medium">{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </CardHeader>
        <CardContent className="pt-4">
          <FieldGroup className="grid gap-5 sm:grid-cols-2">{fields.map(renderField)}</FieldGroup>
          {errors._ ? (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {errors._}
            </p>
          ) : null}
        </CardContent>
        <CardFooter className="mt-4 justify-end gap-2">
          {changed.length ? (
            <Button type="button" variant="ghost" onClick={() => setValues(initial)} disabled={saving}>
              Discard changes
            </Button>
          ) : null}
          <Button type="submit" disabled={saving || !changed.length}>
            {saving ? <Spinner /> : null}
            Save
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
