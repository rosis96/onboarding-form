"use client";

import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { api, applyFieldErrors, errorMessage } from "@/lib/api";
import { resultMessage, type CalendarConnection, type ProviderAvailability } from "./types";

const httpsUrl = (v: string) => {
  if (!v) return true;
  try {
    return new URL(v).protocol === "https:" || "Use an https:// link.";
  } catch {
    return "Enter a valid https:// link.";
  }
};

type CreateValues = { provider: string; display_name: string; booking_url: string };

export function CreateConnectionDialog({
  clientId,
  open,
  onOpenChange,
  providers,
}: {
  clientId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  providers: ProviderAvailability[];
}) {
  const queryClient = useQueryClient();
  const usable = providers.filter((p) => p.enabled);
  const form = useForm<CreateValues>({ defaultValues: { provider: usable[0]?.key ?? "manual", display_name: "", booking_url: "" } });
  const { errors, isSubmitting } = form.formState;
  const provider = useWatch({ control: form.control, name: "provider" });
  const selected = providers.find((p) => p.key === provider);

  const submit = form.handleSubmit(async (v) => {
    try {
      await api.post(`/clients/${clientId}/calendars`, {
        provider: v.provider,
        display_name: v.display_name.trim() || null,
        ...(v.booking_url.trim() ? { booking_url: v.booking_url.trim() } : {}),
      });
      toast.success("Calendar connection created.");
      await queryClient.invalidateQueries({ queryKey: ["client", clientId, "calendars"] });
      form.reset();
      onOpenChange(false);
    } catch (e) {
      if (!applyFieldErrors(e, form.setError as never)) toast.error(errorMessage(e));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add calendar</DialogTitle>
          <DialogDescription>Create a connection, then connect it to the provider (OAuth or Calendly token) or use a public booking link.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="cal-provider">Provider</FieldLabel>
              <Controller
                control={form.control}
                name="provider"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="cal-provider" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {providers.map((p) => (
                        <SelectItem key={p.key} value={p.key} disabled={!p.enabled}>
                          {p.label}
                          {!p.enabled ? " (not configured)" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {selected && selected.key !== "manual" && !selected.oauth ? (
                <FieldDescription>
                  OAuth is not configured for {selected.label}.{selected.personal_token ? " You can connect with a personal access token instead." : " Ask an administrator to add credentials in Settings → Integrations."}
                </FieldDescription>
              ) : null}
            </Field>
            <Field>
              <FieldLabel htmlFor="cal-name">Display name</FieldLabel>
              <Input id="cal-name" placeholder="e.g. Sales team calendar" {...form.register("display_name", { maxLength: { value: 255, message: "Too long." } })} />
            </Field>
            <Field data-invalid={!!errors.booking_url || undefined}>
              <FieldLabel htmlFor="cal-url">Booking link{provider === "manual" ? "" : " (optional)"}</FieldLabel>
              <Input
                id="cal-url"
                type="url"
                placeholder="https://"
                aria-invalid={!!errors.booking_url || undefined}
                aria-describedby={errors.booking_url ? "cal-url-err" : undefined}
                {...form.register("booking_url", {
                  validate: { https: httpsUrl, required: (v) => provider !== "manual" || !!v.trim() || "A booking link is required for manual calendars." },
                })}
              />
              {errors.booking_url ? <FieldError id="cal-url-err">{errors.booking_url.message}</FieldError> : null}
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || !selected?.enabled}>
              {isSubmitting ? <Spinner /> : null}
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Calendly personal access token. Password input; the value is sent once and never shown again. */
export function TokenDialog({ clientId, connection, open, onOpenChange }: { clientId: string; connection: CalendarConnection; open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const form = useForm<{ token: string }>({ defaultValues: { token: "" } });
  const { errors, isSubmitting } = form.formState;
  const close = (o: boolean) => {
    if (!o) form.reset({ token: "" });
    onOpenChange(o);
  };
  const submit = form.handleSubmit(async (v) => {
    try {
      await api.post(`/clients/${clientId}/calendars/${connection.id}/token`, { token: v.token.trim() });
      toast.success("Calendly connected and verified.");
      await queryClient.invalidateQueries({ queryKey: ["client", clientId, "calendars"] });
      close(false);
    } catch (e) {
      form.reset({ token: "" });
      const msg = resultMessage(e);
      if (msg) form.setError("token", { message: msg });
      else if (!applyFieldErrors(e, form.setError as never)) toast.error(errorMessage(e));
      await queryClient.invalidateQueries({ queryKey: ["client", clientId, "calendars"] });
    }
  });
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Calendly personal access token</DialogTitle>
          <DialogDescription>
            Create a token in Calendly under Integrations → API &amp; Webhooks. It is verified with Calendly, stored encrypted and never displayed again.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate>
          <Field data-invalid={!!errors.token || undefined}>
            <FieldLabel htmlFor="cal-token">Token</FieldLabel>
            <Input
              id="cal-token"
              type="password"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!!errors.token || undefined}
              aria-describedby={errors.token ? "cal-token-err" : undefined}
              {...form.register("token", {
                required: "Paste the token.",
                minLength: { value: 20, message: "That token looks too short." },
                maxLength: { value: 4000, message: "That token is too long." },
              })}
            />
            {errors.token ? <FieldError id="cal-token-err">{errors.token.message}</FieldError> : null}
          </Field>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => close(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Spinner /> : null}
              Verify and save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type EditValues = { display_name: string; account_owner: string; booking_url: string; priority: string; is_enabled: boolean; is_test: boolean };

export function EditConnectionDialog({ clientId, connection, open, onOpenChange }: { clientId: string; connection: CalendarConnection; open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const form = useForm<EditValues>({
    values: {
      display_name: connection.display_name ?? "",
      account_owner: connection.account_owner ?? "",
      booking_url: connection.booking_url ?? "",
      priority: String(connection.priority ?? 0),
      is_enabled: connection.is_enabled,
      is_test: connection.is_test,
    },
  });
  const { errors, isSubmitting } = form.formState;
  const submit = form.handleSubmit(async (v) => {
    try {
      await api.patch(`/clients/${clientId}/calendars/${connection.id}`, {
        display_name: v.display_name.trim() || null,
        account_owner: v.account_owner.trim() || null,
        booking_url: v.booking_url.trim() || null,
        priority: Number(v.priority) || 0,
        is_enabled: v.is_enabled,
        is_test: v.is_test,
      });
      toast.success("Calendar updated.");
      await queryClient.invalidateQueries({ queryKey: ["client", clientId, "calendars"] });
      onOpenChange(false);
    } catch (e) {
      if (!applyFieldErrors(e, form.setError as never)) toast.error(errorMessage(e));
    }
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit calendar</DialogTitle>
          <DialogDescription>{connection.provider_label}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="ce-name">Display name</FieldLabel>
              <Input id="ce-name" {...form.register("display_name")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="ce-owner">Account owner</FieldLabel>
              <Input id="ce-owner" {...form.register("account_owner")} />
            </Field>
            <Field data-invalid={!!errors.booking_url || undefined}>
              <FieldLabel htmlFor="ce-url">Booking link</FieldLabel>
              <Input
                id="ce-url"
                type="url"
                aria-invalid={!!errors.booking_url || undefined}
                aria-describedby={errors.booking_url ? "ce-url-err" : undefined}
                {...form.register("booking_url", { validate: httpsUrl })}
              />
              {connection.provider === "manual" ? <FieldDescription>Changing the link re-tests the connection.</FieldDescription> : null}
              {errors.booking_url ? <FieldError id="ce-url-err">{errors.booking_url.message}</FieldError> : null}
            </Field>
            <Field data-invalid={!!errors.priority || undefined}>
              <FieldLabel htmlFor="ce-priority">Priority (lower is preferred)</FieldLabel>
              <Input
                id="ce-priority"
                type="number"
                min={0}
                max={10000}
                aria-invalid={!!errors.priority || undefined}
                {...form.register("priority", { validate: (v) => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 10000) || "Enter 0 to 10000." })}
              />
              {errors.priority ? <FieldError>{errors.priority.message}</FieldError> : null}
            </Field>
            <Field orientation="horizontal">
              <Controller control={form.control} name="is_enabled" render={({ field }) => <Switch id="ce-enabled" checked={field.value} onCheckedChange={field.onChange} />} />
              <FieldLabel htmlFor="ce-enabled" className="font-normal">
                Enabled for booking
              </FieldLabel>
            </Field>
            <Field orientation="horizontal">
              <Controller control={form.control} name="is_test" render={({ field }) => <Switch id="ce-test" checked={field.value} onCheckedChange={field.onChange} />} />
              <FieldLabel htmlFor="ce-test" className="font-normal">
                Test calendar
              </FieldLabel>
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Spinner /> : null}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EventTypesDialog({ clientId, connection, open, onOpenChange }: { clientId: string; connection: CalendarConnection; open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string[]>(() => connection.event_types.filter((t) => t.is_selected).map((t) => t.id));
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/clients/${clientId}/calendars/${connection.id}/event-types`, { ids: selected });
      toast.success("Event types saved.");
      await queryClient.invalidateQueries({ queryKey: ["client", clientId, "calendars"] });
      onOpenChange(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Select event types</DialogTitle>
          <DialogDescription>Choose which event types prospects may be booked into.</DialogDescription>
        </DialogHeader>
        {connection.event_types.length === 0 ? (
          <p className="text-sm text-muted-foreground">No event types synced yet. Run a sync first.</p>
        ) : (
          <ul className="max-h-80 space-y-2 overflow-y-auto">
            {connection.event_types.map((t) => (
              <li key={t.id} className="flex items-start gap-2">
                <Checkbox
                  id={`et-${t.id}`}
                  checked={selected.includes(t.id)}
                  onCheckedChange={(c) => setSelected((s) => (c ? [...s, t.id] : s.filter((x) => x !== t.id)))}
                />
                <label htmlFor={`et-${t.id}`} className="text-sm">
                  {t.name}
                  <span className="text-muted-foreground">
                    {t.duration_minutes ? ` · ${t.duration_minutes} min` : ""}
                    {!t.is_active ? " · inactive" : ""}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || connection.event_types.length === 0}>
            {saving ? <Spinner /> : null}
            Save selection
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
