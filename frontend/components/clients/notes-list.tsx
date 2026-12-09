"use client";

import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, NotebookPen, Pencil, Pin, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { SimplePager } from "@/components/clients/activity-pager";
import { NoteFormDialog } from "@/components/clients/notes-form-dialog";
import { isConflict, NOTE_DEPARTMENTS, NOTE_TYPES, toServerTimestamp } from "@/components/clients/notes-shared";
import type { InternalNote } from "@/components/clients/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { api, errorMessage, type Paginated } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime, formatRelative, humanize } from "@/lib/format";
import { cn } from "@/lib/utils";

const SORTS = {
  newest: { sort: "created_at", direction: "desc", label: "Newest first" },
  due: { sort: "due_at", direction: "asc", label: "Due date" },
  pinned: { sort: "is_pinned", direction: "desc", label: "Pinned first" },
} as const;
type SortKey = keyof typeof SORTS;

export function NotesList({ clientId }: { clientId: string }) {
  const { can } = useAuth();
  const canManage = can("notes.manage");
  const queryClient = useQueryClient();
  const [now] = useState(() => Date.now());
  const [page, setPage] = useState(1);
  const [department, setDepartment] = useState("all");
  const [type, setType] = useState("all");
  const [kind, setKind] = useState("all");
  const [sort, setSort] = useState<SortKey>("newest");
  const [trashed, setTrashed] = useState(false);
  const [editing, setEditing] = useState<InternalNote | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const params = {
    page,
    per_page: 25,
    department: department === "all" ? undefined : [department],
    type: type === "all" ? undefined : [type],
    is_task: kind === "all" ? undefined : [kind === "tasks" ? 1 : 0],
    sort: SORTS[sort].sort,
    direction: SORTS[sort].direction,
    trashed: trashed || undefined,
  };
  const listKey = ["client", clientId, "records", "notes", params] as const;
  const query = useQuery({
    queryKey: listKey,
    queryFn: () => api.get<Paginated<InternalNote>>(`/clients/${clientId}/records/notes`, params),
    placeholderData: keepPreviousData,
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["client", clientId, "records", "notes"] });

  const toggleComplete = useMutation({
    mutationFn: (note: InternalNote) =>
      api.patch(`/clients/${clientId}/records/notes/${note.id}`, { completed: !note.completed_at, updated_at: toServerTimestamp(note.updated_at) }),
    onSuccess: (_d, note) => {
      toast.success(note.completed_at ? "Task reopened" : "Task completed");
      invalidate();
    },
    onError: (e) => {
      toast.error(isConflict(e) ? "This note was changed by someone else. Reloaded the latest version." : errorMessage(e));
      invalidate();
    },
  });

  const pinToggle = useMutation({
    mutationFn: (note: InternalNote) =>
      api.patch(`/clients/${clientId}/records/notes/${note.id}`, { is_pinned: !note.is_pinned, updated_at: toServerTimestamp(note.updated_at) }),
    onSuccess: (_d, note) => {
      toast.success(note.is_pinned ? "Note unpinned" : "Note pinned");
      invalidate();
    },
    onError: (e) => {
      toast.error(isConflict(e) ? "This note was changed by someone else. Reloaded the latest version." : errorMessage(e));
      invalidate();
    },
  });

  const remove = async (note: InternalNote) => {
    try {
      await api.delete(`/clients/${clientId}/records/notes/${note.id}`);
      toast.success("Note deleted");
      invalidate();
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };
  const restore = useMutation({
    mutationFn: (note: InternalNote) => api.post(`/clients/${clientId}/records/notes/${note.id}/restore`),
    onSuccess: () => {
      toast.success("Note restored");
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const notes = [...(query.data?.data ?? [])].sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned));
  const resetPage = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <FilterSelect id="notes-department" label="Department" value={department} onChange={resetPage(setDepartment)}
            options={[["all", "All departments"], ...NOTE_DEPARTMENTS.map((d) => [d, humanize(d)] as [string, string])]} />
          <FilterSelect id="notes-type" label="Type" value={type} onChange={resetPage(setType)}
            options={[["all", "All types"], ...NOTE_TYPES.map((t) => [t, humanize(t)] as [string, string])]} />
          <FilterSelect id="notes-kind" label="Show" value={kind} onChange={resetPage(setKind)}
            options={[["all", "Notes and tasks"], ["tasks", "Tasks only"], ["notes", "Notes only"]]} />
          <FilterSelect id="notes-sort" label="Sort" value={sort} onChange={resetPage((v: string) => setSort(v as SortKey))}
            options={Object.entries(SORTS).map(([k, s]) => [k, s.label] as [string, string])} />
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <Switch id="notes-trashed" checked={trashed} onCheckedChange={resetPage(setTrashed)} />
            <Label htmlFor="notes-trashed" className="font-normal">Deleted notes</Label>
          </div>
          {canManage ? (
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus aria-hidden />
              New note
            </Button>
          ) : null}
        </div>
      </div>

      {query.isLoading ? (
        <SkeletonRows rows={5} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : notes.length === 0 ? (
        <EmptyState
          icon={NotebookPen}
          title={trashed ? "No deleted notes" : "No internal notes"}
          description={trashed ? "Deleted notes can be restored from here." : "Capture observations, instructions and follow-up tasks for your team."}
        />
      ) : (
        <ul className="space-y-3" aria-busy={query.isFetching}>
          {notes.map((note) => {
            const due = note.due_at ? new Date(note.due_at).getTime() : null;
            const overdue = note.is_task && !note.completed_at && due !== null && due < now;
            return (
              <li key={note.id}>
                <Card className={cn("gap-0 py-0", note.is_pinned && "border-foreground/25")}>
                  <CardContent className="flex gap-3 p-4">
                    {note.is_task && !trashed ? (
                      <Checkbox
                        className="mt-0.5"
                        checked={!!note.completed_at}
                        disabled={!canManage || toggleComplete.isPending}
                        onCheckedChange={() => toggleComplete.mutate(note)}
                        aria-label={note.completed_at ? `Mark "${note.title || "task"}" as not done` : `Mark "${note.title || "task"}" as done`}
                      />
                    ) : null}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {note.is_pinned ? (
                          <Badge variant="outline" className="font-normal">
                            <Pin aria-hidden className="size-3" />
                            Pinned
                          </Badge>
                        ) : null}
                        {note.title ? (
                          <h3 className={cn("text-sm font-medium", note.completed_at && "text-muted-foreground line-through")}>{note.title}</h3>
                        ) : null}
                        {note.type ? <Badge variant="secondary" className="font-normal">{humanize(note.type)}</Badge> : null}
                        {note.department ? <Badge variant="outline" className="font-normal text-muted-foreground">{humanize(note.department)}</Badge> : null}
                        {note.is_task ? (
                          note.completed_at ? (
                            <StatusBadge status="completed" label={`Done ${formatRelative(note.completed_at)}`} />
                          ) : overdue ? (
                            <StatusBadge status="blocked" label="Overdue" />
                          ) : (
                            <StatusBadge status="open" label="Open task" />
                          )
                        ) : null}
                      </div>
                      <p className={cn("text-sm whitespace-pre-wrap break-words", note.completed_at && "text-muted-foreground")}>{note.body}</p>
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>
                          {note.author?.name ?? "Unknown author"} · <time dateTime={note.created_at ?? undefined}>{formatDateTime(note.created_at)}</time>
                        </span>
                        {note.is_task && note.due_at ? (
                          <span className={cn("inline-flex items-center gap-1", overdue && "text-destructive")}>
                            <CalendarClock aria-hidden className="size-3.5" />
                            Due {formatDateTime(note.due_at)}
                          </span>
                        ) : null}
                        {note.related_section ? <span>Section: {humanize(note.related_section)}</span> : null}
                      </p>
                    </div>
                    {canManage ? (
                      <div className="flex shrink-0 items-start gap-1">
                        {trashed ? (
                          <Button variant="outline" size="sm" onClick={() => restore.mutate(note)} disabled={restore.isPending}>
                            <RotateCcw aria-hidden />
                            Restore
                          </Button>
                        ) : (
                          <>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={note.is_pinned ? "Unpin note" : "Pin note"}
                              aria-pressed={note.is_pinned}
                              onClick={() => pinToggle.mutate(note)}
                              disabled={pinToggle.isPending}
                            >
                              <Pin aria-hidden />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Edit note"
                              onClick={() => {
                                setEditing(note);
                                setFormOpen(true);
                              }}
                            >
                              <Pencil aria-hidden />
                            </Button>
                            <ConfirmDialog
                              trigger={
                                <Button variant="ghost" size="icon-sm" aria-label="Delete note">
                                  <Trash2 aria-hidden />
                                </Button>
                              }
                              title="Delete this note?"
                              description="The note will be moved to deleted notes, where it can be restored."
                              destructive
                              confirmLabel="Delete"
                              onConfirm={() => remove(note)}
                            />
                          </>
                        )}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {query.data ? <SimplePager page={page} lastPage={query.data.meta.last_page} total={query.data.meta.total} onPageChange={setPage} label="notes" /> : null}

      {canManage ? <NoteFormDialog clientId={clientId} note={editing} open={formOpen} onOpenChange={setFormOpen} /> : null}
    </div>
  );
}

function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([v, l]) => (
            <SelectItem key={v} value={v}>
              {l}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
