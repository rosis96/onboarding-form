"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import type { RowSelectionState } from "@tanstack/react-table";
import { Archive, ArchiveRestore, Building2, Download, ExternalLink, Link2, MoreHorizontal, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable, type DataTableColumn, type SortState } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { QueryError } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { ALL, fromSelect, useTeamDirectory } from "@/components/dashboard/shared";
import { ExportBuilder } from "@/components/exports/export-builder";
import { api, errorMessage, type Paginated } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, formatRelative, humanize, initials } from "@/lib/format";
import { CLIENT_STATUSES, FORM_STATUSES, type AccessLink, type ClientSummary, type FormKind } from "@/lib/types";

type Filters = {
  status: string;
  onboarding_status: string;
  infrastructure_status: string;
  account_manager_id: string;
  industry: string;
  from: string;
  to: string;
  archived: "without" | "only" | "with";
  needs_attention: boolean;
};

const DEFAULT_FILTERS: Filters = {
  status: ALL,
  onboarding_status: ALL,
  infrastructure_status: ALL,
  account_manager_id: ALL,
  industry: "",
  from: "",
  to: "",
  archived: "without",
  needs_attention: false,
};

function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

export default function ClientsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { can } = useAuth();
  const directory = useTeamDirectory();

  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [sort, setSort] = useState<SortState>(null);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [archiveTarget, setArchiveTarget] = useState<ClientSummary | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<ClientSummary | null>(null);
  const [bulkArchiveOpen, setBulkArchiveOpen] = useState(false);
  const [bulkRestoreOpen, setBulkRestoreOpen] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);
  const [exportClients, setExportClients] = useState<{ id: string; company_name: string }[] | null>(null);
  const [revealed, setRevealed] = useState<{ kind: FormKind; url: string } | null>(null);
  const debouncedSearch = useDebounced(search.trim());
  const debouncedIndustry = useDebounced(filters.industry.trim());

  const resetPaging = () => {
    setPage(1);
    setSelection({});
  };
  const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]) => {
    setFilters((f) => ({ ...f, [key]: value }));
    resetPaging();
  };

  const params = {
    search: debouncedSearch,
    status: fromSelect(filters.status),
    onboarding_status: fromSelect(filters.onboarding_status),
    infrastructure_status: fromSelect(filters.infrastructure_status),
    account_manager_id: fromSelect(filters.account_manager_id),
    industry: debouncedIndustry,
    from: filters.from,
    to: filters.to,
    archived: filters.archived,
    needs_attention: filters.needs_attention ? true : undefined,
    sort: sort?.sort,
    direction: sort?.direction,
    page,
    per_page: perPage,
  };

  const query = useQuery({
    queryKey: ["clients", params],
    queryFn: () => api.get<Paginated<ClientSummary>>("/clients", params),
    placeholderData: keepPreviousData,
  });
  const rows = query.data?.data ?? [];
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["clients"] });

  const canArchive = can("clients.archive");
  const canLinks = can("clients.links.manage");
  const canExport = can("exports.create");

  const archiveOne = async (c: ClientSummary) => {
    try {
      await api.delete(`/clients/${c.id}`);
      toast.success(`${c.company_name} archived.`);
      invalidate();
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };
  const restoreOne = async (c: ClientSummary) => {
    try {
      await api.post(`/clients/${c.id}/restore`);
      toast.success(`${c.company_name} restored.`);
      invalidate();
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };

  const copyLink = async (c: ClientSummary, kind: FormKind) => {
    try {
      const links = (await api.get<{ data: AccessLink[] }>(`/clients/${c.id}/links`)).data;
      const link = links.find((l) => l.kind === kind && l.status === "active");
      if (!link) {
        toast.error(`${c.company_name} has no active ${kind} link. Create one from the client settings.`);
        return;
      }
      const url = (await api.post<{ data: { url: string } }>(`/clients/${c.id}/links/${link.id}/reveal`)).data.url;
      try {
        await navigator.clipboard.writeText(url);
        toast.success(`${humanize(kind)} link copied. This access was logged.`);
      } catch {
        // Clipboard can be blocked after an async request; show the URL for manual copying instead.
        setRevealed({ kind, url });
        toast.info("This access was logged.");
      }
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const selectedIds = Object.keys(selection).filter((k) => selection[k]);
  const selectedRows = rows.filter((r) => selectedIds.includes(r.id));
  const selectedActive = selectedRows.filter((r) => !r.deleted_at);
  const selectedArchived = selectedRows.filter((r) => r.deleted_at);

  const bulkArchive = async () => {
    try {
      const res = await api.post<{ data: { archived: number } }>("/clients/bulk-archive", { ids: selectedActive.map((r) => r.id) });
      const skipped = selectedActive.length - res.data.archived;
      toast.success(`${res.data.archived} client${res.data.archived === 1 ? "" : "s"} archived${skipped ? `, ${skipped} skipped (no permission)` : ""}.`);
      setSelection({});
      invalidate();
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };

  // There is no bulk-restore endpoint, so restore one by one with progress.
  const bulkRestore = async () => {
    const targets = selectedArchived;
    let ok = 0;
    const failed: string[] = [];
    setBulkProgress({ done: 0, total: targets.length });
    for (const c of targets) {
      try {
        await api.post(`/clients/${c.id}/restore`);
        ok++;
      } catch (e) {
        failed.push(`${c.company_name}: ${errorMessage(e)}`);
      }
      setBulkProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
    }
    setBulkProgress(null);
    if (ok) toast.success(`${ok} client${ok === 1 ? "" : "s"} restored.`);
    if (failed.length) toast.error(`Could not restore ${failed.length}: ${failed.slice(0, 3).join("; ")}`);
    setSelection({});
    invalidate();
  };

  const columns: DataTableColumn<ClientSummary>[] = [
    {
      id: "company_name",
      header: "Client",
      enableHiding: false,
      meta: { sortKey: "company_name", label: "Client" },
      cell: ({ row }) => {
        const c = row.original;
        return (
          <div className="flex min-w-44 items-center gap-3">
            <Avatar className="size-8 rounded-md">
              <AvatarFallback className="rounded-md text-xs">{initials(c.company_name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <Link href={`/admin/clients/${c.id}`} className="block truncate font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                {c.company_name}
              </Link>
              <p className="text-xs text-muted-foreground">
                {c.reference}
                {c.deleted_at ? " · Archived" : ""}
                {c.open_clarifications_count ? ` · ${c.open_clarifications_count} open clarification${c.open_clarifications_count === 1 ? "" : "s"}` : ""}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      id: "website",
      header: "Website",
      meta: { label: "Website" },
      cell: ({ row }) => {
        const w = row.original.website;
        if (!w) return <span className="text-muted-foreground">—</span>;
        const href = /^https?:\/\//i.test(w) ? w : `https://${w}`;
        return (
          <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-40 items-center gap-1 truncate text-sm hover:underline" onClick={(e) => e.stopPropagation()}>
            <span className="truncate">{w.replace(/^https?:\/\//i, "")}</span>
            <ExternalLink className="size-3 shrink-0" aria-hidden />
            <span className="sr-only">(opens in new tab)</span>
          </a>
        );
      },
    },
    {
      id: "primary_contact",
      header: "Primary contact",
      meta: { label: "Primary contact" },
      cell: ({ row }) =>
        row.original.primary_contact_name || row.original.primary_contact_email ? (
          <div className="max-w-48 text-sm">
            <p className="truncate">{row.original.primary_contact_name ?? "—"}</p>
            <p className="truncate text-xs text-muted-foreground">{row.original.primary_contact_email}</p>
          </div>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: "account_manager",
      header: "Account manager",
      meta: { label: "Account manager" },
      cell: ({ row }) => row.original.account_manager?.name ?? <span className="text-muted-foreground">Unassigned</span>,
    },
    {
      id: "onboarding_progress",
      header: "Onboarding",
      meta: { sortKey: "onboarding_progress", label: "Onboarding %" },
      cell: ({ row }) => <Percent value={row.original.onboarding_progress} label="Onboarding completion" />,
    },
    {
      id: "infrastructure_progress",
      header: "Infrastructure",
      meta: { sortKey: "infrastructure_progress", label: "Infrastructure %" },
      cell: ({ row }) => <Percent value={row.original.infrastructure_progress} label="Infrastructure completion" />,
    },
    {
      id: "status",
      header: "Status",
      meta: { sortKey: "status", label: "Status" },
      cell: ({ row }) => <StatusBadge status={row.original.deleted_at ? "archived" : row.original.status} />,
    },
    {
      id: "last_activity_at",
      header: "Last activity",
      meta: { sortKey: "last_activity_at", label: "Last activity" },
      cell: ({ row }) => <span className="text-sm whitespace-nowrap text-muted-foreground">{formatRelative(row.original.last_activity_at)}</span>,
    },
    {
      id: "created_at",
      header: "Created",
      meta: { sortKey: "created_at", label: "Created" },
      cell: ({ row }) => <span className="text-sm whitespace-nowrap text-muted-foreground">{formatDate(row.original.created_at)}</span>,
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      enableHiding: false,
      meta: { cellClassName: "text-right" },
      cell: ({ row }) => {
        const c = row.original;
        return (
          <div onClick={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${c.company_name}`}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="truncate">{c.company_name}</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => router.push(`/admin/clients/${c.id}`)}>
                  <ExternalLink aria-hidden />
                  Open workspace
                </DropdownMenuItem>
                {canLinks && !c.deleted_at ? (
                  <>
                    <DropdownMenuItem onSelect={() => copyLink(c, "onboarding")}>
                      <Link2 aria-hidden />
                      Copy onboarding link
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => copyLink(c, "infrastructure")}>
                      <Link2 aria-hidden />
                      Copy infrastructure link
                    </DropdownMenuItem>
                  </>
                ) : null}
                {canExport && !c.deleted_at ? (
                  <DropdownMenuItem onSelect={() => setExportClients([{ id: c.id, company_name: c.company_name }])}>
                    <Download aria-hidden />
                    Export data
                  </DropdownMenuItem>
                ) : null}
                {canArchive ? (
                  <>
                    <DropdownMenuSeparator />
                    {c.deleted_at ? (
                      <DropdownMenuItem onSelect={() => setRestoreTarget(c)}>
                        <ArchiveRestore aria-hidden />
                        Restore
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem variant="destructive" onSelect={() => setArchiveTarget(c)}>
                        <Archive aria-hidden />
                        Archive
                      </DropdownMenuItem>
                    )}
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  const hasFilters = search !== "" || JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS);

  const toolbar = (
    <div className="flex w-full flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Search clients"
            placeholder="Search name, website, contact…"
            className="h-8 pl-8"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              resetPaging();
            }}
          />
        </div>
        <FilterSelect
          label="Client status"
          value={filters.status}
          onChange={(v) => setFilter("status", v)}
          options={[{ value: ALL, label: "All statuses" }, ...CLIENT_STATUSES.filter((s) => s !== "archived").map((s) => ({ value: s, label: humanize(s) }))]}
        />
        <FilterSelect
          label="Onboarding form status"
          value={filters.onboarding_status}
          onChange={(v) => setFilter("onboarding_status", v)}
          options={[{ value: ALL, label: "Onboarding: any" }, ...FORM_STATUSES.map((s) => ({ value: s, label: `Onboarding: ${humanize(s).toLowerCase()}` }))]}
        />
        <FilterSelect
          label="Infrastructure form status"
          value={filters.infrastructure_status}
          onChange={(v) => setFilter("infrastructure_status", v)}
          options={[{ value: ALL, label: "Infrastructure: any" }, ...FORM_STATUSES.map((s) => ({ value: s, label: `Infrastructure: ${humanize(s).toLowerCase()}` }))]}
        />
        <FilterSelect
          label="Account manager"
          value={filters.account_manager_id}
          onChange={(v) => setFilter("account_manager_id", v)}
          options={[{ value: ALL, label: "All account managers" }, ...(directory.data ?? []).map((u) => ({ value: u.id, label: u.name }))]}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Industry" placeholder="Industry (exact)" className="h-8 w-full sm:w-40" value={filters.industry} onChange={(e) => setFilter("industry", e.target.value)} />
        <div className="flex items-center gap-1.5">
          <Label htmlFor="created-from" className="text-xs font-normal text-muted-foreground">
            Created from
          </Label>
          <Input id="created-from" type="date" className="h-8 w-36" value={filters.from} max={filters.to || undefined} onChange={(e) => setFilter("from", e.target.value)} />
          <Label htmlFor="created-to" className="text-xs font-normal text-muted-foreground">
            to
          </Label>
          <Input id="created-to" type="date" className="h-8 w-36" value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter("to", e.target.value)} />
        </div>
        <FilterSelect
          label="Archived clients"
          value={filters.archived}
          onChange={(v) => setFilter("archived", v as Filters["archived"])}
          options={[
            { value: "without", label: "Hide archived" },
            { value: "with", label: "Include archived" },
            { value: "only", label: "Archived only" },
          ]}
        />
        <div className="flex items-center gap-2">
          <Switch id="needs-attention" checked={filters.needs_attention} onCheckedChange={(v) => setFilter("needs_attention", v)} />
          <Label htmlFor="needs-attention" className="text-sm font-normal">
            Needs attention
          </Label>
        </div>
        {hasFilters ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              setFilters(DEFAULT_FILTERS);
              resetPaging();
            }}
          >
            Clear filters
          </Button>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="space-y-2">
      <PageHeader
        title="Clients"
        description="Every client you can access, with onboarding and infrastructure progress."
        actions={
          can("clients.create") ? (
            <Button asChild>
              <Link href="/admin/clients/new">
                <Plus aria-hidden />
                New client
              </Link>
            </Button>
          ) : null
        }
      />

      {query.isError ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          getRowId={(c) => c.id}
          isLoading={query.isLoading}
          page={query.data?.meta.current_page ?? page}
          lastPage={query.data?.meta.last_page ?? 1}
          total={query.data?.meta.total}
          perPage={perPage}
          onPageChange={(p) => {
            setPage(p);
            setSelection({});
          }}
          onPerPageChange={(n) => {
            setPerPage(n);
            resetPaging();
          }}
          sort={sort}
          onSortChange={(s) => {
            setSort(s);
            resetPaging();
          }}
          selectable={canArchive || canExport}
          rowSelection={selection}
          onRowSelectionChange={setSelection}
          onRowClick={(c) => router.push(`/admin/clients/${c.id}`)}
          caption="Clients"
          toolbar={toolbar}
          bulkActions={() => (
            <>
              {canExport && selectedActive.length ? (
                <Button size="sm" variant="outline" onClick={() => setExportClients(selectedActive.map((c) => ({ id: c.id, company_name: c.company_name })))}>
                  <Download aria-hidden />
                  Export {selectedActive.length}
                </Button>
              ) : null}
              {canArchive && selectedActive.length ? (
                <Button size="sm" variant="outline" onClick={() => setBulkArchiveOpen(true)}>
                  <Archive aria-hidden />
                  Archive {selectedActive.length}
                </Button>
              ) : null}
              {canArchive && selectedArchived.length ? (
                <Button size="sm" variant="outline" onClick={() => setBulkRestoreOpen(true)} disabled={!!bulkProgress}>
                  <ArchiveRestore aria-hidden />
                  Restore {selectedArchived.length}
                </Button>
              ) : null}
              {bulkProgress ? (
                <span className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
                  <Progress value={(bulkProgress.done / bulkProgress.total) * 100} className="w-24" aria-label="Restore progress" />
                  {bulkProgress.done}/{bulkProgress.total}
                </span>
              ) : null}
            </>
          )}
          empty={
            hasFilters ? (
              <EmptyState icon={Search} title="No clients match these filters" description="Try a different search or clear the filters." className="border-0" />
            ) : (
              <EmptyState
                icon={Building2}
                title="No clients yet"
                description="Create a client to generate their onboarding and infrastructure links."
                className="border-0"
                action={
                  can("clients.create") ? (
                    <Button asChild size="sm">
                      <Link href="/admin/clients/new">New client</Link>
                    </Button>
                  ) : undefined
                }
              />
            )
          }
        />
      )}

      <ConfirmDialog
        open={!!archiveTarget}
        onOpenChange={(o) => !o && setArchiveTarget(null)}
        title={`Archive ${archiveTarget?.company_name ?? "client"}?`}
        description="Archived clients are hidden from lists and their access links stop working. You can restore them later."
        destructive
        confirmLabel="Archive"
        onConfirm={() => (archiveTarget ? archiveOne(archiveTarget) : undefined)}
      />
      <ConfirmDialog
        open={!!restoreTarget}
        onOpenChange={(o) => !o && setRestoreTarget(null)}
        title={`Restore ${restoreTarget?.company_name ?? "client"}?`}
        description="The client returns to the active list."
        confirmLabel="Restore"
        onConfirm={() => (restoreTarget ? restoreOne(restoreTarget) : undefined)}
      />
      <ConfirmDialog
        open={bulkArchiveOpen}
        onOpenChange={setBulkArchiveOpen}
        title={`Archive ${selectedActive.length} client${selectedActive.length === 1 ? "" : "s"}?`}
        description="Archived clients are hidden from lists and their access links stop working. Clients you cannot archive are skipped."
        destructive
        confirmLabel="Archive"
        onConfirm={bulkArchive}
      />
      <ConfirmDialog
        open={bulkRestoreOpen}
        onOpenChange={setBulkRestoreOpen}
        title={`Restore ${selectedArchived.length} client${selectedArchived.length === 1 ? "" : "s"}?`}
        confirmLabel="Restore"
        onConfirm={() => {
          void bulkRestore();
        }}
      />

      <Dialog open={!!exportClients} onOpenChange={(o) => !o && setExportClients(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Export client data</DialogTitle>
            <DialogDescription>
              {exportClients?.length === 1 ? exportClients[0]!.company_name : `${exportClients?.length ?? 0} clients, one export each`}. Finished files appear on the{" "}
              <Link href="/admin/exports" className="underline underline-offset-4">
                Exports
              </Link>{" "}
              page.
            </DialogDescription>
          </DialogHeader>
          {exportClients ? (
            <ExportBuilder
              key={exportClients.map((c) => c.id).join(",")}
              initialClients={exportClients}
              onDone={() => {
                setExportClients(null);
                setSelection({});
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={!!revealed} onOpenChange={(o) => !o && setRevealed(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{humanize(revealed?.kind)} link</DialogTitle>
            <DialogDescription>Copy this secure link manually. Anyone with it can open the client&apos;s form. This access was logged.</DialogDescription>
          </DialogHeader>
          <Input readOnly value={revealed?.url ?? ""} aria-label="Access link URL" onFocus={(e) => e.currentTarget.select()} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Percent({ value, label }: { value: number; label: string }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="flex w-24 items-center gap-2">
      <Progress value={v} className="h-1.5" aria-label={label} />
      <span className="w-9 text-right text-xs tabular-nums">{v}%</span>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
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
