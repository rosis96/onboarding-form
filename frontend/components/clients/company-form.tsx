"use client";

import { useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, applyFieldErrors, errorMessage, type Envelope } from "@/lib/api";
import type { ClientDetail } from "@/components/clients/types";

const NONE = "__none";

const optionalEmail = z.union([z.literal(""), z.email("Enter a valid email address.").max(254)]);
const optionalUrl = z.union([z.literal(""), z.url("Enter a full URL, including https://").max(255)]);

export const companySchema = z.object({
  company_name: z.string().trim().min(1, "Company name is required.").max(255),
  website: z.string().trim().max(255),
  business_email: optionalEmail,
  linkedin_url: optionalUrl,
  industry: z.string().trim().max(255),
  hq_country: z.union([z.literal(""), z.string().trim().regex(/^[A-Za-z]{2}$/, "Use a 2-letter country code, e.g. GB.")]),
  hq_city: z.string().trim().max(255),
  timezone: z.string(),
  company_size: z.string().trim().max(32),
  subsidiaries: z.string().max(5000),
  primary_contact_name: z.string().trim().max(255),
  primary_contact_email: optionalEmail,
});

export type CompanyValues = z.infer<typeof companySchema>;
type Key = keyof CompanyValues;

const FIELDS: { key: Key; label: string; type?: string; description?: string; multiline?: boolean; company?: boolean }[] = [
  { key: "company_name", label: "Company name" },
  { key: "website", label: "Website", type: "text" },
  { key: "industry", label: "Industry" },
  { key: "company_size", label: "Company size", description: "For example 11-50.", company: true },
  { key: "business_email", label: "Business email", type: "email", company: true },
  { key: "linkedin_url", label: "LinkedIn URL", type: "url", company: true },
  { key: "hq_country", label: "HQ country", description: "2-letter ISO code.", company: true },
  { key: "hq_city", label: "HQ city", company: true },
  { key: "primary_contact_name", label: "Primary contact name" },
  { key: "primary_contact_email", label: "Primary contact email", type: "email" },
  { key: "subsidiaries", label: "Subsidiaries", multiline: true, company: true },
];

export function companyValuesFrom(client: ClientDetail): CompanyValues {
  const c = client.company;
  const s = (v: string | null | undefined) => v ?? "";
  return {
    company_name: client.company_name ?? "",
    website: s(client.website),
    business_email: s(c?.business_email),
    linkedin_url: s(c?.linkedin_url),
    industry: s(client.industry),
    hq_country: s(c?.hq_country),
    hq_city: s(c?.hq_city),
    timezone: s(c?.timezone),
    company_size: s(c?.company_size),
    subsidiaries: s(c?.subsidiaries),
    primary_contact_name: s(client.primary_contact_name),
    primary_contact_email: s(client.primary_contact_email),
  };
}

function timezones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["UTC"];
  }
}

export function CompanyForm({
  client,
  canEdit,
  hasCompanyAccess,
  onSaved,
}: {
  client: ClientDetail;
  canEdit: boolean;
  hasCompanyAccess: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const queryClient = useQueryClient();
  const initial = useMemo(() => companyValuesFrom(client), [client]);
  const [conflict, setConflict] = useState<string[] | null>(null);
  const zones = useMemo(() => {
    const list = timezones();
    return initial.timezone && !list.includes(initial.timezone) ? [initial.timezone, ...list] : list;
  }, [initial.timezone]);

  const form = useForm<CompanyValues>({ resolver: zodResolver(companySchema), defaultValues: initial });
  const { register, handleSubmit, setValue, formState } = form;
  const timezone = useWatch({ control: form.control, name: "timezone" });
  const disabled = !canEdit || formState.isSubmitting;

  const onSubmit = handleSubmit(async (values) => {
    const dirtyKeys = (Object.keys(formState.dirtyFields) as Key[]).filter((k) => formState.dirtyFields[k]);
    if (dirtyKeys.length === 0) {
      toast.info("No changes to save.");
      return;
    }
    setConflict(null);
    try {
      // Conflict-safe save: make sure nobody changed the same fields since this form was loaded.
      const fresh = await api.get<Envelope<ClientDetail>>(`/clients/${client.id}`);
      const server = companyValuesFrom(fresh.data);
      const changed = dirtyKeys.filter((k) => server[k] !== initial[k]);
      if (changed.length > 0) {
        setConflict(changed.map((k) => FIELDS.find((f) => f.key === k)?.label ?? (k === "timezone" ? "Timezone" : k)));
        return;
      }

      const body: Record<string, string | null> = {};
      for (const k of dirtyKeys) {
        const v = values[k].trim();
        body[k] = k === "company_name" ? v : v === "" ? null : k === "hq_country" ? v.toUpperCase() : v;
      }
      await api.patch(`/clients/${client.id}`, body);
      toast.success("Company information saved.");
      await queryClient.invalidateQueries({ queryKey: ["client", client.id, "overview"] });
      await onSaved();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        toast.error(errorMessage(e));
        await onSaved();
        return;
      }
      if (!applyFieldErrors(e, form.setError)) toast.error(errorMessage(e));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {conflict ? (
        <Alert variant="destructive" role="alert">
          <AlertTriangle />
          <AlertTitle>Someone else changed this client</AlertTitle>
          <AlertDescription>
            <p>
              These fields were updated since you opened the form: {conflict.join(", ")}. Reload to see the latest values, then
              reapply your changes.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mt-2"
              onClick={async () => {
                setConflict(null);
                await onSaved();
              }}
            >
              Reload latest
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <FieldGroup className="grid gap-5 sm:grid-cols-2">
        {FIELDS.filter((f) => hasCompanyAccess || !f.company).map((f) => {
          const err = formState.errors[f.key]?.message;
          const id = `company-${f.key}`;
          return (
            <Field key={f.key} data-invalid={!!err} className={f.multiline ? "sm:col-span-2" : undefined}>
              <FieldLabel htmlFor={id}>{f.label}</FieldLabel>
              {f.multiline ? (
                <Textarea id={id} rows={4} disabled={disabled} aria-invalid={!!err} aria-describedby={err ? `${id}-error` : undefined} {...register(f.key)} />
              ) : (
                <Input
                  id={id}
                  type={f.type ?? "text"}
                  disabled={disabled}
                  aria-invalid={!!err}
                  aria-describedby={err ? `${id}-error` : f.description ? `${id}-desc` : undefined}
                  {...register(f.key)}
                />
              )}
              {f.description && !err ? <FieldDescription id={`${id}-desc`}>{f.description}</FieldDescription> : null}
              {err ? <FieldError id={`${id}-error`}>{err}</FieldError> : null}
            </Field>
          );
        })}
        {hasCompanyAccess ? (
          <Field data-invalid={!!formState.errors.timezone}>
            <FieldLabel htmlFor="company-timezone">Timezone</FieldLabel>
            <Select
              value={timezone || NONE}
              disabled={disabled}
              onValueChange={(v) => setValue("timezone", v === NONE ? "" : v, { shouldDirty: true, shouldValidate: true })}
            >
              <SelectTrigger id="company-timezone" className="w-full" aria-invalid={!!formState.errors.timezone}>
                <SelectValue placeholder="Not set" />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value={NONE}>Not set</SelectItem>
                {zones.map((z) => (
                  <SelectItem key={z} value={z}>
                    {z}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {formState.errors.timezone?.message ? <FieldError>{formState.errors.timezone.message}</FieldError> : null}
          </Field>
        ) : null}
      </FieldGroup>
      {canEdit ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={formState.isSubmitting || !formState.isDirty}>
            {formState.isSubmitting ? <Spinner /> : null}
            Save changes
          </Button>
          <Button type="button" variant="outline" disabled={formState.isSubmitting || !formState.isDirty} onClick={() => form.reset(initial)}>
            Discard
          </Button>
          {!formState.isDirty ? <span className="text-sm text-muted-foreground">No unsaved changes</span> : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">You can view this information. Editing requires the “Update clients” permission.</p>
      )}
    </form>
  );
}
