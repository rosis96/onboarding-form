"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, History } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { api, ApiError, errorMessage, type Envelope } from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/format";
import { CLIENT_STATUSES, type ClientStatus } from "@/lib/types";
import type { ClientDetail } from "@/components/clients/types";

type HistoryEntry = {
  id: number;
  scope: string;
  from_status: string | null;
  to_status: string;
  changed_by_type: string;
  changed_by_id: string | null;
  note: string | null;
  created_at: string;
};

const SELECTABLE = CLIENT_STATUSES.filter((s) => s !== "archived");

export function SettingsStatusCard({ client, canEdit, onChanged }: { client: ClientDetail; canEdit: boolean; onChanged: () => Promise<unknown> }) {
  const queryClient = useQueryClient();
  const historyKey = ["client", client.id, "status-history"];
  const history = useQuery({
    queryKey: historyKey,
    queryFn: () => api.get<Envelope<HistoryEntry[]>>(`/clients/${client.id}/status-history`).then((r) => r.data),
  });
  const [status, setStatus] = useState<ClientStatus | "">("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!status) return;
    setPending(true);
    setError(null);
    try {
      await api.patch(`/clients/${client.id}`, { status, status_note: note.trim() || null });
      toast.success("Client status updated.");
      setStatus("");
      setNote("");
      await queryClient.invalidateQueries({ queryKey: historyKey });
      await queryClient.invalidateQueries({ queryKey: ["client", client.id, "overview"] });
      await onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? (err.field("status") ?? err.field("status_note") ?? errorMessage(err)) : errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-medium">Client status</CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2">
          Current status: <StatusBadge status={client.status} />
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {canEdit ? (
          <form onSubmit={save} className="space-y-3" noValidate>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_1fr]">
              <Field data-invalid={!!error}>
                <FieldLabel htmlFor="status-select">New status</FieldLabel>
                <Select value={status} onValueChange={(v) => setStatus(v as ClientStatus)}>
                  <SelectTrigger id="status-select" className="w-full" aria-invalid={!!error}>
                    <SelectValue placeholder="Choose a status" />
                  </SelectTrigger>
                  <SelectContent>
                    {SELECTABLE.map((s) => (
                      <SelectItem key={s} value={s} disabled={s === client.status}>
                        {humanize(s)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="status-note">Reason</FieldLabel>
                <Input
                  id="status-note"
                  value={note}
                  maxLength={255}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Why is the status changing?"
                  aria-describedby="status-note-desc"
                />
              </Field>
            </div>
            <FieldDescription id="status-note-desc">
              “Ready for launch” requires every blocking readiness item to be complete. Use the archive action below to archive.
            </FieldDescription>
            {error ? <FieldError>{error}</FieldError> : null}
            <Button type="submit" disabled={!status || pending}>
              {pending ? <Spinner /> : null}
              Change status
            </Button>
          </form>
        ) : null}

        <div className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            <History className="size-4 text-muted-foreground" aria-hidden />
            Status history
          </h3>
          {history.isLoading ? (
            <SkeletonRows rows={3} />
          ) : history.isError ? (
            <QueryError error={history.error} onRetry={() => history.refetch()} />
          ) : (history.data ?? []).length === 0 ? (
            <EmptyState icon={History} title="No status changes yet" />
          ) : (
            <ol className="divide-y rounded-lg border">
              {history.data!.map((h) => (
                <li key={h.id} className="flex flex-col gap-1 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    {h.scope !== "overall" ? <span className="text-xs text-muted-foreground">{humanize(h.scope)}:</span> : null}
                    {h.from_status ? <StatusBadge status={h.from_status} /> : <span className="text-xs text-muted-foreground">Created</span>}
                    <ArrowRight className="size-3.5 text-muted-foreground" aria-label="to" />
                    <StatusBadge status={h.to_status} />
                    {h.note ? <span className="text-muted-foreground">“{h.note}”</span> : null}
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {humanize(h.changed_by_type)} · {formatDateTime(h.created_at)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
