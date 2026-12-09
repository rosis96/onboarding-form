"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError } from "@/components/app/query-state";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { api, errorMessage, type Envelope } from "@/lib/api";
import { humanize, initials } from "@/lib/format";
import { ASSIGNMENT_ROLES, type ClientDetail, type DirectoryUser } from "@/components/clients/types";

export const DIRECTORY_KEY = ["team", "directory"] as const;

export function useDirectory(enabled = true) {
  return useQuery({
    queryKey: DIRECTORY_KEY,
    queryFn: () => api.get<Envelope<DirectoryUser[]>>("/team/directory").then((r) => r.data),
    staleTime: 5 * 60_000,
    enabled,
  });
}

type Assignment = NonNullable<ClientDetail["assignments"]>[number];

export function AssignmentsCard({ client, onChanged }: { client: ClientDetail; onChanged: () => Promise<unknown> }) {
  const queryClient = useQueryClient();
  const directory = useDirectory();
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState<string>("account_manager");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Assignment | null>(null);
  const assignments = client.assignments ?? [];

  const after = async () => {
    await queryClient.invalidateQueries({ queryKey: ["client", client.id, "overview"] });
    await onChanged();
  };

  const add = async () => {
    if (!userId) return;
    setAdding(true);
    try {
      await api.put(`/clients/${client.id}/assignments`, { user_id: userId, role });
      toast.success("Team member assigned.");
      setUserId("");
      await after();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setAdding(false);
    }
  };

  const duplicate = assignments.some((a) => a.user?.id === userId && a.role === role);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-medium">Team assignments</CardTitle>
        <CardDescription>Assigned team members can see this client even without access to all clients.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {assignments.length === 0 ? (
          <EmptyState icon={Users} title="No one assigned yet" description="Assign team members and their role on this account." />
        ) : (
          <ul className="divide-y rounded-lg border">
            {assignments.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar className="size-8">
                    <AvatarFallback className="text-xs">{initials(a.user?.name)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{a.user?.name ?? "Removed user"}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {humanize(a.role)}
                      {a.user?.email ? ` · ${a.user.email}` : ""}
                    </p>
                  </div>
                </div>
                {a.user ? (
                  <Button size="icon-sm" variant="ghost" aria-label={`Remove ${a.user.name} as ${humanize(a.role)}`} onClick={() => setRemoving(a)}>
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {directory.isError ? (
          <QueryError error={directory.error} onRetry={() => directory.refetch()} title="Could not load the team directory" />
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field className="sm:flex-1">
              <FieldLabel htmlFor="assign-user">Team member</FieldLabel>
              <Select value={userId} onValueChange={setUserId} disabled={directory.isLoading}>
                <SelectTrigger id="assign-user" className="w-full">
                  <SelectValue placeholder={directory.isLoading ? "Loading…" : "Choose a team member"} />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {(directory.data ?? []).map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name} <span className="text-muted-foreground">· {u.email}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field className="sm:w-52">
              <FieldLabel htmlFor="assign-role">Role</FieldLabel>
              <Select value={role} onValueChange={setRole}>
                <SelectTrigger id="assign-role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ASSIGNMENT_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {humanize(r)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Button onClick={add} disabled={!userId || adding || duplicate} title={duplicate ? "Already assigned with this role" : undefined}>
              {adding ? <Spinner /> : <Plus aria-hidden />}
              Assign
            </Button>
          </div>
        )}
        {duplicate ? <p className="text-xs text-muted-foreground">This person already has that role on this client.</p> : null}
      </CardContent>

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove assignment?"
        description={
          removing
            ? `${removing.user?.name ?? "This user"} will no longer be assigned as ${humanize(removing.role)}. If they rely on the assignment to see this client, they will lose access.`
            : undefined
        }
        confirmLabel="Remove"
        destructive
        onConfirm={async () => {
          if (!removing?.user) return;
          try {
            await api.put(`/clients/${client.id}/assignments`, { user_id: removing.user.id, role: removing.role, remove: true });
            toast.success("Assignment removed.");
            await after();
          } catch (e) {
            toast.error(errorMessage(e));
            throw e;
          }
        }}
      />
    </Card>
  );
}
