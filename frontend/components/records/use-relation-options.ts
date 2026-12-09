"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Option, RelationSource } from "./types";

/** Loads options for a relation select from the same client's records (or a client-scoped path). */
export function useRelationOptions(clientId: string | undefined, relation: RelationSource | undefined) {
  const { can } = useAuth();
  const allowed = !!relation && (can(`${relation.area}.view`) || can(`${relation.area}.manage`));
  const query = useQuery({
    queryKey: ["client", clientId, "relation-options", relation?.entity ?? relation?.path],
    enabled: !!clientId && !!relation && allowed,
    staleTime: 30_000,
    queryFn: async () => {
      const path = relation!.entity ? `/clients/${clientId}/records/${relation!.entity}` : `/clients/${clientId}${relation!.path}`;
      const res = await api.get<{ data: Record<string, unknown>[] }>(path, relation!.entity ? { per_page: 100 } : undefined);
      return (res.data ?? []).map((row) => ({ value: String(row.id), label: relation!.label(row) }) satisfies Option);
    },
  });
  return { options: query.data ?? [], isLoading: query.isLoading, error: query.error, allowed };
}
