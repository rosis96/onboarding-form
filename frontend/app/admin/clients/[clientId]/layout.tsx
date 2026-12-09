"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import type { Envelope } from "@/lib/api";
import { ClientProvider, clientQueryKey } from "@/components/clients/client-context";
import type { ClientDetail } from "@/components/clients/types";
import { WorkspaceHeader, WorkspaceHeaderSkeleton } from "@/components/clients/workspace-header";
import { WorkspaceTabNav } from "@/components/clients/workspace-tab-nav";
import { WorkspaceLoadError } from "@/components/clients/workspace-load-error";

export default function ClientWorkspaceLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ clientId: string }>();
  const clientId = Array.isArray(params.clientId) ? params.clientId[0]! : params.clientId;

  const query = useQuery({
    queryKey: clientQueryKey(clientId),
    queryFn: async () => (await api.get<Envelope<ClientDetail>>(`/clients/${clientId}`)).data,
    enabled: !!clientId,
    retry: (count, error) => !(error instanceof ApiError && [403, 404].includes(error.status)) && count < 2,
  });

  const { data: client, refetch } = query;
  const value = useMemo(() => (client ? { client, clientId, refetch } : null), [client, clientId, refetch]);

  if (query.isPending) {
    return (
      <div className="space-y-6">
        <WorkspaceHeaderSkeleton />
      </div>
    );
  }

  if (query.isError || !value) {
    return <WorkspaceLoadError error={query.error} clientId={clientId} onRetry={() => void refetch()} />;
  }

  return (
    <ClientProvider value={value}>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4">
          <WorkspaceHeader client={value.client} />
          <WorkspaceTabNav clientId={clientId} />
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </ClientProvider>
  );
}
