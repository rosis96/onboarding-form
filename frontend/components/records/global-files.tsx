"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FolderOpen, Search } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { api, errorMessage, type Paginated } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatBytes, formatDate, humanize } from "@/lib/format";
import type { FileSummary } from "@/lib/types";
import { useDebounced } from "./record-manager";

type GlobalFile = FileSummary & { client: { id: string; company_name: string } | null };

const ALL = "__all__";
const STATUSES = ["pending_scan", "clean", "quarantined", "scan_failed"];

export function GlobalFiles() {
  const { can } = useAuth();
  const allowed = can("files.view");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput);
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [downloading, setDownloading] = useState<string | null>(null);

  const params = { page, per_page: perPage, search: search || undefined, category: category || undefined, status: status || undefined };
  const query = useQuery({
    queryKey: ["files-global", params],
    queryFn: () => api.get<Paginated<GlobalFile, { categories: string[] }>>("/files", params),
    placeholderData: keepPreviousData,
    enabled: allowed,
  });

  if (!allowed) return <EmptyState title="Access restricted" description="You need the files.view permission to see files." />;

  const download = async (f: GlobalFile) => {
    if (!f.client) return;
    setDownloading(f.id);
    try {
      const res = await api.get<{ data: { url: string } }>(`/clients/${f.client.id}/files/${f.id}/url`);
      window.location.assign(res.data.url);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDownloading(null);
    }
  };

  const columns: DataTableColumn<GlobalFile>[] = [
    {
      id: "name",
      header: "File",
      meta: { label: "File" },
      cell: ({ row }) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{row.original.name}</div>
          <div className="text-xs text-muted-foreground">
            {row.original.extension?.toUpperCase()} · {formatBytes(row.original.size)}
          </div>
        </div>
      ),
    },
    {
      id: "client",
      header: "Client",
      meta: { label: "Client" },
      cell: ({ row }) =>
        row.original.client ? (
          <Link href={`/admin/clients/${row.original.client.id}/documents`} className="underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            {row.original.client.company_name}
          </Link>
        ) : (
          "—"
        ),
    },
    { id: "category", header: "Category", meta: { label: "Category" }, cell: ({ row }) => humanize(row.original.category) },
    { id: "status", header: "Status", meta: { label: "Status" }, cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { id: "uploaded_by", header: "Uploaded by", meta: { label: "Uploaded by" }, cell: ({ row }) => humanize(row.original.uploaded_by_type) },
    { id: "created_at", header: "Uploaded", meta: { label: "Uploaded" }, cell: ({ row }) => formatDate(row.original.created_at) },
    {
      id: "_download",
      header: () => <span className="sr-only">Download</span>,
      enableHiding: false,
      meta: { cellClassName: "w-12 text-right" },
      cell: ({ row }) => {
        const blocked = row.original.status === "quarantined";
        return (
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={blocked || !row.original.client || downloading === row.original.id}
            title={blocked ? "Quarantined files cannot be downloaded." : undefined}
            aria-label={blocked ? `${row.original.name} is quarantined and cannot be downloaded` : `Download ${row.original.name}`}
            onClick={() => download(row.original)}
          >
            {downloading === row.original.id ? <Spinner /> : <Download aria-hidden />}
          </Button>
        );
      },
    },
  ];

  if (query.error) return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  const meta = query.data?.meta;
  const categories = meta?.categories ?? [];
  const filtered = !!search || !!category || !!status;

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
      caption="Files across clients"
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
              placeholder="Search file names"
              aria-label="Search file names"
              className="pl-8"
            />
          </div>
          <Select
            value={category || ALL}
            onValueChange={(v) => {
              setCategory(v === ALL ? "" : v);
              setPage(1);
            }}
          >
            <SelectTrigger size="sm" className="w-auto min-w-36" aria-label="Filter by category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All categories</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c} value={c}>
                  {humanize(c)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {humanize(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>
      }
      empty={
        <EmptyState
          icon={FolderOpen}
          className="border-0"
          title={filtered ? "No matching files" : "No files yet"}
          description={filtered ? "Try a different search or clear the filters." : "Files uploaded by clients or your team appear here."}
        />
      }
    />
  );
}
