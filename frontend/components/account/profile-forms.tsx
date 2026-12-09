"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { PASSWORD_HINT, PasswordInput } from "@/components/auth/password-input";
import { api, applyFieldErrors, errorMessage } from "@/lib/api";
import { ME_QUERY_KEY } from "@/lib/auth";
import type { User } from "@/lib/types";

const TIMEZONES: string[] = (() => {
  try {
    return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    return [];
  }
})();

const profileSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(255),
  job_title: z.string().trim().max(255),
  timezone: z.string().trim().min(1, "Choose a timezone."),
});
type ProfileValues = z.infer<typeof profileSchema>;

export function ProfileForm({ user }: { user: User }) {
  const queryClient = useQueryClient();
  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: user.name, job_title: user.job_title ?? "", timezone: user.timezone ?? "UTC" },
  });
  const { errors, isSubmitting, isDirty } = form.formState;

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      const res = await api.patch<{ data: User }>("/account", { name: v.name, job_title: v.job_title || null, timezone: v.timezone });
      // /account returns the user without the permission list; keep the cached permissions.
      queryClient.setQueryData<User | null>(ME_QUERY_KEY, (prev) => (prev ? { ...prev, ...res.data, permissions: prev.permissions, is_super_admin: prev.is_super_admin } : prev));
      form.reset(v);
      toast.success("Profile saved.");
    } catch (e) {
      if (!applyFieldErrors(e, form.setError)) toast.error(errorMessage(e));
    }
  });

  return (
    <Card id="profile">
      <form onSubmit={onSubmit} noValidate>
        <CardHeader>
          <CardTitle className="text-base font-medium">Profile</CardTitle>
          <CardDescription>{user.email}</CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="p-name">Name</FieldLabel>
              <Input id="p-name" autoComplete="name" aria-invalid={!!errors.name} {...form.register("name")} />
              <FieldError errors={[errors.name]} />
            </Field>
            <Field data-invalid={!!errors.job_title}>
              <FieldLabel htmlFor="p-title">Job title</FieldLabel>
              <Input id="p-title" autoComplete="organization-title" aria-invalid={!!errors.job_title} {...form.register("job_title")} />
              <FieldError errors={[errors.job_title]} />
            </Field>
            <Field data-invalid={!!errors.timezone}>
              <FieldLabel htmlFor="p-tz">Timezone</FieldLabel>
              <Input id="p-tz" list="p-tz-list" aria-invalid={!!errors.timezone} {...form.register("timezone")} />
              <datalist id="p-tz-list">
                {TIMEZONES.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
              <FieldError errors={[errors.timezone]} />
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="mt-4 justify-end">
          <Button type="submit" disabled={isSubmitting || !isDirty}>
            {isSubmitting ? <Spinner /> : null}
            Save profile
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

const passwordSchema = z
  .object({
    current_password: z.string().min(1, "Enter your current password."),
    password: z.string().min(12, "Use at least 12 characters."),
    password_confirmation: z.string(),
  })
  .refine((v) => v.password === v.password_confirmation, { path: ["password_confirmation"], message: "The passwords do not match." })
  .refine((v) => v.password !== v.current_password, { path: ["password"], message: "Choose a password different from the current one." });
type PasswordValues = z.infer<typeof passwordSchema>;

export function PasswordForm() {
  const form = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema), defaultValues: { current_password: "", password: "", password_confirmation: "" } });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await api.put("/account/password", v);
      form.reset();
      toast.success("Password changed. Other sessions have been signed out.");
    } catch (e) {
      if (!applyFieldErrors(e, form.setError)) toast.error(errorMessage(e));
    }
  });

  return (
    <Card id="password">
      <form onSubmit={onSubmit} noValidate>
        <CardHeader>
          <CardTitle className="text-base font-medium">Change password</CardTitle>
          <CardDescription>Changing your password signs you out everywhere else.</CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          <FieldGroup className="max-w-md">
            <Field data-invalid={!!errors.current_password}>
              <FieldLabel htmlFor="pw-current">Current password</FieldLabel>
              <PasswordInput id="pw-current" autoComplete="current-password" aria-invalid={!!errors.current_password} {...form.register("current_password")} />
              <FieldError errors={[errors.current_password]} />
            </Field>
            <Field data-invalid={!!errors.password}>
              <FieldLabel htmlFor="pw-new">New password</FieldLabel>
              <PasswordInput id="pw-new" autoComplete="new-password" aria-invalid={!!errors.password} aria-describedby="pw-hint" {...form.register("password")} />
              <FieldDescription id="pw-hint">{PASSWORD_HINT}</FieldDescription>
              <FieldError errors={[errors.password]} />
            </Field>
            <Field data-invalid={!!errors.password_confirmation}>
              <FieldLabel htmlFor="pw-confirm">Confirm new password</FieldLabel>
              <PasswordInput id="pw-confirm" autoComplete="new-password" aria-invalid={!!errors.password_confirmation} {...form.register("password_confirmation")} />
              <FieldError errors={[errors.password_confirmation]} />
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="mt-4 justify-end">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? <Spinner /> : null}
            Change password
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

type Preference = { type: string; mail: boolean; database: boolean };

const PREF_LABELS: Record<string, { label: string; description: string }> = {
  new_submission: { label: "New submissions", description: "A client submits an onboarding or infrastructure form." },
  clarification_response: { label: "Clarification responses", description: "A client answers a clarification request." },
  calendar_failure: { label: "Calendar problems", description: "A calendar connection fails or needs attention." },
  export_completed: { label: "Exports ready", description: "An export you requested has finished." },
  readiness_change: { label: "Readiness changes", description: "A client's campaign readiness changes." },
};

export function NotificationPreferences() {
  const queryClient = useQueryClient();
  const key = ["account", "notification-preferences"];
  const query = useQuery({ queryKey: key, queryFn: async () => (await api.get<{ data: Preference[] }>("/account/notification-preferences")).data });
  const [pending, setPending] = useState<string | null>(null);

  const update = async (pref: Preference, channel: "mail" | "database", value: boolean) => {
    if (!query.data) return;
    setPending(`${pref.type}.${channel}`);
    const next = query.data.map((p) => (p.type === pref.type ? { ...p, [channel]: value } : p));
    try {
      const res = await api.put<{ data: Preference[] }>("/account/notification-preferences", { preferences: next });
      queryClient.setQueryData(key, res.data);
      toast.success("Notification preferences saved.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPending(null);
    }
  };

  return (
    <Card id="notifications">
      <CardHeader>
        <CardTitle className="text-base font-medium">Notifications</CardTitle>
        <CardDescription>Choose how you hear about events on clients you can access.</CardDescription>
      </CardHeader>
      <CardContent className="pt-4">
        {query.isError ? (
          <QueryError error={query.error} onRetry={() => query.refetch()} />
        ) : !query.data ? (
          <SkeletonRows rows={5} />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <caption className="sr-only">Notification preferences</caption>
              <TableHeader>
                <TableRow>
                  <TableHead>Event</TableHead>
                  <TableHead className="w-24 text-center">Email</TableHead>
                  <TableHead className="w-24 text-center">In app</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {query.data.map((p) => {
                  const meta = PREF_LABELS[p.type] ?? { label: p.type, description: "" };
                  return (
                    <TableRow key={p.type}>
                      <TableCell className="whitespace-normal">
                        <p className="font-medium">{meta.label}</p>
                        <p className="text-xs text-muted-foreground">{meta.description}</p>
                      </TableCell>
                      {(["mail", "database"] as const).map((ch) => (
                        <TableCell key={ch} className="text-center">
                          <Switch
                            checked={p[ch]}
                            disabled={pending !== null}
                            onCheckedChange={(v) => update(p, ch, v)}
                            aria-label={`${meta.label}: ${ch === "mail" ? "email" : "in-app"} notifications`}
                          />
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
