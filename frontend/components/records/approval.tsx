"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, FileSignature, MessageSquareWarning, XCircle } from "lucide-react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, applyFieldErrors, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { EntityConfig, RecordRow } from "./types";
import { concurrencyStamp, hasActiveAuthorization } from "./utils";

export function ApprovalBadge({ status }: { status: string | null | undefined }) {
  return <StatusBadge status={status ?? "pending"} />;
}

type Action = { status: "approved" | "changes_requested" | "rejected" | "pending"; label: string; description: string };

const ACTIONS: Action[] = [
  { status: "approved", label: "Approve", description: "Mark this record as approved for use in campaigns." },
  { status: "changes_requested", label: "Request changes", description: "Flag this record as needing changes before it can be used." },
  { status: "rejected", label: "Reject", description: "Reject this record. It will not be used in campaigns." },
  { status: "pending", label: "Reset to pending", description: "Move this record back to pending review." },
];

/** Approve / request changes / reject for entities with approval support. */
export function ApprovalActions({ config, clientId, record, canManage, onChanged }: { config: EntityConfig; clientId: string; record: RecordRow; canManage: boolean; onChanged?: (r: RecordRow) => void }) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<Action | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const isSender = config.slug === "senders";
  const needsAuth = isSender && !hasActiveAuthorization(record);
  const current = record.approval_status ?? "pending";

  if (!canManage) return null;

  const apply = async (action: Action) => {
    try {
      const res = await api.patch<{ data: RecordRow }>(`/clients/${clientId}/records/${config.slug}/${record.id}`, {
        approval_status: action.status,
        updated_at: concurrencyStamp(record.updated_at),
      });
      toast.success(`${config.label}: ${action.label.toLowerCase()} recorded.`);
      await queryClient.invalidateQueries({ queryKey: ["client", clientId, "records", config.slug] });
      onChanged?.(res.data);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        toast.error("This record was changed by someone else.", {
          action: { label: "Reload", onClick: () => queryClient.invalidateQueries({ queryKey: ["client", clientId, "records", config.slug] }) },
        });
      } else {
        toast.error(errorMessage(e));
      }
      throw e;
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {ACTIONS.filter((a) => a.status !== current && (a.status !== "pending" || current !== "pending")).map((a) => {
        const blocked = a.status === "approved" && needsAuth;
        const Icon = a.status === "approved" ? CheckCircle2 : a.status === "rejected" ? XCircle : MessageSquareWarning;
        return (
          <Button
            key={a.status}
            type="button"
            size="sm"
            variant={a.status === "approved" ? "default" : a.status === "rejected" ? "destructive" : "outline"}
            disabled={blocked}
            title={blocked ? "Record the sender's authorization before approving." : undefined}
            onClick={() => setPending(a)}
          >
            <Icon aria-hidden />
            {a.label}
          </Button>
        );
      })}
      {isSender ? (
        <Button type="button" size="sm" variant="outline" onClick={() => setAuthOpen(true)}>
          <FileSignature aria-hidden />
          Record authorization
        </Button>
      ) : null}
      {needsAuth ? <p className="w-full text-xs text-muted-foreground">Approval is unavailable until the sender&apos;s authorization is recorded.</p> : null}
      {config.slug === "case-studies" && current !== "approved" ? (
        <p className="w-full text-xs text-muted-foreground">External visibility can be set after approval.</p>
      ) : null}

      <ConfirmDialog
        open={!!pending}
        onOpenChange={(o) => !o && setPending(null)}
        title={`${pending?.label ?? ""}: ${config.title(record)}`}
        description={pending?.description}
        destructive={pending?.status === "rejected"}
        confirmLabel={pending?.label}
        onConfirm={async () => {
          if (pending) await apply(pending);
          setPending(null);
        }}
      />
      {isSender ? <SenderAuthorizationDialog open={authOpen} onOpenChange={setAuthOpen} clientId={clientId} sender={record} onRecorded={onChanged} /> : null}
    </div>
  );
}

type AuthValues = { authorized_by_name: string; authorized_by_email: string; statement: string };

export function SenderAuthorizationDialog({
  open,
  onOpenChange,
  clientId,
  sender,
  onRecorded,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  clientId: string;
  sender: RecordRow;
  onRecorded?: (r: RecordRow) => void;
}) {
  const queryClient = useQueryClient();
  const form = useForm<AuthValues>({ defaultValues: { authorized_by_name: "", authorized_by_email: "", statement: "" } });
  const { errors, isSubmitting } = form.formState;
  const auths = Array.isArray(sender.authorizations)
    ? (sender.authorizations as { id: string; authorized_by_name: string; source: string; confirmed_at?: string | null; revoked_at?: string | null }[])
    : [];

  const submit = form.handleSubmit(async (values) => {
    try {
      await api.post(`/clients/${clientId}/senders/${sender.id}/authorizations`, {
        authorized_by_name: values.authorized_by_name.trim(),
        authorized_by_email: values.authorized_by_email.trim() || null,
        statement: values.statement.trim(),
      });
      toast.success("Authorization recorded. The sender can now be approved.");
      await queryClient.invalidateQueries({ queryKey: ["client", clientId, "records", "senders"] });
      const fresh = await api.get<{ data: RecordRow }>(`/clients/${clientId}/records/senders/${sender.id}`);
      onRecorded?.(fresh.data);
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
          <DialogTitle>Record sender authorization</DialogTitle>
          <DialogDescription>
            Record written confirmation (received outside the form) that this person authorizes Revcadence to send outreach in their name.
          </DialogDescription>
        </DialogHeader>
        {auths.length ? (
          <div className="rounded-md border bg-secondary/50 p-3 text-sm">
            <p className="mb-1 font-medium">Existing authorizations</p>
            <ul className="space-y-1 text-muted-foreground">
              {auths.map((a) => (
                <li key={a.id}>
                  {a.authorized_by_name} · {a.source} · {formatDateTime(a.confirmed_at)}
                  {a.revoked_at ? " · revoked" : ""}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <form onSubmit={submit} noValidate>
          <FieldGroup>
            <Field data-invalid={!!errors.authorized_by_name || undefined}>
              <FieldLabel htmlFor="auth-name">Authorized by (name)</FieldLabel>
              <Input
                id="auth-name"
                aria-invalid={!!errors.authorized_by_name || undefined}
                aria-describedby={errors.authorized_by_name ? "auth-name-err" : undefined}
                {...form.register("authorized_by_name", { required: "Enter who gave the authorization.", maxLength: { value: 255, message: "Too long." } })}
              />
              {errors.authorized_by_name ? <FieldError id="auth-name-err">{errors.authorized_by_name.message}</FieldError> : null}
            </Field>
            <Field data-invalid={!!errors.authorized_by_email || undefined}>
              <FieldLabel htmlFor="auth-email">Email (optional)</FieldLabel>
              <Input
                id="auth-email"
                type="email"
                aria-invalid={!!errors.authorized_by_email || undefined}
                aria-describedby={errors.authorized_by_email ? "auth-email-err" : undefined}
                {...form.register("authorized_by_email", { pattern: { value: /^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: "Enter a valid email address." } })}
              />
              {errors.authorized_by_email ? <FieldError id="auth-email-err">{errors.authorized_by_email.message}</FieldError> : null}
            </Field>
            <Field data-invalid={!!errors.statement || undefined}>
              <FieldLabel htmlFor="auth-statement">Authorization statement</FieldLabel>
              <Textarea
                id="auth-statement"
                rows={4}
                placeholder="e.g. Confirmed by email on 3 Dec that Revcadence may send cold outreach using my name and title."
                aria-invalid={!!errors.statement || undefined}
                aria-describedby={errors.statement ? "auth-statement-err" : undefined}
                {...form.register("statement", { required: "Describe the authorization.", maxLength: { value: 2000, message: "Use at most 2000 characters." } })}
              />
              {errors.statement ? <FieldError id="auth-statement-err">{errors.statement.message}</FieldError> : null}
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Spinner /> : null}
              Record authorization
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function isApiConflict(e: unknown) {
  return e instanceof ApiError && e.status === 409;
}
