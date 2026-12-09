"use client";

import { useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArchiveRestore,
  Download,
  FileText,
  FolderOpen,
  Link2,
  MoreHorizontal,
  Pencil,
  Replace,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { DocumentsEditDialog } from "@/components/clients/documents-edit-dialog";
import { DocumentsLinkDialog } from "@/components/clients/documents-link-dialog";
import { FALLBACK_FILE_CATEGORIES, FILE_STATUS_LABELS, FILE_STATUSES } from "@/components/clients/documents-shared";
import { DocumentsUploadDialog } from "@/components/clients/documents-upload-dialog";
import type { FileItem } from "@/components/clients/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api, errorMessage, type Paginated } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatBytes, formatDateTime, humanize } from "@/lib/format";

type FilesResponse = Paginated<FileItem, { categories?: string[] }>;

type Pending = { kind: "archive" | "delete"; file: FileItem } | null;

export function DocumentsList({ clientId }: { clientId: string }) {
  const { can } = useAuth();
  const canManage = can("files.manage");
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(30);
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [view, setView] = useState<"active" | "archived">("active");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<FileItem | null>(null);
  const [linking, setLinking] = useState<FileItem | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<FileItem | null>(null);

  const params = {
    page,
    per_page: perPage,
    category: category === "all" ? undefined : [category],
    status: status === "all" ? undefined : [status],
    search: search || undefined,
    archived: view === "archived" || undefined,
  };
  const query = useQuery({
    queryKey: ["client", clientId, "files", params],
    queryFn: () => api.get<FilesResponse>(`/clients/${clientId}/files`, params),
    placeholderData: keepPreviousData,
  });
  const categories = query.data?.meta.categories ?? FALLBACK_FILE_CATEGORIES;
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["client", clientId, "files"] });

  const download = useMutation({
    mutationFn: (file: FileItem) => api.get<{ data: { url: string } }>(`/clients/${clientId}/files/${file.id}/url`),
    onSuccess: (res) => window.location.assign(res.data.url),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const replace = useMutation({
    mutationFn: ({ file, upload }: { file: FileItem; upload: File }) => {
      const fd = new FormData();
      fd.append("file", upload);
      return api.post(`/clients/${clientId}/files/${file.id}/replace`, fd);
    },
    onSuccess: () => {
      toast.success("File replaced. The new version will be scanned before download.");
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const restore = useMutation({
    mutationFn: (file: FileItem) => api.post(`/clients/${clientId}/files/${file.id}/restore`),
    onSuccess: () => {
      toast.success("File restored");
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const confirmPending = async () => {
    if (!pending) return;
    try {
      if (pending.kind === "archive") {
        await api.post(`/clients/${clientId}/files/${pending.file.id}/archive`);
        toast.success("File archived");
      } else {
        await api.delete(`/clients/${clientId}/files/${pending.file.id}`, { confirm: true });
        toast.success("File permanently deleted");
      }
      invalidate();
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };

  const resetPage = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPage(1);
  };

  const columns: DataTableColumn<FileItem>[] = [
    {
      id: "name",
      header: "File",
      meta: { label: "File" },
      enableHiding: false,
      cell: ({ row }) => {
        const f = row.original;
        return (
          <div className="flex min-w-0 items-center gap-2.5">
            {f.preview_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={f.preview_url} alt="" className="size-8 shrink-0 rounded border object-cover" />
            ) : (
              <span className="flex size-8 shrink-0 items-center justify-center rounded border bg-secondary">
                <FileText className="size-4 text-muted-foreground" aria-hidden />
              </span>
            )}
            <div className="min-w-0">
              <p className="max-w-[16rem] truncate text-sm font-medium" title={f.name}>
                {f.name}
              </p>
              <p className="text-xs text-muted-foreground">
                {f.extension?.toUpperCase()} · {formatBytes(f.size)}
                {f.field_key ? ` · from form field ${f.field_key}` : ""}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      id: "category",
      header: "Category",
      meta: { label: "Category" },
      cell: ({ row }) => <span className="text-sm">{humanize(row.original.category)}</span>,
    },
    {
      id: "status",
      header: "Scan",
      meta: { label: "Scan status" },
      cell: ({ row }) => <StatusBadge status={row.original.status} label={FILE_STATUS_LABELS[row.original.status]} />,
    },
    {
      id: "links",
      header: "Linked to",
      meta: { label: "Linked records" },
      cell: ({ row }) => {
        const n = row.original.links?.length ?? 0;
        return n ? <Badge variant="secondary" className="font-normal">{n} record{n === 1 ? "" : "s"}</Badge> : <span className="text-sm text-muted-foreground">—</span>;
      },
    },
    {
      id: "uploaded",
      header: "Uploaded",
      meta: { label: "Uploaded" },
      cell: ({ row }) => (
        <div className="text-sm">
          <p>{formatDateTime(row.original.created_at)}</p>
          <p className="text-xs text-muted-foreground">{row.original.uploaded_by_type === "client" ? "By client" : "By team"}</p>
        </div>
      ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      enableHiding: false,
      meta: { cellClassName: "w-24 text-right", headerClassName: "w-24" },
      cell: ({ row }) => {
        const f = row.original;
        const archived = view === "archived";
        const quarantined = f.status === "quarantined";
        return (
          <div className="flex items-center justify-end gap-1">
            {archived ? null : quarantined ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={0} className="inline-flex size-7 items-center justify-center rounded-md text-destructive" aria-label="Download blocked: file quarantined">
                    <ShieldAlert className="size-4" aria-hidden />
                  </span>
                </TooltipTrigger>
                <TooltipContent>Quarantined by the malware scan. Download is blocked.</TooltipContent>
              </Tooltip>
            ) : (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Download ${f.name}`}
                disabled={download.isPending}
                onClick={() => download.mutate(f)}
              >
                <Download aria-hidden />
              </Button>
            )}
            {canManage ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={`More actions for ${f.name}`}>
                    <MoreHorizontal aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  {archived ? (
                    <DropdownMenuItem onSelect={() => restore.mutate(f)}>
                      <ArchiveRestore aria-hidden />
                      Restore
                    </DropdownMenuItem>
                  ) : (
                    <>
                      <DropdownMenuItem onSelect={() => setEditing(f)}>
                        <Pencil aria-hidden />
                        Rename or recategorise
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setLinking(f)}>
                        <Link2 aria-hidden />
                        Related records
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => {
                          replaceTarget.current = f;
                          replaceInput.current?.click();
                        }}
                      >
                        <Replace aria-hidden />
                        Replace file
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setPending({ kind: "archive", file: f })}>
                        <Archive aria-hidden />
                        Archive
                      </DropdownMenuItem>
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => setPending({ kind: "delete", file: f })}>
                    <Trash2 aria-hidden />
                    Delete permanently
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        );
      },
    },
  ];

  const toolbar = (
    <div className="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
      <form
        role="search"
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(searchInput.trim());
          setPage(1);
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="files-search">Search</Label>
          <Input id="files-search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="File name" className="w-full sm:w-52" />
        </div>
        <Button type="submit" variant="outline" size="icon" aria-label="Search files">
          <Search aria-hidden />
        </Button>
      </form>
      <div className="grid grid-cols-3 gap-2 sm:flex">
        <div className="space-y-1.5">
          <Label htmlFor="files-category">Category</Label>
          <Select value={category} onValueChange={resetPage(setCategory)}>
            <SelectTrigger id="files-category" className="w-full sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c} value={c}>
                  {humanize(c)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="files-status">Scan status</Label>
          <Select value={status} onValueChange={resetPage(setStatus)}>
            <SelectTrigger id="files-status" className="w-full sm:w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any status</SelectItem>
              {FILE_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {FILE_STATUS_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="files-view">Showing</Label>
          <Select value={view} onValueChange={resetPage((v: string) => setView(v as "active" | "archived"))}>
            <SelectTrigger id="files-view" className="w-full sm:w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="archived">Archived</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {canManage ? (
        <div className="flex justify-end">
          <DocumentsUploadDialog clientId={clientId} categories={categories} />
        </div>
      ) : null}

      {query.isError ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <DataTable
          caption="Client files"
          columns={columns}
          data={query.data?.data ?? []}
          getRowId={(f) => f.id}
          isLoading={query.isLoading || query.isFetching}
          page={page}
          lastPage={query.data?.meta.last_page ?? 1}
          total={query.data?.meta.total}
          perPage={perPage}
          onPageChange={setPage}
          onPerPageChange={resetPage(setPerPage)}
          toolbar={toolbar}
          empty={
            <EmptyState
              icon={FolderOpen}
              title={view === "archived" ? "No archived files" : "No files"}
              description={
                search || category !== "all" || status !== "all"
                  ? "No files match these filters."
                  : view === "archived"
                    ? "Archived files appear here and can be restored."
                    : "Files uploaded by the client or your team appear here."
              }
              className="border-0"
            />
          }
        />
      )}

      <input
        ref={replaceInput}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const upload = e.target.files?.[0];
          const file = replaceTarget.current;
          e.target.value = "";
          if (upload && file) replace.mutate({ file, upload });
        }}
      />

      {editing ? <DocumentsEditDialog key={editing.id} clientId={clientId} file={editing} categories={categories} onClose={() => setEditing(null)} /> : null}
      {linking ? <DocumentsLinkDialog key={linking.id} clientId={clientId} file={linking} onClose={() => setLinking(null)} /> : null}

      <ConfirmDialog
        open={!!pending}
        onOpenChange={(v) => !v && setPending(null)}
        title={pending?.kind === "delete" ? "Delete this file permanently?" : "Archive this file?"}
        description={
          pending?.kind === "delete"
            ? `“${pending.file.name}” and its contents will be removed for good. This cannot be undone.`
            : `“${pending?.file.name ?? ""}” will move to archived files, where it can be restored.`
        }
        destructive={pending?.kind === "delete"}
        confirmLabel={pending?.kind === "delete" ? "Delete permanently" : "Archive"}
        onConfirm={confirmPending}
      />
    </div>
  );
}
