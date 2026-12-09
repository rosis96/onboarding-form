"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError } from "@/components/app/query-state";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, type Paginated } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ApprovalBadge } from "./approval";
import { entity as getEntity, updatedColumn } from "./entities";
import { useDebounced } from "./record-manager";
import { OverriddenMarker, SourceBadge } from "./record-meta";
import type { RecordRow } from "./types";

const ALL = "__all__";

/** Cross-client listing (GET /records/{entity}) for the global module pages. */
export function GlobalRecordTable({ entity }: { entity: string }) {
  const config = getEntity(entity);
  const { can } = useAuth();
  const allowed = can(`${config.area}.view`);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const optionFilters = (config.filters ?? []).filter((f) => f.options);

  const params = { page, per_page: perPage, search: search || undefined, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) };
  const query = useQuery({
    queryKey: ["records-global", config.slug, params],
    queryFn: () => api.get<Paginated<RecordRow>>(`/records/${config.slug}`, params),
    placeholderData: keepPreviousData,
    enabled: allowed,
  });

  if (!allowed) return <EmptyState title="Access restricted" description={`You need the ${config.area}.view permission to see ${config.plural.toLowerCase()} across clients.`} />;

  const columns: DataTableColumn<RecordRow>[] = [
    {
      id: "client",
      header: "Client",
      meta: { label: "Client" },
      cell: ({ row }) =>
        row.original.client ? (
          <Link
            href={`/admin/clients/${row.original.client.id}/${config.tab}`}
            className="font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {row.original.client.company_name}
          </Link>
        ) : (
          "—"
        ),
    },
    ...config.columns.map(
      (c): DataTableColumn<RecordRow> => ({
        id: c.key,
        header: c.label,
        meta: { label: c.label },
        cell: ({ row }) => (c.render ? c.render(row.original) : <span>{row.original[c.key] == null || row.original[c.key] === "" ? "—" : String(row.original[c.key])}</span>),
      }),
    ),
  ];
  if (config.approval) columns.push({ id: "approval_status", header: "Approval", meta: { label: "Approval" }, cell: ({ row }) => <ApprovalBadge status={row.original.approval_status} /> });
  columns.push(
    {
      id: "source",
      header: "Source",
      meta: { label: "Source" },
      cell: ({ row }) => (
        <div className="flex flex-col items-start gap-1">
          <SourceBadge source={row.original.source} />
          <OverriddenMarker fields={row.original.overridden_fields} />
        </div>
      ),
    },
    { id: "updated_at", header: "Updated", meta: { label: "Updated" }, cell: ({ row }) => updatedColumn().render!(row.original) },
  );

  const meta = query.data?.meta;
  const filtered = !!search || Object.values(filters).some(Boolean);

  if (query.error) return <QueryError error={query.error} onRetry={() => query.refetch()} />;

  return (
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
      caption={`${config.plural} across clients`}
      toolbar={
        <>
          {config.search ? (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                placeholder={`Search ${config.plural.toLowerCase()}`}
                aria-label={`Search ${config.plural.toLowerCase()}`}
                className="pl-8"
              />
            </div>
          ) : null}
          {optionFilters.map((f) => (
            <Select
              key={f.key}
              value={filters[f.key] || ALL}
              onValueChange={(v) => {
                setFilters((p) => ({ ...p, [f.key]: v === ALL ? "" : v }));
                setPage(1);
              }}
            >
              <SelectTrigger size="sm" className="w-auto min-w-36" aria-label={`Filter by ${f.label.toLowerCase()}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All {f.label.toLowerCase()}</SelectItem>
                {f.options!.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}
        </>
      }
      empty={
        <EmptyState
          className="border-0"
          title={filtered ? "No matching records" : `No ${config.plural.toLowerCase()} yet`}
          description={filtered ? "Try a different search or clear the filters." : "Records appear here as clients submit their forms or your team adds them."}
        />
      }
    />
  );
}
