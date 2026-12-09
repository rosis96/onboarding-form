"use client";

import { Controller, useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShieldAlert } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api, applyFieldErrors, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ENTRY_TYPE_LABELS, ENTRY_TYPES, type BlocklistEntry } from "./types";

type Values = { value: string; entry_type: string; category: string; notes: string; preserve_subdomain: boolean };

export function EntryDialog({
  clientId,
  open,
  onOpenChange,
  entry,
  categories,
}: {
  clientId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  entry: BlocklistEntry | null;
  categories: Record<string, string>;
}) {
  const queryClient = useQueryClient();
  const { can } = useAuth();
  const locked = !!entry?.is_protected && !can("suppression.manage");
  const form = useForm<Values>({
    values: {
      value: entry?.original_value ?? "",
      entry_type: "auto",
      category: entry?.category ?? "other",
      notes: entry?.notes ?? "",
      preserve_subdomain: false,
    },
  });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (v) => {
    try {
      if (entry) {
        await api.patch(`/clients/${clientId}/blocklist/${entry.id}`, { value: v.value.trim(), category: v.category, notes: v.notes.trim() || null });
        toast.success("Blocklist entry updated.");
      } else {
        await api.post(`/clients/${clientId}/blocklist`, {
          value: v.value.trim(),
          entry_type: v.entry_type,
          category: v.category,
          notes: v.notes.trim() || null,
          preserve_subdomain: v.preserve_subdomain,
        });
        toast.success("Added to the blocklist.");
      }
      await queryClient.invalidateQueries({ queryKey: ["client", clientId, "blocklist"] });
      onOpenChange(false);
    } catch (e) {
      if (!applyFieldErrors(e, form.setError as never)) toast.error(errorMessage(e));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{entry ? "Edit blocklist entry" : "Add blocklist entry"}</DialogTitle>
          <DialogDescription>Values are normalized automatically (e.g. https://www.Example.com/ becomes example.com).</DialogDescription>
        </DialogHeader>
        {locked ? (
          <Alert>
            <ShieldAlert />
            <AlertDescription>
              This is a protected opt-out suppression record. Only users with the &quot;Manage suppression rules&quot; permission can change it, so that opt-outs are never
              removed or weakened by ordinary edits.
            </AlertDescription>
          </Alert>
        ) : null}
        <form onSubmit={submit} noValidate>
          <FieldGroup>
            <Field data-invalid={!!errors.value || undefined}>
              <FieldLabel htmlFor="bl-value">Value</FieldLabel>
              <Input
                id="bl-value"
                disabled={locked}
                aria-invalid={!!errors.value || undefined}
                aria-describedby={errors.value ? "bl-value-err" : undefined}
                placeholder="example.com, name@example.com, Acme Inc, linkedin.com/company/acme"
                {...form.register("value", { required: "Enter a value.", maxLength: { value: 1000, message: "Use at most 1000 characters." } })}
              />
              {errors.value ? <FieldError id="bl-value-err">{errors.value.message}</FieldError> : null}
            </Field>
            {!entry ? (
              <Field>
                <FieldLabel htmlFor="bl-type">Type</FieldLabel>
                <Controller
                  control={form.control}
                  name="entry_type"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="bl-type" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {["auto", ...ENTRY_TYPES].map((t) => (
                          <SelectItem key={t} value={t}>
                            {ENTRY_TYPE_LABELS[t]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
            ) : (
              <p className="text-sm text-muted-foreground">Type: {ENTRY_TYPE_LABELS[entry.entry_type] ?? entry.entry_type}</p>
            )}
            <Field>
              <FieldLabel htmlFor="bl-category">Category</FieldLabel>
              <Controller
                control={form.control}
                name="category"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={locked}>
                    <SelectTrigger id="bl-category" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(categories).map(([k, label]) => (
                        <SelectItem key={k} value={k}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldDescription>Entries in &quot;Unsubscribed contacts&quot; become protected opt-out records.</FieldDescription>
            </Field>
            {!entry ? (
              <Field orientation="horizontal">
                <Controller control={form.control} name="preserve_subdomain" render={({ field }) => <Switch id="bl-sub" checked={field.value} onCheckedChange={field.onChange} />} />
                <FieldLabel htmlFor="bl-sub" className="font-normal">
                  Keep subdomains (do not reduce to the root domain)
                </FieldLabel>
              </Field>
            ) : null}
            <Field data-invalid={!!errors.notes || undefined}>
              <FieldLabel htmlFor="bl-notes">Notes</FieldLabel>
              <Textarea
                id="bl-notes"
                rows={3}
                disabled={locked}
                aria-invalid={!!errors.notes || undefined}
                aria-describedby={errors.notes ? "bl-notes-err" : undefined}
                {...form.register("notes", { maxLength: { value: 2000, message: "Use at most 2000 characters." } })}
              />
              {errors.notes ? <FieldError id="bl-notes-err">{errors.notes.message}</FieldError> : null}
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || locked}>
              {isSubmitting ? <Spinner /> : null}
              {entry ? "Save changes" : "Add entry"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
