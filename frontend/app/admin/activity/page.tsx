"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Activity, Download, Lock, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type DataTableColumn } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { QueryError } from "@/components/app/query-state";
import { ALL, fromSelect, useTeamDirectory } from "@/components/dashboard/shared";
import { api, buildQuery, type Paginated } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime, humanize } from "@/lib/format";
import type { ClientSummary } from "@/lib/types";

type LogRow = {
  id: number;
  actor_type: string;
  actor_id: string | null;
  actor_label: string | null;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  client_id: string | null;
  client_name: string | null;
  ip_address: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

const ACTION_GROUPS = ["access_link", "account", "auth", "blocklist", "calendar", "clarification", "client", "export", "file", "form", "form_template", "integration", "readiness", "sender", "settings", "submission", "suppression", "team"];

export default function ActivityPage() {
  const { can, user } = useAuth();
  const allowed = can("audit.view");
  const directory = useTeamDirectory(allowed);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [actorType, setActorType] = useState(ALL);
  const [actorId, setActorId] = useState(ALL);
  const [action, setAction] = useState(ALL);
  const [clientId, setClientId] = useState(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(50);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const clients = useQuery({
    queryKey: ["clients", { per_page: 100, sort: "company_name", archived: "with", picker: true }],
    queryFn: async () => (await api.get<Paginated<ClientSummary>>("/clients", { per_page: 100, sort: "company_name", direction: "asc", archived: "with" })).data,
    enabled: allowed,
    staleTime: 60_000,
  });

  const filters = {
    search: debounced,
    actor_type: fromSelect(actorType),
    actor_id: fromSelect(actorId),
    action: fromSelect(action),
    client_id: fromSelect(clientId),
    from,
    to,
  };
  const query = useQuery({
    queryKey: ["activity", { ...filters, page, perPage }],
    queryFn: () => api.get<Paginated<LogRow>>("/activity", { ...filters, page, per_page: perPage }),
    placeholderData: keepPreviousData,
    enabled: allowed,
  });

  const reset = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPage(1);
  };

  const exportCsv = () => {
    const a = document.createElement("a");
    a.href = `/api/v1/activity/export${buildQuery(filters)}`;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  if (user && !allowed) {
    return (
      <div>
        <PageHeader title="Activity log" />
        <EmptyState icon={Lock} title="Access restricted" description="You need the “View audit logs” permission." />
      </div>
    );
  }

  const columns: DataTableColumn<LogRow>[] = [
    {
      id: "time",
      header: "Time",
      meta: { label: "Time" },
      cell: ({ row }) => <time dateTime={row.original.created_at} className="whitespace-nowrap text-sm">{formatDateTime(row.original.created_at)}</time>,
    },
    {
      id: "actor",
      header: "Actor",
      meta: { label: "Actor" },
      cell: ({ row }) => (
        <div className="max-w-48 text-sm">
          <p className="truncate">{row.original.actor_label || "—"}</p>
          <p className="text-xs text-muted-foreground">{humanize(row.original.actor_type)}</p>
        </div>
      ),
    },
    {
      id: "action",
      header: "Action",
      enableHiding: false,
      cell: ({ row }) => <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{row.original.action}</code>,
    },
    {
      id: "client",
      header: "Client",
      meta: { label: "Client" },
      cell: ({ row }) =>
        row.original.client_id ? (
          <Link href={`/admin/clients/${row.original.client_id}`} className="text-sm hover:underline">
            {row.original.client_name ?? "Client"}
          </Link>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: "resource",
      header: "Resource",
      meta: { label: "Resource" },
      cell: ({ row }) => <span className="text-sm text-muted-foreground">{row.original.resource_type ? humanize(row.original.resource_type) : "—"}</span>,
    },
    { id: "ip", header: "IP", meta: { label: "IP address" }, cell: ({ row }) => <span className="text-xs text-muted-foreground">{row.original.ip_address ?? "—"}</span> },
    {
      id: "details",
      header: "Details",
      meta: { label: "Details" },
      cell: ({ row }) =>
        row.original.metadata && Object.keys(row.original.metadata).length ? (
          <details className="max-w-72 text-xs">
            <summary className="cursor-pointer text-muted-foreground hover:text-foreground">View</summary>
            <pre className="mt-1 max-h-48 overflow-auto rounded bg-muted p-2 whitespace-pre-wrap">{JSON.stringify(row.original.metadata, null, 2)}</pre>
          </details>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
  ];

  const hasFilters = !!(search || from || to) || [actorType, actorId, action, clientId].some((v) => v !== ALL);

  return (
    <div>
      <PageHeader
        title="Activity log"
        description="An audit trail of sign-ins, client changes, submissions, exports and settings changes."
        actions={
          <Button variant="outline" onClick={exportCsv}>
            <Download aria-hidden />
            Export CSV
          </Button>
        }
      />
      {query.isError ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={query.data?.data ?? []}
          getRowId={(r) => String(r.id)}
          isLoading={query.isLoading || !user}
          page={query.data?.meta.current_page ?? page}
          lastPage={query.data?.meta.last_page ?? 1}
          total={query.data?.meta.total}
          perPage={perPage}
          onPageChange={setPage}
          onPerPageChange={reset(setPerPage)}
          caption="Activity log"
          toolbar={
            <div className="flex w-full flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-60">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <Input type="search" aria-label="Search actor or action" placeholder="Search actor or action…" className="h-8 pl-8" value={search} onChange={(e) => reset(setSearch)(e.target.value)} />
                </div>
                <Filter
                  label="Actor type"
                  value={actorType}
                  onChange={reset(setActorType)}
                  options={[
                    { value: ALL, label: "All actor types" },
                    { value: "user", label: "Team member" },
                    { value: "client", label: "Client" },
                    { value: "system", label: "System" },
                  ]}
                />
                <Filter
                  label="Team member"
                  value={actorId}
                  onChange={reset(setActorId)}
                  options={[{ value: ALL, label: "All team members" }, ...(directory.data ?? []).map((u) => ({ value: u.id, label: u.name }))]}
                />
                <Filter
                  label="Action"
                  value={action}
                  onChange={reset(setAction)}
                  options={[{ value: ALL, label: "All actions" }, ...ACTION_GROUPS.map((g) => ({ value: `${g}.`, label: `${humanize(g)} events` }))]}
                />
                <Filter
                  label="Client"
                  value={clientId}
                  onChange={reset(setClientId)}
                  options={[{ value: ALL, label: "All clients" }, ...(clients.data ?? []).map((c) => ({ value: c.id, label: c.company_name }))]}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Label htmlFor="act-from" className="text-xs font-normal text-muted-foreground">
                  From
                </Label>
                <Input id="act-from" type="date" className="h-8 w-36" value={from} max={to || undefined} onChange={(e) => reset(setFrom)(e.target.value)} />
                <Label htmlFor="act-to" className="text-xs font-normal text-muted-foreground">
                  To
                </Label>
                <Input id="act-to" type="date" className="h-8 w-36" value={to} min={from || undefined} onChange={(e) => reset(setTo)(e.target.value)} />
                {hasFilters ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSearch("");
                      setActorType(ALL);
                      setActorId(ALL);
                      setAction(ALL);
                      setClientId(ALL);
                      setFrom("");
                      setTo("");
                      setPage(1);
                    }}
                  >
                    Clear filters
                  </Button>
                ) : null}
              </div>
            </div>
          }
          empty={<EmptyState icon={Activity} title={hasFilters ? "No events match these filters" : "No activity recorded yet"} className="border-0" />}
        />
      )}
    </div>
  );
}

function Filter({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger size="sm" aria-label={label} className="min-w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
