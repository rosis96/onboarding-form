"use client";

import { createContext, useContext } from "react";
import { useParams } from "next/navigation";
import type { ClientDetail } from "@/components/clients/types";

export type { ClientDetail } from "@/components/clients/types";

export type ClientContextValue = {
  /** The client loaded by the workspace layout (GET /clients/{id}). */
  client: ClientDetail;
  clientId: string;
  /** Refetches the client header data. Call after mutations that change client fields or status. */
  refetch: () => Promise<unknown>;
};

const ClientContext = createContext<ClientContextValue | null>(null);

/** TanStack Query key for the workspace client. Invalidate it after changing client fields. */
export const clientQueryKey = (clientId: string) => ["client", clientId] as const;

export function ClientProvider({ value, children }: { value: ClientContextValue; children: React.ReactNode }) {
  return <ClientContext.Provider value={value}>{children}</ClientContext.Provider>;
}

/** The current workspace client. Must be used inside /admin/clients/[clientId]/* pages. */
export function useClient(): ClientContextValue {
  const ctx = useContext(ClientContext);
  if (!ctx) throw new Error("useClient must be used inside the client workspace layout");
  return ctx;
}

/** The `[clientId]` route param (works anywhere under /admin/clients/[clientId]). */
export function useClientId(): string {
  const params = useParams<{ clientId: string }>();
  const raw = params?.clientId;
  return Array.isArray(raw) ? raw[0]! : (raw ?? "");
}
