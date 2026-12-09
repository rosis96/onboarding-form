"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Search, ShieldCheck, ShieldOff, Users } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { ALL, DEPARTMENTS } from "@/components/dashboard/shared";
import { api, ApiError, errorMessage, type Paginated } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatRelative, humanize, initials } from "@/lib/format";
import { groupPermissions, usePermissions, useRoles, type TeamMember } from "./shared";

export function MembersTab() {
  const { can } = useAuth();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [role, setRole] = useState(ALL);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const roles = useRoles();

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const params = { search: debounced, role: role === ALL ? undefined : role, page, per_page: 50 };
  const query = useQuery({
    queryKey: ["team", "members", params],
    queryFn: () => api.get<Paginated<TeamMember>>("/team", params),
    placeholderData: keepPreviousData,
  });

  const columns: DataTableColumn<TeamMember>[] = [
    {
      id: "name",
      header: "Member",
      enableHiding: false,
      cell: ({ row }) => (
        <div className="flex min-w-48 items-center gap-3">
          <Avatar className="size-8">
            <AvatarFallback className="text-xs">{initials(row.original.name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate font-medium">{row.original.name}</p>
            <p className="truncate text-xs text-muted-foreground">{row.original.email}</p>
          </div>
        </div>
      ),
    },
    {
      id: "roles",
      header: "Roles",
      meta: { label: "Roles" },
      cell: ({ row }) => (
        <div className="flex max-w-60 flex-wrap gap-1">
          {(row.original.roles ?? []).map((r) => (
            <Badge key={r.id} variant="outline" className="font-normal">
              {r.name}
            </Badge>
          ))}
          {row.original.direct_permissions?.length ? (
            <Badge variant="secondary" className="font-normal">
              +{row.original.direct_permissions.length} override{row.original.direct_permissions.length === 1 ? "" : "s"}
            </Badge>
          ) : null}
        </div>
      ),
    },
    { id: "department", header: "Department", meta: { label: "Department" }, cell: ({ row }) => humanize(row.original.department) },
    {
      id: "2fa",
      header: "2FA",
      meta: { label: "Two-factor" },
      cell: ({ row }) =>
        row.original.two_factor_enabled ? (
          <span className="inline-flex items-center gap-1 text-sm text-success">
            <ShieldCheck className="size-4" aria-hidden />
            On
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
            <ShieldOff className="size-4" aria-hidden />
            Off
          </span>
        ),
    },
    {
      id: "status",
      header: "Status",
      meta: { label: "Status" },
      cell: ({ row }) => <StatusBadge status={row.original.is_active ? "active" : "inactive"} />,
    },
    {
      id: "last_login",
      header: "Last login",
      meta: { label: "Last login" },
      cell: ({ row }) => <span className="text-sm whitespace-nowrap text-muted-foreground">{row.original.last_login_at ? formatRelative(row.original.last_login_at) : "Never"}</span>,
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      enableHiding: false,
      meta: { cellClassName: "text-right" },
      cell: ({ row }) => (
        <Button variant="ghost" size="sm" onClick={() => setEditing(row.original)} aria-label={`Edit ${row.original.name}`}>
          <Pencil aria-hidden />
          Edit
        </Button>
      ),
    },
  ];

  return (
    <>
      {query.isError ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={query.data?.data ?? []}
          getRowId={(u) => u.id}
          isLoading={query.isLoading}
          page={query.data?.meta.current_page ?? page}
          lastPage={query.data?.meta.last_page ?? 1}
          total={query.data?.meta.total}
          onPageChange={setPage}
          caption="Team members"
          toolbar={
            <>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  type="search"
                  aria-label="Search team"
                  placeholder="Search name or email…"
                  className="h-8 pl-8"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <Select
                value={role}
                onValueChange={(v) => {
                  setRole(v);
                  setPage(1);
                }}
              >
                <SelectTrigger size="sm" aria-label="Role" className="min-w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All roles</SelectItem>
                  {(roles.data ?? []).map((r) => (
                    <SelectItem key={r.id} value={r.key}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          }
          empty={<EmptyState icon={Users} title="No team members found" className="border-0" />}
        />
      )}
      {editing ? <EditMemberDialog key={editing.id} member={editing} canRoles={can("roles.manage")} onClose={() => setEditing(null)} /> : null}
    </>
  );
}

type Override = "inherit" | "grant" | "deny";

function EditMemberDialog({ member, canRoles, onClose }: { member: TeamMember; canRoles: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { user: me } = useAuth();
  const roles = useRoles();
  const perms = usePermissions(canRoles);
  const [jobTitle, setJobTitle] = useState(member.job_title ?? "");
  const [department, setDepartment] = useState(member.department ?? ALL);
  const [active, setActive] = useState(member.is_active);
  const [roleIds, setRoleIds] = useState<string[]>((member.roles ?? []).map((r) => r.id));
  const [overrides, setOverrides] = useState<Record<string, Override>>(() =>
    Object.fromEntries((member.direct_permissions ?? []).map((p) => [p.key, p.effect])),
  );
  const [showOverrides, setShowOverrides] = useState((member.direct_permissions ?? []).length > 0);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSelf = me?.id === member.id;

  const save = async () => {
    setSaving(true);
    setError(null);
    const body: Record<string, unknown> = {
      job_title: jobTitle.trim() || null,
      department: department === ALL ? null : department,
      is_active: active,
    };
    if (canRoles) {
      body.role_ids = roleIds;
      body.permissions = Object.entries(overrides)
        .filter(([, e]) => e !== "inherit")
        .map(([key, effect]) => ({ key, effect }));
    }
    try {
      await api.patch(`/team/${member.id}`, body);
      toast.success(`${member.name} updated.`);
      queryClient.invalidateQueries({ queryKey: ["team"] });
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? (Object.values(e.errors)[0]?.[0] ?? e.message) : errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const submit = () => {
    if (member.is_active && !active) setConfirmDeactivate(true);
    else void save();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit {member.name}</DialogTitle>
          <DialogDescription>{member.email}</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="m-title">Job title</FieldLabel>
              <Input id="m-title" value={jobTitle} maxLength={255} onChange={(e) => setJobTitle(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="m-dept">Department</FieldLabel>
              <Select value={department} onValueChange={setDepartment}>
                <SelectTrigger id="m-dept" className="w-full">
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
          </div>
          <Field orientation="horizontal">
            <Switch id="m-active" checked={active} onCheckedChange={setActive} disabled={isSelf} aria-describedby="m-active-hint" />
            <div>
              <FieldLabel htmlFor="m-active" className="font-normal">
                Active
              </FieldLabel>
              <FieldDescription id="m-active-hint" className="text-xs">
                {isSelf ? "You cannot deactivate your own account." : "Deactivated members are signed out and cannot sign in."}
              </FieldDescription>
            </div>
          </Field>

          <FieldSet>
            <FieldLegend variant="label">Roles</FieldLegend>
            {!canRoles ? <FieldDescription>You need the “Manage roles and permissions” permission to change roles.</FieldDescription> : null}
            <div className="grid gap-2 sm:grid-cols-2">
              {(roles.data ?? []).map((r) => (
                <div key={r.id} className="flex items-start gap-2">
                  <Checkbox
                    id={`role-${r.id}`}
                    disabled={!canRoles}
                    checked={roleIds.includes(r.id)}
                    onCheckedChange={(v) => setRoleIds((prev) => (v ? [...prev, r.id] : prev.filter((x) => x !== r.id)))}
                  />
                  <Label htmlFor={`role-${r.id}`} className="flex-col items-start gap-0 font-normal">
                    <span>{r.name}</span>
                    {r.description ? <span className="text-xs text-muted-foreground">{r.description}</span> : null}
                  </Label>
                </div>
              ))}
            </div>
            {canRoles && roleIds.length === 0 ? <p className="text-xs text-destructive">Select at least one role.</p> : null}
          </FieldSet>

          {canRoles ? (
            <FieldSet>
              <div className="flex items-center justify-between gap-2">
                <FieldLegend variant="label">Permission overrides</FieldLegend>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowOverrides((v) => !v)} aria-expanded={showOverrides}>
                  {showOverrides ? "Hide" : "Show"}
                </Button>
              </div>
              <FieldDescription>Grant or deny individual permissions on top of this member&apos;s roles.</FieldDescription>
              {showOverrides ? (
                perms.isError ? (
                  <QueryError error={perms.error} onRetry={() => perms.refetch()} />
                ) : !perms.data ? (
                  <Spinner />
                ) : (
                  <div className="space-y-4">
                    {groupPermissions(perms.data).map(([group, list]) => (
                      <div key={group}>
                        <h4 className="mb-1.5 text-xs font-medium text-muted-foreground">{humanize(group)}</h4>
                        <ul className="divide-y rounded-md border">
                          {list.map((p) => (
                            <li key={p.key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
                              <span className="text-sm">
                                {p.name} <code className="text-xs text-muted-foreground">{p.key}</code>
                              </span>
                              <Select value={overrides[p.key] ?? "inherit"} onValueChange={(v) => setOverrides((o) => ({ ...o, [p.key]: v as Override }))}>
                                <SelectTrigger size="sm" className="w-28" aria-label={`Override for ${p.name}`}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="inherit">From roles</SelectItem>
                                  <SelectItem value="grant">Grant</SelectItem>
                                  <SelectItem value="deny">Deny</SelectItem>
                                </SelectContent>
                              </Select>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )
              ) : null}
            </FieldSet>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving || (canRoles && roleIds.length === 0)}>
            {saving ? <Spinner /> : null}
            Save changes
          </Button>
        </DialogFooter>
        <ConfirmDialog
          open={confirmDeactivate}
          onOpenChange={setConfirmDeactivate}
          title={`Deactivate ${member.name}?`}
          description="They will be signed out of every session immediately and will not be able to sign in until reactivated."
          destructive
          confirmLabel="Deactivate"
          onConfirm={save}
        />
      </DialogContent>
    </Dialog>
  );
}
