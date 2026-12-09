"use client";

import Link from "next/link";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { AlertTriangle, Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useTeamDirectory } from "@/components/dashboard/shared";
import { api, applyFieldErrors, errorMessage } from "@/lib/api";
import type { ClientSummary } from "@/lib/types";

type Template = { id: string; name: string; kind: string; is_default: boolean; published_version: { id: string; version_number: number } | null };

const DEFAULT = "__default__";
const NONE = "__none__";

const optionalText = (max: number) => z.string().trim().max(max, `Use at most ${max} characters.`);

/** Mirrors backend StoreClientRequest. */
const schema = z
  .object({
    company_name: z.string().trim().min(1, "Enter the company name.").max(255, "Use at most 255 characters."),
    website: optionalText(255),
    primary_contact_name: optionalText(255),
    primary_contact_email: z.union([z.literal(""), z.email("Enter a valid email address.").max(254)]),
    account_manager_id: z.string(),
    industry: optionalText(255),
    internal_notes: optionalText(20000),
    onboarding_template_id: z.string(),
    infrastructure_template_id: z.string(),
    target_launch_date: z.string(),
    link_expires_at: z.string().refine((v) => !v || new Date(v).getTime() > Date.now(), "The expiry must be in the future."),
    show_infrastructure_after_onboarding: z.boolean(),
    send_onboarding_invitation: z.boolean(),
  })
  .refine((v) => !v.send_onboarding_invitation || v.primary_contact_email !== "", {
    path: ["primary_contact_email"],
    message: "Add a primary contact email to send the invitation.",
  });
type Values = z.infer<typeof schema>;

type Created = { client: ClientSummary; links: Partial<Record<"onboarding" | "infrastructure", string>>; invited: boolean };

export function CreateClientForm() {
  const [created, setCreated] = useState<Created | null>(null);
  if (created) return <CreatedLinks created={created} />;
  return <ClientForm onCreated={setCreated} />;
}

function useTemplates(kind: "onboarding" | "infrastructure") {
  return useQuery({
    queryKey: ["form-templates", { kind }],
    queryFn: async () => (await api.get<{ data: Template[] }>("/form-templates", { kind })).data,
  });
}

function ClientForm({ onCreated }: { onCreated: (c: Created) => void }) {
  const queryClient = useQueryClient();
  const directory = useTeamDirectory();
  const onboarding = useTemplates("onboarding");
  const infrastructure = useTemplates("infrastructure");
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      company_name: "",
      website: "",
      primary_contact_name: "",
      primary_contact_email: "",
      account_manager_id: NONE,
      industry: "",
      internal_notes: "",
      onboarding_template_id: DEFAULT,
      infrastructure_template_id: DEFAULT,
      target_launch_date: "",
      link_expires_at: "",
      show_infrastructure_after_onboarding: true,
      send_onboarding_invitation: false,
    },
  });
  const { errors } = form.formState;
  const email = useWatch({ control: form.control, name: "primary_contact_email" });

  const onSubmit = form.handleSubmit(async (v) => {
    setFormError(null);
    const nullIfEmpty = (s: string) => (s.trim() === "" ? null : s.trim());
    try {
      const res = await api.post<{ data: ClientSummary; links: Created["links"] }>("/clients", {
        company_name: v.company_name.trim(),
        website: nullIfEmpty(v.website),
        primary_contact_name: nullIfEmpty(v.primary_contact_name),
        primary_contact_email: nullIfEmpty(v.primary_contact_email),
        account_manager_id: v.account_manager_id === NONE ? null : v.account_manager_id,
        industry: nullIfEmpty(v.industry),
        internal_notes: nullIfEmpty(v.internal_notes),
        onboarding_template_id: v.onboarding_template_id === DEFAULT ? null : v.onboarding_template_id,
        infrastructure_template_id: v.infrastructure_template_id === DEFAULT ? null : v.infrastructure_template_id,
        target_launch_date: nullIfEmpty(v.target_launch_date),
        link_expires_at: v.link_expires_at ? new Date(v.link_expires_at).toISOString() : null,
        show_infrastructure_after_onboarding: v.show_infrastructure_after_onboarding,
        send_onboarding_invitation: v.send_onboarding_invitation,
      });
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success(`${res.data.company_name} created.`);
      onCreated({ client: res.data, links: res.links ?? {}, invited: v.send_onboarding_invitation });
    } catch (e) {
      if (!applyFieldErrors(e, form.setError)) setFormError(errorMessage(e));
      else setFormError("Please fix the highlighted fields.");
    }
  });

  const text = (name: keyof Values, label: string, props: React.ComponentProps<typeof Input> = {}, description?: string) => {
    const err = errors[name];
    return (
      <Field data-invalid={!!err}>
        <FieldLabel htmlFor={name}>{label}</FieldLabel>
        <Input id={name} aria-invalid={!!err} aria-describedby={err ? `${name}-error` : undefined} {...props} {...form.register(name)} />
        {description ? <FieldDescription>{description}</FieldDescription> : null}
        <FieldError id={`${name}-error`} errors={[err]} />
      </Field>
    );
  };

  const templateSelect = (name: "onboarding_template_id" | "infrastructure_template_id", label: string, q: ReturnType<typeof useTemplates>) => {
    const published = (q.data ?? []).filter((t) => t.published_version);
    const err = errors[name];
    return (
      <Field data-invalid={!!err}>
        <FieldLabel htmlFor={name}>{label}</FieldLabel>
        <Controller
          control={form.control}
          name={name}
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange} disabled={q.isLoading}>
              <SelectTrigger id={name} className="w-full" aria-invalid={!!err}>
                <SelectValue placeholder={q.isLoading ? "Loading templates…" : undefined} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={DEFAULT}>Default template</SelectItem>
                {published.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name} (v{t.published_version!.version_number}){t.is_default ? " · default" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {q.isError ? <FieldDescription className="text-destructive">{errorMessage(q.error)}</FieldDescription> : null}
        {q.data && published.length === 0 ? <FieldDescription className="text-destructive">No published template exists for this form yet.</FieldDescription> : null}
        <FieldError errors={[err]} />
      </Field>
    );
  };

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {formError ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">Company</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            {text("company_name", "Company name", { autoFocus: true, autoComplete: "organization" })}
            {text("website", "Website", { placeholder: "example.com", inputMode: "url" })}
            {text("industry", "Industry")}
            {text("target_launch_date", "Target launch date", { type: "date" })}
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">Contact and ownership</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            {text("primary_contact_name", "Primary contact name", { autoComplete: "off" })}
            {text("primary_contact_email", "Primary contact email", { type: "email", autoComplete: "off" })}
            <Field>
              <FieldLabel htmlFor="account_manager_id">Account manager</FieldLabel>
              <Controller
                control={form.control}
                name="account_manager_id"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="account_manager_id" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Unassigned</SelectItem>
                      {(directory.data ?? []).map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldError errors={[errors.account_manager_id]} />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">Forms and access</CardTitle>
          <CardDescription>Two independent secure links are created: one for onboarding, one for campaign infrastructure.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              {templateSelect("onboarding_template_id", "Onboarding form template", onboarding)}
              {templateSelect("infrastructure_template_id", "Infrastructure form template", infrastructure)}
            </div>
            {text("link_expires_at", "Link expiry (optional)", { type: "datetime-local", className: "sm:w-64" }, "Leave empty to use the default link policy from settings.")}
            <FieldSet>
              <FieldLegend variant="label">Options</FieldLegend>
              <Controller
                control={form.control}
                name="show_infrastructure_after_onboarding"
                render={({ field }) => (
                  <Field orientation="horizontal">
                    <Checkbox id="show_infra" checked={field.value} onCheckedChange={(v) => field.onChange(!!v)} />
                    <FieldLabel htmlFor="show_infra" className="font-normal">
                      Show the infrastructure form link after onboarding is submitted
                    </FieldLabel>
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="send_onboarding_invitation"
                render={({ field }) => (
                  <Field orientation="horizontal">
                    <Checkbox id="send_invite" checked={field.value} onCheckedChange={(v) => field.onChange(!!v)} aria-describedby="send_invite_hint" />
                    <div>
                      <FieldLabel htmlFor="send_invite" className="font-normal">
                        Email the onboarding invitation to the primary contact
                      </FieldLabel>
                      <FieldDescription id="send_invite_hint" className="text-xs">
                        {email ? `Sent to ${email}.` : "Requires a primary contact email."}
                      </FieldDescription>
                    </div>
                  </Field>
                )}
              />
            </FieldSet>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">Internal notes</CardTitle>
          <CardDescription>Visible to the team only. Saved as the client&apos;s first internal note.</CardDescription>
        </CardHeader>
        <CardContent>
          <Field data-invalid={!!errors.internal_notes}>
            <FieldLabel htmlFor="internal_notes" className="sr-only">
              Internal notes
            </FieldLabel>
            <Textarea id="internal_notes" rows={4} aria-invalid={!!errors.internal_notes} {...form.register("internal_notes")} />
            <FieldError errors={[errors.internal_notes]} />
          </Field>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? <Spinner /> : null}
          Create client
        </Button>
        <Button variant="outline" asChild>
          <Link href="/admin/clients">Cancel</Link>
        </Button>
      </div>
    </form>
  );
}

function CreatedLinks({ created }: { created: Created }) {
  const entries = (["onboarding", "infrastructure"] as const).filter((k) => created.links[k]);
  return (
    <div className="space-y-6">
      <Alert>
        <AlertTriangle className="text-warning" />
        <AlertTitle>Copy these links now</AlertTitle>
        <AlertDescription>
          For security, the full links are shown only once. Afterwards, only a short hint is displayed. You can reveal or regenerate links later from the client&apos;s settings
          (this is logged).
        </AlertDescription>
      </Alert>
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">{created.client.company_name} is ready</CardTitle>
          <CardDescription>
            Reference {created.client.reference}.{created.invited ? " The onboarding invitation has been queued for the primary contact." : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {entries.length === 0 ? <p className="text-sm text-muted-foreground">No links were returned.</p> : null}
          {entries.map((k) => (
            <CopyField key={k} label={k === "onboarding" ? "Onboarding form link" : "Infrastructure form link"} value={created.links[k]!} />
          ))}
          <Button asChild>
            <Link href={`/admin/clients/${created.client.id}`}>Open client workspace</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const id = `copy-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex gap-2">
        <Input id={id} readOnly value={value} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              toast.success("Copied to clipboard.");
              setTimeout(() => setCopied(false), 2000);
            } catch {
              toast.error("Could not copy. Select the text and copy it manually.");
            }
          }}
          aria-label={`Copy ${label}`}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </Field>
  );
}
