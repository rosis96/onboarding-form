"use client";

import { useQuery } from "@tanstack/react-query";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { RecordForm } from "./record-form";
import { RecordMetaLine } from "./record-meta";
import type { EntityConfig, RecordRow } from "./types";

/** Singleton entities (email-infrastructure, reply-settings) are edited with PUT, not listed in a table. */
export function SingletonForm({ config, clientId, canManage }: { config: EntityConfig; clientId: string; canManage: boolean }) {
  const query = useQuery({
    queryKey: ["client", clientId, "records", config.slug],
    queryFn: () => api.get<{ data: RecordRow | null }>(`/clients/${clientId}/records/${config.slug}`),
  });

  if (query.isLoading) return <SkeletonRows rows={5} />;
  if (query.error) return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  const record = query.data?.data ?? null;

  return (
    <Card>
      <CardContent className="space-y-4">
        {record ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <RecordMetaLine record={record} />
            <span className="text-xs text-muted-foreground">Last updated {formatDateTime(record.updated_at)}</span>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing has been saved yet. The client form fills this in, or you can enter it here.</p>
        )}
        <RecordForm key={record ? `${record.id}-${record.updated_at}` : "new"} config={config} clientId={clientId} record={record} canManage={canManage} />
      </CardContent>
    </Card>
  );
}
