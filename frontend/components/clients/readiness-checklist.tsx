"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ListChecks } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/app/status-badge";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { api, errorMessage, type Envelope } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { humanize } from "@/lib/format";
import type { ReadinessItem, ReadinessStatus, ReadinessSummary } from "@/components/clients/types";
import { clientQueryKey } from "@/components/clients/client-context";

const STATUS_OPTIONS: { value: ReadinessStatus; label: string }[] = [
  { value: "complete", label: "Complete" },
  { value: "incomplete", label: "Incomplete" },
  { value: "blocked", label: "Blocked" },
  { value: "not_applicable", label: "Not applicable" },
];

const AUTO = "__auto";

export const readinessQueryKey = (clientId: string) => ["client", clientId, "readiness"] as const;

export function ReadinessChecklist({ clientId }: { clientId: string }) {
  const { can } = useAuth();
  const canManage = can("readiness.manage");
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: readinessQueryKey(clientId),
    queryFn: async () => (await api.get<Envelope<{ items: ReadinessItem[]; summary: ReadinessSummary }>>(`/clients/${clientId}/readiness`)).data,
  });

  const update = useMutation({
    mutationFn: ({ item, status }: { item: ReadinessItem; status: ReadinessStatus | null }) =>
      api.patch<Envelope<ReadinessItem>>(`/clients/${clientId}/readiness/${item.id}`, { status }),
    onSuccess: async (_res, { item }) => {
      toast.success(`Updated “${item.label}”`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: readinessQueryKey(clientId) }),
        queryClient.invalidateQueries({ queryKey: ["client", clientId, "overview"] }),
        queryClient.invalidateQueries({ queryKey: clientQueryKey(clientId), exact: true }),
      ]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (query.isPending) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">Campaign readiness</CardTitle>
        </CardHeader>
        <CardContent>
          <SkeletonRows rows={5} />
        </CardContent>
      </Card>
    );
  }
  if (query.isError) {
    return <QueryError error={query.error} onRetry={() => void query.refetch()} title="Could not load the readiness checklist" />;
  }

  const { items, summary } = query.data;
  const groups = new Map<string, ReadinessItem[]>();
  for (const item of items) {
    const dept = item.department ?? "general";
    groups.set(dept, [...(groups.get(dept) ?? []), item]);
  }

  return (
    <Card>
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <CardTitle className="text-base font-medium">Campaign readiness</CardTitle>
            <CardDescription>
              {summary.complete} of {summary.total} items complete · {summary.blocking_open} blocking open · {summary.optional_open} optional open
            </CardDescription>
          </div>
          <span className="text-xl font-medium tabular-nums">{summary.percent}%</span>
        </div>
        <Progress value={summary.percent} aria-label="Overall readiness" />
        {!canManage ? (
          <p className="text-xs text-muted-foreground">You can view the checklist. Changing item statuses requires the readiness management permission.</p>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-6">
        {items.length === 0 ? (
          <EmptyState icon={ListChecks} title="No readiness items" description="No checklist has been applied to this client yet." />
        ) : (
          [...groups.entries()].map(([dept, deptItems]) => {
            const deptSummary = summary.departments[dept];
            const headingId = `readiness-${dept}`;
            return (
              <section key={dept} aria-labelledby={headingId} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 id={headingId} className="text-sm font-medium">
                    {humanize(dept)}
                  </h3>
                  {deptSummary ? (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {deptSummary.complete}/{deptSummary.total} · {deptSummary.percent}%
                    </span>
                  ) : null}
                </div>
                <ul className="divide-y rounded-lg border">
                  {deptItems.map((item) => (
                    <li key={item.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm">{item.label}</span>
                          {item.is_blocking ? (
                            <span className="inline-flex items-center gap-1 text-xs text-warning">
                              <AlertTriangle className="size-3" aria-hidden />
                              Blocking
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">Optional</span>
                          )}
                        </div>
                        {item.detail ? <p className="text-xs text-muted-foreground">{item.detail}</p> : null}
                        {item.notes ? <p className="text-xs whitespace-pre-line text-muted-foreground">Note: {item.notes}</p> : null}
                        {item.manual_status ? (
                          <p className="text-xs text-muted-foreground">
                            Set manually{item.updater ? ` by ${item.updater.name}` : ""} (automatic check: {humanize(item.auto_status)})
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {canManage ? (
                          <Select
                            value={item.manual_status ?? AUTO}
                            disabled={update.isPending && update.variables?.item.id === item.id}
                            onValueChange={(v) => update.mutate({ item, status: v === AUTO ? null : (v as ReadinessStatus) })}
                          >
                            <SelectTrigger size="sm" className="w-44" aria-label={`Status for ${item.label}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={AUTO}>Automatic ({humanize(item.auto_status)})</SelectItem>
                              {STATUS_OPTIONS.map((o) => (
                                <SelectItem key={o.value} value={o.value}>
                                  {o.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : null}
                        <StatusBadge status={item.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
