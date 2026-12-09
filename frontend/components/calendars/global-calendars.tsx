"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CalendarDays } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, type Paginated } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime, humanize } from "@/lib/format";
import { CALENDAR_PROVIDERS, CALENDAR_STATUSES, type CalendarConnection, type ProviderAvailability } from "./types";

const ALL = "__all__";

export function GlobalCalendars() {
  const { can } = useAuth();
  const allowed = can("calendars.view");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [status, setStatus] = useState("");
  const [provider, setProvider] = useState("");
  const params = { page, per_page: perPage, status: status || undefined, provider: provider || undefined };
  const query = useQuery({
    queryKey: ["calendars-global", params],
    queryFn: () => api.get<Paginated<CalendarConnection, { providers: ProviderAvailability[] }>>("/calendars", params),
    placeholderData: keepPreviousData,
    enabled: allowed,
  });

  if (!allowed) return <EmptyState title="Access restricted" description="You need the calendars.view permission to see calendar integrations." />;
  if (query.error) return <QueryError error={query.error} onRetry={() => query.refetch()} />;

  const providers = query.data?.meta.providers ?? [];
  const providerOptions = providers.length ? providers.map((p) => ({ value: p.key, label: p.label })) : CALENDAR_PROVIDERS;
  const unconfigured = providers.filter((p) => p.key !== "manual" && !p.configured);

  const columns: DataTableColumn<CalendarConnection>[] = [
    {
      id: "client",
      header: "Client",
      meta: { label: "Client" },
      cell: ({ row }) =>
        row.original.client ? (
          <Link href={`/admin/clients/${row.original.client.id}/calendars`} className="font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            {row.original.client.company_name}
          </Link>
        ) : (
          "—"
        ),
    },
    {
      id: "name",
      header: "Calendar",
      meta: { label: "Calendar" },
      cell: ({ row }) => (
        <div>
          <div>{row.original.display_name || row.original.provider_label}</div>
          <div className="text-xs text-muted-foreground">
            {row.original.provider_label}
            {row.original.account_email ? ` · ${row.original.account_email}` : ""}
          </div>
        </div>
      ),
    },
    { id: "status", header: "Status", meta: { label: "Status" }, cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { id: "verified", header: "Verified", meta: { label: "Verified" }, cell: ({ row }) => (row.original.is_verified ? "Yes" : "No") },
    { id: "method", header: "Method", meta: { label: "Method" }, cell: ({ row }) => humanize(row.original.connection_method) },
    { id: "last_tested_at", header: "Last tested", meta: { label: "Last tested" }, cell: ({ row }) => formatDateTime(row.original.last_tested_at) },
    {
      id: "last_error",
      header: "Last error",
      meta: { label: "Last error" },
      cell: ({ row }) => (row.original.last_error ? <span className="line-clamp-2 max-w-xs text-destructive">{row.original.last_error}</span> : "—"),
    },
  ];
  const meta = query.data?.meta;

  return (
    <div className="space-y-4">
      {unconfigured.length ? (
        <p className="rounded-md border bg-secondary/50 p-3 text-sm text-muted-foreground">
          Not configured: {unconfigured.map((p) => p.label).join(", ")}. Connections for these providers cannot use OAuth until credentials are added in Settings → Integrations.
        </p>
      ) : null}
      <DataTable
        columns={columns}
        data={query.data?.data ?? []}
        getRowId={(r) => r.id}
        isLoading={query.isLoading}
        page={meta?.current_page ?? page}
        lastPage={meta?.last_page ?? 1}
        total={meta?.total}
        perPage={perPage}
        onPageChange={setPage}
        onPerPageChange={(n) => {
          setPerPage(n);
          setPage(1);
        }}
        caption="Calendar connections across clients"
        toolbar={
          <>
            <Select
              value={status || ALL}
              onValueChange={(v) => {
                setStatus(v === ALL ? "" : v);
                setPage(1);
              }}
            >
              <SelectTrigger size="sm" className="w-auto min-w-36" aria-label="Filter by status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All statuses</SelectItem>
                {CALENDAR_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {humanize(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={provider || ALL}
              onValueChange={(v) => {
                setProvider(v === ALL ? "" : v);
                setPage(1);
              }}
            >
              <SelectTrigger size="sm" className="w-auto min-w-36" aria-label="Filter by provider">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All providers</SelectItem>
                {providerOptions.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        }
        empty={
          <EmptyState
            icon={CalendarDays}
            className="border-0"
            title={status || provider ? "No matching calendars" : "No calendars connected yet"}
            description="Calendars are connected from each client's Calendars tab or by the client in their form."
          />
        }
      />
    </div>
  );
}
