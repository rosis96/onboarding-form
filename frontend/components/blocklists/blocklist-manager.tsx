"use client";

import { useState } from "react";
import type { RowSelectionState } from "@tanstack/react-table";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, Download, Lock, MoreHorizontal, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable, type DataTableColumn, type SortState } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonCards } from "@/components/app/query-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, buildQuery, errorMessage, type Paginated } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, formatDateTime, humanize } from "@/lib/format";
import { useDebounced } from "@/components/records/record-manager";
import { EntryDialog } from "./entry-dialog";
import { ImportHistory } from "./import-history";
import { ImportWizard } from "./import-wizard";
import { LeadCheck } from "./lead-check";
import { DEFAULT_CATEGORIES, ENTRY_TYPE_LABELS, ENTRY_TYPES, type BlocklistEntry, type BlocklistStats } from "./types";

const ALL = "__all__";

export function BlocklistManager({ clientId }: { clientId: string }) {
  const { can } = useAuth();
  const canManage = can("blocklists.manage");
  const canView = canManage || can("blocklists.view");
  const [importOpen, setImportOpen] = useState(false);
  const [entryDialog, setEntryDialog] = useState<{ entry: BlocklistEntry | null } | null>(null);

  const stats = useQuery({
    queryKey: ["client", clientId, "blocklist", "stats"],
    queryFn: () => api.get<{ data: BlocklistStats }>(`/clients/${clientId}/blocklist/stats`).then((r) => r.data),
    enabled: canView,
  });
  const categories = stats.data?.categories ?? DEFAULT_CATEGORIES;

  if (!canView) return <EmptyState title="Access restricted" description="You do not have permission to view this client's blocklist." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-0.5">
          <h2 className="text-base font-medium">Blocklist</h2>
          <p className="text-sm text-muted-foreground">
            Companies, domains, emails and LinkedIn profiles that must never be contacted for this client.
            {stats.data?.confirmed_by_client ? ` Confirmed by the client on ${formatDateTime(stats.data.confirmed_by_client)}.` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href={`/api/v1/clients/${clientId}/blocklist/export`} download>
              <Download aria-hidden />
              Export CSV
            </a>
          </Button>
          {canManage ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                <Upload aria-hidden />
                Import
              </Button>
              <Button size="sm" onClick={() => setEntryDialog({ entry: null })}>
                <Plus aria-hidden />
                Add entry
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {stats.isLoading ? (
        <SkeletonCards count={4} />
      ) : stats.error ? (
        <QueryError error={stats.error} onRetry={() => stats.refetch()} />
      ) : stats.data ? (
        <StatsCards stats={stats.data} clientId={clientId} />
      ) : null}

      <Tabs defaultValue="entries" className="gap-4">
        <TabsList>
          <TabsTrigger value="entries">Entries</TabsTrigger>
          <TabsTrigger value="imports">Import history</TabsTrigger>
          <TabsTrigger value="check">Lead-list check</TabsTrigger>
        </TabsList>
        <TabsContent value="entries">
          <EntriesTable clientId={clientId} categories={categories} canManage={canManage} onEdit={(entry) => setEntryDialog({ entry })} />
        </TabsContent>
        <TabsContent value="imports">
          <ImportHistory clientId={clientId} />
        </TabsContent>
        <TabsContent value="check">
          <LeadCheck clientId={clientId} />
        </TabsContent>
      </Tabs>

      <EntryDialog clientId={clientId} open={!!entryDialog} onOpenChange={(o) => !o && setEntryDialog(null)} entry={entryDialog?.entry ?? null} categories={categories} />
      <ImportWizard clientId={clientId} open={importOpen} onOpenChange={setImportOpen} categories={categories} />
    </div>
  );
}

function StatsCards({ stats, clientId }: { stats: BlocklistStats; clientId: string }) {
  const cats = Object.entries(stats.categories).filter(([k]) => (stats.by_category[k] ?? 0) > 0);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent>
            <p className="text-xs text-muted-foreground">Total entries</p>
            <p className="text-xl font-medium tabular-nums">{stats.total.toLocaleString()}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-muted-foreground">Protected opt-outs</p>
            <p className="text-xl font-medium tabular-nums">{stats.protected.toLocaleString()}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-muted-foreground">By type</p>
            <p className="text-sm">
              {Object.entries(stats.by_type).length
                ? Object.entries(stats.by_type)
                    .map(([t, n]) => `${ENTRY_TYPE_LABELS[t] ?? humanize(t)}: ${n}`)
                    .join(" · ")
                : "—"}
            </p>
          </CardContent>
        </Card>
      </div>
      {cats.length ? (
        <div className="rounded-lg border p-4">
          <p className="mb-3 text-sm font-medium">By category</p>
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {cats.map(([k, label]) => (
              <li key={k} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{label}</span>
                <span className="flex items-center gap-2">
                  <span className="font-medium tabular-nums">{(stats.by_category[k] ?? 0).toLocaleString()}</span>
                  <a
                    href={`/api/v1/clients/${clientId}/blocklist/export${buildQuery({ category: [k] })}`}
                    download
                    className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    aria-label={`Export ${label}`}
                  >
                    <Download className="size-3.5" aria-hidden />
                  </a>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function EntriesTable({
  clientId,
  categories,
  canManage,
  onEdit,
}: {
  clientId: string;
  categories: Record<string, string>;
  canManage: boolean;
  onEdit: (e: BlocklistEntry) => void;
}) {
  const queryClient = useQueryClient();
  const { can } = useAuth();
  const canSuppress = can("suppression.manage");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput);
  const [type, setType] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState<SortState>(null);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [toDelete, setToDelete] = useState<string[] | null>(null);

  const params = { page, per_page: perPage, search: search || undefined, entry_type: type || undefined, category: category || undefined, sort: sort?.sort, direction: sort?.direction };
  const query = useQuery({
    queryKey: ["client", clientId, "blocklist", "entries", params],
    queryFn: () => api.get<Paginated<BlocklistEntry>>(`/clients/${clientId}/blocklist`, params),
    placeholderData: keepPreviousData,
  });

  const bulkDelete = async (ids: string[]) => {
    try {
      const res = await api.post<{ data: { deleted: number; skipped_protected: number } }>(`/clients/${clientId}/blocklist/delete`, { ids, confirm: true });
      const { deleted, skipped_protected } = res.data;
      toast.success(`${deleted} entr${deleted === 1 ? "y" : "ies"} removed.${skipped_protected ? ` ${skipped_protected} protected opt-out record(s) were kept.` : ""}`);
      setSelection({});
      await queryClient.invalidateQueries({ queryKey: ["client", clientId, "blocklist"] });
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };

  const columns: DataTableColumn<BlocklistEntry>[] = [
    {
      id: "normalized_value",
      header: "Value",
      meta: { sortKey: "normalized_value", label: "Value" },
      cell: ({ row }) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-medium">
            <span className="truncate">{row.original.normalized_value}</span>
            {row.original.is_protected ? (
              <Badge variant="outline" className="gap-1 font-normal text-warning">
                <Lock className="size-3" aria-hidden />
                Protected
              </Badge>
            ) : null}
          </div>
          {row.original.original_value !== row.original.normalized_value ? <div className="truncate text-xs text-muted-foreground">{row.original.original_value}</div> : null}
        </div>
      ),
    },
    { id: "entry_type", header: "Type", meta: { sortKey: "entry_type", label: "Type" }, cell: ({ row }) => ENTRY_TYPE_LABELS[row.original.entry_type] ?? humanize(row.original.entry_type) },
    { id: "category", header: "Category", meta: { sortKey: "category", label: "Category" }, cell: ({ row }) => categories[row.original.category] ?? humanize(row.original.category) },
    { id: "source", header: "Source", meta: { label: "Source" }, cell: ({ row }) => humanize(row.original.source) },
    { id: "created_at", header: "Added", meta: { sortKey: "created_at", label: "Added" }, cell: ({ row }) => formatDate(row.original.created_at) },
    {
      id: "_actions",
      header: () => <span className="sr-only">Actions</span>,
      enableHiding: false,
      meta: { cellClassName: "w-12 text-right" },
      cell: ({ row }) =>
        canManage ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${row.original.normalized_value}`}>
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onEdit(row.original)}>
                <Pencil aria-hidden />
                {row.original.is_protected && !canSuppress ? "View" : "Edit"}
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" disabled={row.original.is_protected && !canSuppress} onSelect={() => setToDelete([row.original.id])}>
                <Trash2 aria-hidden />
                {row.original.is_protected && !canSuppress ? "Delete (needs suppression permission)" : "Delete"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null,
    },
  ];

  if (query.error) return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  const meta = query.data?.meta;
  const filtered = !!search || !!type || !!category;

  return (
    <>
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
        selectable={canManage}
        rowSelection={selection}
        onRowSelectionChange={setSelection}
        bulkActions={(ids) => (
          <Button size="sm" variant="destructive" onClick={() => setToDelete(ids)}>
            <Trash2 aria-hidden />
            Delete selected
          </Button>
        )}
        caption="Blocklist entries"
        toolbar={
          <>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                placeholder="Search values"
                aria-label="Search blocklist values"
                className="pl-8"
              />
            </div>
            <Select
              value={type || ALL}
              onValueChange={(v) => {
                setType(v === ALL ? "" : v);
                setPage(1);
              }}
            >
              <SelectTrigger size="sm" className="w-auto min-w-36" aria-label="Filter by type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All types</SelectItem>
                {ENTRY_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {ENTRY_TYPE_LABELS[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={category || ALL}
              onValueChange={(v) => {
                setCategory(v === ALL ? "" : v);
                setPage(1);
              }}
            >
              <SelectTrigger size="sm" className="w-auto min-w-40" aria-label="Filter by category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All categories</SelectItem>
                {Object.entries(categories).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        }
        empty={
          <EmptyState
            icon={Ban}
            className="border-0"
            title={filtered ? "No matching entries" : "The blocklist is empty"}
            description={filtered ? "Try a different search or clear the filters." : "Add entries, import a file, or wait for the client to submit their blocklist."}
          />
        }
      />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Remove ${toDelete?.length ?? 0} entr${toDelete?.length === 1 ? "y" : "ies"} from the blocklist?`}
        description={
          canSuppress
            ? "These companies or contacts could be contacted again. Protected opt-out records will also be removed."
            : "These companies or contacts could be contacted again. Protected opt-out records are kept; removing them requires the suppression permission."
        }
        destructive
        confirmLabel="Remove"
        onConfirm={async () => {
          if (toDelete) await bulkDelete(toDelete);
          setToDelete(null);
        }}
      />
    </>
  );
}
