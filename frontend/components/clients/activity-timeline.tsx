"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { History, Info } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { SimplePager } from "@/components/clients/activity-pager";
import type { ActivityEntry } from "@/components/clients/types";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, type Paginated } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime, formatRelative, humanize } from "@/lib/format";

export const ACTION_FILTERS: { value: string; label: string }[] = [
  { value: "all", label: "All activity" },
  { value: "client.", label: "Client changes" },
  { value: "submission.", label: "Submissions & reviews" },
  { value: "clarification.", label: "Clarifications" },
  { value: "file.", label: "Files" },
  { value: "record.", label: "Records" },
  { value: "access_link.", label: "Access links" },
  { value: "readiness.", label: "Readiness" },
];

const SENSITIVE_KEY = /token|secret|password|otp|code|signature|credential/i;

/** "record.contacts.updated" -> "Contacts updated" style label. */
export function describeAction(action: string): string {
  const parts = action.split(".").filter(Boolean);
  if (parts.length === 0) return action;
  if (parts[0] === "record" && parts.length >= 3) return `${humanize(parts[1])} record ${parts.slice(2).join(" ").replace(/_/g, " ")}`;
  return humanize(parts.join(" "));
}

function summarizeValue(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string") return value.length > 80 ? `${value.slice(0, 80)}…` : value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    const items = value.filter((v) => typeof v === "string" || typeof v === "number").map(String);
    if (items.length === 0) return value.length ? `${value.length} items` : null;
    const shown = items.slice(0, 6).map((v) => humanize(v)).join(", ");
    return items.length > 6 ? `${shown} +${items.length - 6} more` : shown;
  }
  return null;
}

export function MetadataSummary({ metadata }: { metadata: Record<string, unknown> | null | undefined }) {
  if (!metadata || typeof metadata !== "object") return null;
  const entries = Object.entries(metadata)
    .filter(([k]) => !SENSITIVE_KEY.test(k))
    .map(([k, v]) => [k, summarizeValue(v)] as const)
    .filter((e): e is readonly [string, string] => e[1] !== null)
    .slice(0, 6);
  if (entries.length === 0) return null;
  return (
    <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
      {entries.map(([k, v]) => (
        <div key={k} className="flex gap-1">
          <dt>{humanize(k)}:</dt>
          <dd className="text-foreground/80">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const PER_PAGE = 30;

export function ActivityTimeline({ clientId }: { clientId: string }) {
  const { can } = useAuth();
  const useGlobal = can("audit.view");
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("all");

  const query = useQuery({
    queryKey: ["client", clientId, "activity", { page, action: useGlobal ? action : "all", global: useGlobal }],
    queryFn: () =>
      useGlobal
        ? api.get<Paginated<ActivityEntry>>("/activity", {
            client_id: clientId,
            action: action === "all" ? undefined : action,
            page,
            per_page: PER_PAGE,
          })
        : api.get<Paginated<ActivityEntry>>(`/clients/${clientId}/activity`, { page, per_page: PER_PAGE }),
    placeholderData: keepPreviousData,
  });

  const rows = query.data?.data ?? [];
  const visible = !useGlobal && action !== "all" ? rows.filter((r) => r.action.startsWith(action)) : rows;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <Label htmlFor="activity-action">Action</Label>
          <Select
            value={action}
            onValueChange={(v) => {
              setAction(v);
              setPage(1);
            }}
          >
            <SelectTrigger id="activity-action" className="w-full sm:w-60">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ACTION_FILTERS.map((f) => (
                <SelectItem key={f.value} value={f.value}>
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {!useGlobal && action !== "all" ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Info className="size-3.5" aria-hidden />
            Filtering applies to the entries on this page only.
          </p>
        ) : null}
      </div>

      {query.isLoading ? (
        <SkeletonRows rows={8} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={History}
          title="No activity"
          description={action !== "all" ? "No entries match this filter." : "Activity for this client will appear here."}
        />
      ) : (
        <ol className="relative space-y-0 border-l border-border pl-5" aria-busy={query.isFetching}>
          {visible.map((entry) => (
            <li key={entry.id} className="relative pb-5 last:pb-0">
              <span aria-hidden className="absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2 border-background bg-muted-foreground/50" />
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <p className="text-sm">
                  <span className="font-medium">{entry.actor_label || humanize(entry.actor_type)}</span>{" "}
                  <span className="text-muted-foreground">·</span> {describeAction(entry.action)}
                  {entry.resource_type ? (
                    <Badge variant="outline" className="ml-2 align-middle font-normal text-muted-foreground">
                      {humanize(entry.resource_type)}
                    </Badge>
                  ) : null}
                </p>
                <time dateTime={entry.created_at} title={formatDateTime(entry.created_at)} className="shrink-0 text-xs text-muted-foreground">
                  {formatRelative(entry.created_at)} · {formatDateTime(entry.created_at)}
                </time>
              </div>
              <p className="text-xs text-muted-foreground">
                {humanize(entry.actor_type)} · <code className="text-[11px]">{entry.action}</code>
              </p>
              <MetadataSummary metadata={entry.metadata} />
            </li>
          ))}
        </ol>
      )}

      {query.data ? (
        <SimplePager page={page} lastPage={query.data.meta.last_page} total={query.data.meta.total} onPageChange={setPage} label="entries" />
      ) : null}
    </div>
  );
}
