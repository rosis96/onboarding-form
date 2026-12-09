"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileArchive, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { api, errorMessage, type Paginated } from "@/lib/api";
import { formatBytes, formatDateTime, formatRelative, humanize } from "@/lib/format";
import { FORMAT_LABELS, type ExportFileInfo, type ExportJob } from "./types";

const isRunning = (j: ExportJob) => j.status === "queued" || j.status === "processing";
const isExpired = (j: ExportJob) => !!j.expires_at && new Date(j.expires_at).getTime() < Date.now();

/** Export history with polling while any job is still running. */
export function ExportHistory({ clientId, showClient = true }: { clientId?: string; showClient?: boolean }) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [downloading, setDownloading] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["exports", "list", { clientId, page, perPage }],
    queryFn: () => api.get<Paginated<ExportJob>>("/exports", { client_id: clientId, page, per_page: perPage }),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.data.some(isRunning) ? 3000 : false),
  });

  const download = async (job: ExportJob, file: ExportFileInfo) => {
    setDownloading(file.id);
    try {
      const res = await api.get<{ data: { url: string } }>(`/exports/${job.id}/files/${file.id}/url`);
      // Short-lived signed URL; the browser downloads it with the session cookie.
      const a = document.createElement("a");
      a.href = res.data.url;
      a.rel = "noopener";
      a.download = file.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      queryClient.invalidateQueries({ queryKey: ["exports", "list"] });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDownloading(null);
    }
  };

  const remove = async (job: ExportJob) => {
    try {
      await api.delete(`/exports/${job.id}`);
      toast.success("Export deleted.");
      queryClient.invalidateQueries({ queryKey: ["exports", "list"] });
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };

  const columns: DataTableColumn<ExportJob>[] = [
    ...(showClient
      ? [
          {
            id: "client",
            header: "Client",
            meta: { label: "Client" },
            cell: ({ row }) =>
              row.original.client ? (
                <Link href={`/admin/clients/${row.original.client.id}`} className="font-medium hover:underline">
                  {row.original.client.company_name}
                </Link>
              ) : (
                <span className="text-muted-foreground">Deleted client</span>
              ),
          } satisfies DataTableColumn<ExportJob>,
        ]
      : []),
    {
      id: "contents",
      header: "Contents",
      meta: { label: "Contents" },
      cell: ({ row }) => (
        <div className="max-w-64 text-sm">
          <p>{row.original.department ? `${humanize(row.original.department)} preset` : "Custom selection"}</p>
          <p className="truncate text-xs text-muted-foreground" title={row.original.categories.map((c) => humanize(c)).join(", ")}>
            {row.original.categories.length} categor{row.original.categories.length === 1 ? "y" : "ies"}
            {row.original.include_internal_notes ? " · notes" : ""}
            {row.original.include_attachments ? " · attachments" : ""}
          </p>
        </div>
      ),
    },
    { id: "format", header: "Format", meta: { label: "Format" }, cell: ({ row }) => FORMAT_LABELS[row.original.format] ?? row.original.format },
    {
      id: "status",
      header: "Status",
      meta: { label: "Status" },
      cell: ({ row }) => {
        const j = row.original;
        if (j.status === "completed" && isExpired(j)) return <StatusBadge status="expired" />;
        return (
          <div className="space-y-0.5">
            <StatusBadge status={j.status} />
            {j.error ? <p className="text-xs text-destructive">{j.error}</p> : null}
          </div>
        );
      },
    },
    { id: "requested_by", header: "Requested by", meta: { label: "Requested by" }, cell: ({ row }) => row.original.requested_by ?? "—" },
    {
      id: "created",
      header: "Created",
      meta: { label: "Created" },
      cell: ({ row }) => <span title={formatDateTime(row.original.created_at)}>{formatRelative(row.original.created_at)}</span>,
    },
    {
      id: "expires",
      header: "Expires",
      meta: { label: "Expires" },
      cell: ({ row }) => (row.original.expires_at ? <span className={isExpired(row.original) ? "text-muted-foreground" : ""}>{formatDateTime(row.original.expires_at)}</span> : "—"),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      enableHiding: false,
      meta: { cellClassName: "text-right" },
      cell: ({ row }) => {
        const j = row.original;
        const expired = isExpired(j);
        return (
          <div className="flex flex-wrap items-center justify-end gap-1">
            {j.status === "completed"
              ? j.files.map((f) => (
                  <Button
                    key={f.id}
                    variant="outline"
                    size="sm"
                    disabled={expired || downloading === f.id}
                    title={expired ? "This export has expired. Generate a new one." : `${f.filename} (${formatBytes(f.size)}) · downloaded ${f.download_count}×`}
                    onClick={() => download(j, f)}
                    aria-label={`Download ${f.filename}`}
                  >
                    <Download aria-hidden />
                    {formatBytes(f.size)}
                  </Button>
                ))
              : null}
            <ConfirmDialog
              title="Delete this export?"
              description="The generated file is removed permanently. This cannot be undone."
              destructive
              confirmLabel="Delete export"
              onConfirm={() => remove(j)}
              trigger={
                <Button variant="ghost" size="icon-sm" aria-label="Delete export">
                  <Trash2 />
                </Button>
              }
            />
          </div>
        );
      },
    },
  ];

  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;

  return (
    <DataTable
      columns={columns}
      data={query.data?.data ?? []}
      getRowId={(j) => j.id}
      isLoading={query.isLoading}
      page={query.data?.meta.current_page ?? page}
      lastPage={query.data?.meta.last_page ?? 1}
      total={query.data?.meta.total}
      perPage={perPage}
      onPageChange={setPage}
      onPerPageChange={(n) => {
        setPerPage(n);
        setPage(1);
      }}
      caption="Export history"
      empty={<EmptyState icon={FileArchive} title="No exports yet" description="Generated exports appear here until they expire." className="border-0" />}
    />
  );
}
