"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArchiveRestore, ArrowDownUp, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable, type DataTableColumn, type SortState } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError } from "@/components/app/query-state";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { api, errorMessage, type Paginated } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ApprovalBadge } from "./approval";
import { entity as getEntity, updatedColumn } from "./entities";
import { OverriddenMarker, SourceBadge } from "./record-meta";
import { RecordSheet, type SheetState } from "./record-sheet";
import { ReorderList } from "./reorder-list";
import { SingletonForm } from "./singleton-form";
import type { EntityConfig, FilterSpec, RecordRow } from "./types";
import { useRelationOptions } from "./use-relation-options";

const ALL = "__all__";

export function useAreaPermissions(area: string) {
  const { can } = useAuth();
  const canManage = can(`${area}.manage`);
  return { canView: canManage || can(`${area}.view`), canManage };
}

export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

/** Generic, config-driven manager for /clients/{id}/records/{entity}. */
export function RecordManager({ entity, clientId, heading, description }: { entity: string; clientId: string; heading?: string; description?: string }) {
  const config = getEntity(entity);
  const { canView, canManage } = useAreaPermissions(config.area);

  if (!canView) {
    return (
      <Section title={heading ?? config.plural} description={description}>
        <EmptyState title="Access restricted" description={`You do not have permission to view ${config.plural.toLowerCase()}.`} />
      </Section>
    );
  }
  if (config.singleton) {
    return (
      <Section title={heading ?? config.plural} description={description}>
        <SingletonForm config={config} clientId={clientId} canManage={canManage} />
      </Section>
    );
  }
  return <RecordTable config={config} clientId={clientId} canManage={canManage} heading={heading} description={description} />;
}

export function Section({ title, description, actions, children }: { title: string; description?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-4" aria-label={title}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-0.5">
          <h2 className="text-base font-medium">{title}</h2>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

function RecordTable({ config, clientId, canManage, heading, description }: { config: EntityConfig; clientId: string; canManage: boolean; heading?: string; description?: string }) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<SortState>(null);
  const [trashed, setTrashed] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [toDelete, setToDelete] = useState<RecordRow | null>(null);

  const params = {
    page,
    per_page: perPage,
    search: search || undefined,
    sort: sort?.sort,
    direction: sort?.direction,
    trashed: trashed || undefined,
    ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
  };
  const query = useQuery({
    queryKey: ["client", clientId, "records", config.slug, params],
    queryFn: () => api.get<Paginated<RecordRow>>(`/clients/${clientId}/records/${config.slug}`, params),
    placeholderData: keepPreviousData,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["client", clientId, "records", config.slug] });

  const remove = async (row: RecordRow) => {
    try {
      await api.delete(`/clients/${clientId}/records/${config.slug}/${row.id}`);
      toast.success(`${config.label} deleted. You can restore it from "Show deleted".`);
      await invalidate();
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };
  const restore = async (row: RecordRow) => {
    try {
      await api.post(`/clients/${clientId}/records/${config.slug}/${row.id}/restore`);
      toast.success(`${config.label} restored.`);
      await invalidate();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const columns: DataTableColumn<RecordRow>[] = [
    ...config.columns.map(
      (c): DataTableColumn<RecordRow> => ({
        id: c.key,
        header: c.label,
        meta: { sortKey: c.sortKey && config.sorts?.includes(c.sortKey) ? c.sortKey : undefined, label: c.label, cellClassName: c.className },
        cell: ({ row }) => (c.render ? c.render(row.original) : <span>{row.original[c.key] == null || row.original[c.key] === "" ? "—" : String(row.original[c.key])}</span>),
      }),
    ),
  ];
  if (config.approval) {
    columns.push({
      id: "approval_status",
      header: "Approval",
      meta: { sortKey: config.sorts?.includes("approval_status") ? "approval_status" : undefined, label: "Approval" },
      cell: ({ row }) => <ApprovalBadge status={row.original.approval_status} />,
    });
  }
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
    {
      id: "updated_at",
      header: "Updated",
      meta: { label: "Updated", sortKey: undefined },
      cell: ({ row }) => updatedColumn().render!(row.original),
    },
    {
      id: "_actions",
      header: () => <span className="sr-only">Actions</span>,
      enableHiding: false,
      meta: { cellClassName: "w-12 text-right" },
      cell: ({ row }) => (
        <div onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${config.title(row.original)}`}>
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setSheet({ mode: "edit", record: row.original })}>
                <Pencil aria-hidden />
                {canManage && !trashed ? "Edit" : "View"}
              </DropdownMenuItem>
              {canManage && !trashed ? (
                <DropdownMenuItem variant="destructive" onSelect={() => setToDelete(row.original)}>
                  <Trash2 aria-hidden />
                  Delete
                </DropdownMenuItem>
              ) : null}
              {canManage && trashed ? (
                <DropdownMenuItem onSelect={() => restore(row.original)}>
                  <ArchiveRestore aria-hidden />
                  Restore
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  );

  const filtered = !!search || Object.values(filters).some(Boolean);
  const meta = query.data?.meta;

  return (
    <Section
      title={heading ?? config.plural}
      description={description ?? config.description}
      actions={
        <>
          {config.orderable && canManage && !reordering ? (
            <Button variant="outline" size="sm" onClick={() => setReordering(true)}>
              <ArrowDownUp aria-hidden />
              Reorder
            </Button>
          ) : null}
          {canManage ? (
            <Button size="sm" onClick={() => setSheet({ mode: "create" })}>
              <Plus aria-hidden />
              Add {config.label.toLowerCase()}
            </Button>
          ) : null}
        </>
      }
    >
      {reordering ? (
        <ReorderList config={config} clientId={clientId} onDone={() => setReordering(false)} />
      ) : query.error ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : (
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
          sort={sort}
          onSortChange={(s) => {
            setSort(s);
            setPage(1);
          }}
          onRowClick={(r) => setSheet({ mode: "edit", record: r })}
          caption={config.plural}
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
              {(config.filters ?? []).map((f) => (
                <FilterSelect
                  key={f.key}
                  filter={f}
                  clientId={clientId}
                  value={filters[f.key] ?? ""}
                  onChange={(v) => {
                    setFilters((prev) => ({ ...prev, [f.key]: v }));
                    setPage(1);
                  }}
                />
              ))}
              {config.restorable ? (
                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Switch
                    checked={trashed}
                    onCheckedChange={(v) => {
                      setTrashed(v);
                      setPage(1);
                    }}
                    aria-label="Show deleted records"
                  />
                  Show deleted
                </label>
              ) : null}
            </>
          }
          empty={
            <EmptyState
              title={trashed ? "No deleted records" : filtered ? "No matching records" : `No ${config.plural.toLowerCase()} yet`}
              description={
                trashed
                  ? "Deleted records appear here and can be restored."
                  : filtered
                    ? "Try a different search or clear the filters."
                    : canManage
                      ? `Add the first ${config.label.toLowerCase()}, or wait for the client to submit their form.`
                      : "Nothing has been added yet."
              }
              className="border-0"
            />
          }
        />
      )}

      <RecordSheet config={config} clientId={clientId} state={sheet} onStateChange={setSheet} canManage={canManage} />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Delete ${config.label.toLowerCase()}?`}
        description={toDelete ? `"${config.title(toDelete)}" will be moved to deleted records. You can restore it later.` : undefined}
        destructive
        confirmLabel="Delete"
        onConfirm={async () => {
          if (toDelete) await remove(toDelete);
          setToDelete(null);
        }}
      />
    </Section>
  );
}

function FilterSelect({ filter, clientId, value, onChange }: { filter: FilterSpec; clientId: string; value: string; onChange: (v: string) => void }) {
  const relation = useRelationOptions(filter.relation ? clientId : undefined, filter.relation);
  const options = filter.options ?? relation.options;
  return (
    <Select value={value || ALL} onValueChange={(v) => onChange(v === ALL ? "" : v)}>
      <SelectTrigger size="sm" className="w-auto min-w-36" aria-label={`Filter by ${filter.label.toLowerCase()}`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All {filter.label.toLowerCase()}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
