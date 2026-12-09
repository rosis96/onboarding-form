"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Lock, Pencil, Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonCards } from "@/components/app/query-state";
import { ALL, DEPARTMENTS } from "@/components/dashboard/shared";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { humanize } from "@/lib/format";
import { groupPermissions, rolesKey, usePermissions, useRoles, type RoleRow } from "./shared";

export function RolesTab() {
  const { can } = useAuth();
  const canManage = can("roles.manage");
  const roles = useRoles();
  const [editing, setEditing] = useState<RoleRow | "new" | null>(null);

  if (roles.isError) return <QueryError error={roles.error} onRetry={() => roles.refetch()} />;
  if (!roles.data) return <SkeletonCards count={4} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {canManage ? "Roles bundle permissions. Members can hold several roles." : "You can view roles. Changing them requires “Manage roles and permissions”."}
        </p>
        {canManage ? (
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            New role
          </Button>
        ) : null}
      </div>
      {roles.data.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="No roles defined" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {roles.data.map((r) => {
            const locked = r.key === "super_admin";
            return (
              <Card key={r.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <CardTitle className="flex items-center gap-2 text-sm font-medium">
                      {r.name}
                      {r.is_system ? (
                        <Badge variant="outline" className="font-normal">
                          System
                        </Badge>
                      ) : null}
                    </CardTitle>
                    <CardDescription className="line-clamp-2">{r.description || "No description."}</CardDescription>
                  </div>
                  {canManage ? (
                    locked ? (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="The Super Admin role always has every permission.">
                        <Lock className="size-3.5" aria-hidden />
                        Locked
                      </span>
                    ) : (
                      <Button variant="ghost" size="icon-sm" aria-label={`Edit ${r.name}`} onClick={() => setEditing(r)}>
                        <Pencil />
                      </Button>
                    )
                  ) : null}
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  {r.users_count} member{r.users_count === 1 ? "" : "s"} · {locked ? "All permissions" : `${r.permissions.length} permission${r.permissions.length === 1 ? "" : "s"}`}
                  {r.department ? ` · ${humanize(r.department)}` : ""}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      {editing ? <RoleDialog key={editing === "new" ? "new" : editing.id} role={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function RoleDialog({ role, onClose }: { role: RoleRow | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const perms = usePermissions();
  const [name, setName] = useState(role?.name ?? "");
  const [roleKey, setRoleKey] = useState("");
  const [description, setDescription] = useState(role?.description ?? "");
  const [department, setDepartment] = useState(role?.department ?? ALL);
  const [selected, setSelected] = useState<Set<string>>(new Set(role?.permissions ?? []));
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const toggle = (key: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  const save = async () => {
    setSaving(true);
    setErrors({});
    try {
      const permissions = [...selected];
      const res = role
        ? await api.patch<{ data: RoleRow[] }>(`/roles/${role.id}`, { name, description: description || null, permissions })
        : await api.post<{ data: RoleRow[] }>("/roles", { key: roleKey, name, description: description || null, department: department === ALL ? null : department, permissions });
      queryClient.setQueryData(rolesKey, res.data);
      queryClient.invalidateQueries({ queryKey: ["team"] });
      toast.success(role ? "Role updated." : "Role created.");
      onClose();
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.errors).length) {
        setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v[0] ?? ""])));
      } else {
        setErrors({ _: errorMessage(e) });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{role ? `Edit ${role.name}` : "New role"}</DialogTitle>
          <DialogDescription>Choose what members with this role can see and do.</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="role-name">Name</FieldLabel>
              <Input id="role-name" value={name} maxLength={255} aria-invalid={!!errors.name} onChange={(e) => setName(e.target.value)} />
              {errors.name ? <p className="text-xs text-destructive">{errors.name}</p> : null}
            </Field>
            {role ? null : (
              <Field data-invalid={!!errors.key}>
                <FieldLabel htmlFor="role-key">Key</FieldLabel>
                <Input
                  id="role-key"
                  value={roleKey}
                  placeholder="e.g. senior_copywriter"
                  aria-invalid={!!errors.key}
                  aria-describedby="role-key-hint"
                  onChange={(e) => setRoleKey(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))}
                />
                <FieldDescription id="role-key-hint" className="text-xs">
                  Lowercase letters, numbers and underscores. Cannot be changed later.
                </FieldDescription>
                {errors.key ? <p className="text-xs text-destructive">{errors.key}</p> : null}
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="role-desc">Description</FieldLabel>
              <Input id="role-desc" value={description} maxLength={255} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            {role ? null : (
              <Field>
                <FieldLabel htmlFor="role-dept">Department</FieldLabel>
                <Select value={department} onValueChange={setDepartment}>
                  <SelectTrigger id="role-dept" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>None</SelectItem>
                    {DEPARTMENTS.map((d) => (
                      <SelectItem key={d.value} value={d.value}>
                        {d.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">Permissions</h3>
              <span className="text-xs text-muted-foreground">{selected.size} selected</span>
            </div>
            {perms.isError ? (
              <QueryError error={perms.error} onRetry={() => perms.refetch()} />
            ) : !perms.data ? (
              <Spinner />
            ) : (
              groupPermissions(perms.data).map(([group, list]) => {
                const all = list.every((p) => selected.has(p.key));
                const some = list.some((p) => selected.has(p.key));
                return (
                  <fieldset key={group} className="rounded-md border">
                    <legend className="sr-only">{humanize(group)}</legend>
                    <div className="flex items-center gap-2 border-b bg-secondary/60 px-3 py-2">
                      <Checkbox
                        id={`grp-${group}`}
                        checked={all ? true : some ? "indeterminate" : false}
                        onCheckedChange={(v) => list.forEach((p) => toggle(p.key, !!v))}
                      />
                      <Label htmlFor={`grp-${group}`} className="text-xs font-medium">
                        {humanize(group)}
                      </Label>
                    </div>
                    <div className="grid gap-x-4 gap-y-1.5 p-3 sm:grid-cols-2">
                      {list.map((p) => (
                        <div key={p.key} className="flex items-start gap-2">
                          <Checkbox id={`perm-${p.key}`} checked={selected.has(p.key)} onCheckedChange={(v) => toggle(p.key, !!v)} />
                          <Label htmlFor={`perm-${p.key}`} className="flex-col items-start gap-0 font-normal">
                            <span className="text-sm">{p.name}</span>
                            <code className="text-xs text-muted-foreground">{p.key}</code>
                          </Label>
                        </div>
                      ))}
                    </div>
                  </fieldset>
                );
              })
            )}
          </div>
          {errors._ || errors.role || errors.permissions ? (
            <p role="alert" className="text-sm text-destructive">
              {errors._ || errors.role || errors.permissions}
            </p>
          ) : null}
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || !name.trim() || (!role && !roleKey)}>
            {saving ? <Spinner /> : null}
            {role ? "Save role" : "Create role"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
