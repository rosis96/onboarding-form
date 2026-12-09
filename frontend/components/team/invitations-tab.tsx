"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { MailPlus, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { api, applyFieldErrors, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime, formatRelative } from "@/lib/format";
import { useRoles, type Invitation } from "./shared";

const key = ["team", "invitations"];

export function InvitationsTab() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: key,
    queryFn: async () => (await api.get<{ data: Invitation[] }>("/team/invitations")).data,
  });

  const revoke = async (inv: Invitation) => {
    try {
      await api.delete(`/team/invitations/${inv.id}`);
      toast.success(`Invitation to ${inv.email} revoked.`);
      queryClient.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Pending invitations expire after 7 days.</p>
        <InviteDialog />
      </div>
      {query.isError ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : !query.data ? (
        <SkeletonRows rows={3} />
      ) : query.data.length === 0 ? (
        <EmptyState icon={Send} title="No pending invitations" description="Invite a teammate to give them access to the workspace." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <caption className="sr-only">Pending invitations</caption>
            <TableHeader className="bg-secondary/60">
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Invited by</TableHead>
                <TableHead>Sent</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.data.map((inv) => (
                <TableRow key={inv.id}>
                  <TableCell>
                    <p className="font-medium">{inv.email}</p>
                    {inv.name ? <p className="text-xs text-muted-foreground">{inv.name}</p> : null}
                  </TableCell>
                  <TableCell>{inv.role ?? "—"}</TableCell>
                  <TableCell>{inv.invited_by ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{formatRelative(inv.created_at)}</TableCell>
                  <TableCell className="text-muted-foreground">{formatDateTime(inv.expires_at)}</TableCell>
                  <TableCell className="text-right">
                    <ConfirmDialog
                      title={`Revoke the invitation to ${inv.email}?`}
                      description="The invitation link stops working immediately."
                      destructive
                      confirmLabel="Revoke"
                      onConfirm={() => revoke(inv)}
                      trigger={
                        <Button variant="ghost" size="sm">
                          <X aria-hidden />
                          Revoke
                        </Button>
                      }
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

const schema = z.object({
  email: z.email("Enter a valid email address.").max(254),
  name: z.string().trim().max(255),
  role_id: z.string().min(1, "Choose a role."),
});
type Values = z.infer<typeof schema>;

function InviteDialog() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const roles = useRoles();
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: "", name: "", role_id: "" } });
  const { errors } = form.formState;
  const [formError, setFormError] = useState<string | null>(null);

  const onSubmit = form.handleSubmit(async (v) => {
    setFormError(null);
    try {
      await api.post("/team/invitations", { email: v.email, name: v.name || null, role_id: v.role_id });
      toast.success(`Invitation sent to ${v.email}.`);
      queryClient.invalidateQueries({ queryKey: key });
      form.reset();
      setOpen(false);
    } catch (e) {
      if (!applyFieldErrors(e, form.setError)) setFormError(errorMessage(e));
    }
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          form.reset();
          setFormError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <MailPlus aria-hidden />
          Invite member
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite a team member</DialogTitle>
          <DialogDescription>They receive an email with a link to set their password.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate id="invite-form">
          <FieldGroup>
            <Field data-invalid={!!errors.email}>
              <FieldLabel htmlFor="inv-email">Email</FieldLabel>
              <Input id="inv-email" type="email" autoComplete="off" aria-invalid={!!errors.email} {...form.register("email")} />
              <FieldError errors={[errors.email]} />
            </Field>
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="inv-name">Name (optional)</FieldLabel>
              <Input id="inv-name" autoComplete="off" aria-invalid={!!errors.name} {...form.register("name")} />
              <FieldError errors={[errors.name]} />
            </Field>
            <Field data-invalid={!!errors.role_id}>
              <FieldLabel htmlFor="inv-role">Role</FieldLabel>
              <Controller
                control={form.control}
                name="role_id"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="inv-role" className="w-full" aria-invalid={!!errors.role_id}>
                      <SelectValue placeholder={roles.isLoading ? "Loading roles…" : "Choose a role"} />
                    </SelectTrigger>
                    <SelectContent>
                      {(roles.data ?? [])
                        .filter((r) => r.key !== "super_admin" || user?.is_super_admin)
                        .map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {r.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldError errors={[errors.role_id]} />
            </Field>
            {formError ? (
              <p role="alert" className="text-sm text-destructive">
                {formError}
              </p>
            ) : null}
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form="invite-form" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? <Spinner /> : null}
            Send invitation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
