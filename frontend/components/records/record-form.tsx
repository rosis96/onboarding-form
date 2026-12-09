"use client";

import { Fragment, useState } from "react";
import { useForm, type FieldValues } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { api, ApiError, applyFieldErrors, errorMessage } from "@/lib/api";
import { EXTERNAL_VISIBILITIES } from "./entities";
import { FieldControl } from "./field-control";
import type { EntityConfig, RecordRow } from "./types";
import { concurrencyStamp, defaultsFor, serialize } from "./utils";

type Props = {
  config: EntityConfig;
  clientId: string;
  /** Existing record (edit) or null (create). For singletons, the current record or null. */
  record: RecordRow | null;
  canManage: boolean;
  onSaved?: (record: RecordRow) => void;
  onCancel?: () => void;
  submitLabel?: string;
};

export function RecordForm({ config, clientId, record, canManage, onSaved, onCancel, submitLabel }: Props) {
  const queryClient = useQueryClient();
  const [base, setBase] = useState<RecordRow | null>(record);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const form = useForm<FieldValues>({ defaultValues: defaultsFor(config.fields, record), mode: "onBlur" });
  const { isSubmitting, dirtyFields } = form.formState;
  const editing = !!base?.id;
  const overridden = new Set(base?.overridden_fields ?? []);
  const disabled = !canManage || isSubmitting;
  const basePath = `/clients/${clientId}/records/${config.slug}`;

  const reload = async () => {
    setReloading(true);
    try {
      const fresh = config.singleton
        ? (await api.get<{ data: RecordRow | null }>(basePath)).data
        : (await api.get<{ data: RecordRow }>(`${basePath}/${base!.id}`)).data;
      setBase(fresh);
      form.reset(defaultsFor(config.fields, fresh));
      setConflict(false);
      toast.success("Loaded the latest version.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setReloading(false);
    }
  };

  const submit = form.handleSubmit(async (values) => {
    const payload = serialize(config.fields, values, editing ? (dirtyFields as Record<string, unknown>) : undefined);
    if (editing && Object.keys(payload).length === 0) {
      toast.info("No changes to save.");
      return;
    }
    if (editing && base?.updated_at) payload.updated_at = concurrencyStamp(base.updated_at);
    try {
      const res = config.singleton
        ? await api.put<{ data: RecordRow }>(basePath, payload)
        : editing
          ? await api.patch<{ data: RecordRow }>(`${basePath}/${base!.id}`, payload)
          : await api.post<{ data: RecordRow }>(basePath, payload);
      toast.success(`${config.label} ${editing || config.singleton ? "saved" : "created"}.`);
      setBase(res.data);
      form.reset(defaultsFor(config.fields, res.data));
      await queryClient.invalidateQueries({ queryKey: ["client", clientId, "records", config.slug] });
      await queryClient.invalidateQueries({ queryKey: ["client", clientId, "relation-options", config.slug] });
      onSaved?.(res.data);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setConflict(true);
        return;
      }
      if (!applyFieldErrors(e, form.setError as never)) toast.error(errorMessage(e));
      else toast.error("Please fix the highlighted fields.");
    }
  });

  const caseStudyLocked = config.slug === "case-studies" && base?.approval_status !== "approved";
  const disabledOptions = caseStudyLocked ? Object.fromEntries(EXTERNAL_VISIBILITIES.map((v) => [v, "approve first"])) : undefined;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      {conflict ? (
        <Alert variant="destructive" role="alert">
          <AlertTriangle />
          <AlertTitle>Someone else changed this record</AlertTitle>
          <AlertDescription>
            <p>Your changes were not saved. Reload to see the latest version, then reapply your edits.</p>
            <div className="mt-2 flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={reload} disabled={reloading}>
                {reloading ? <Spinner /> : null}
                Reload latest
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setConflict(false)}>
                Keep editing
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
      {!canManage ? <p className="text-sm text-muted-foreground">You can view this information but do not have permission to change it.</p> : null}
      {base?.source === "form" ? (
        <p className="text-sm text-muted-foreground">
          This record came from the client form. Fields you edit are marked as admin overrides and are not replaced when the client resubmits.
        </p>
      ) : null}

      <FieldGroup>
        {config.fields.map((field, i) => (
          <Fragment key={field.name}>
            {field.section ? <h3 className={i > 0 ? "border-t pt-5 text-sm font-medium" : "text-sm font-medium"}>{field.section}</h3> : null}
            <FieldControl
              field={field}
              control={form.control}
              clientId={clientId}
              disabled={disabled}
              overridden={overridden.has(field.name.split(".")[0])}
              disabledOptions={field.name === "visibility" ? disabledOptions : undefined}
            />
          </Fragment>
        ))}
      </FieldGroup>

      {canManage ? (
        <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background py-3">
          {onCancel ? (
            <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
              Cancel
            </Button>
          ) : null}
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? <Spinner /> : null}
            {submitLabel ?? (editing || config.singleton ? "Save changes" : `Create ${config.label.toLowerCase()}`)}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
