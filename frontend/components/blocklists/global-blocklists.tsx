"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Building2, ChevronRight, Search } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, type Paginated } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { ClientSummary } from "@/lib/types";
import { useDebounced } from "@/components/records/record-manager";
import { GlobalSuppression } from "./global-suppression";

export function GlobalBlocklists() {
  const { can } = useAuth();
  const canSuppress = can("suppression.manage");
  return (
    <Tabs defaultValue={canSuppress ? "suppression" : "clients"} className="gap-4">
      <TabsList>
        <TabsTrigger value="suppression">Global suppression</TabsTrigger>
        <TabsTrigger value="clients">Client blocklists</TabsTrigger>
      </TabsList>
      <TabsContent value="suppression">
        {canSuppress ? (
          <GlobalSuppression />
        ) : (
          <Alert>
            <AlertTitle>Managed by suppression administrators</AlertTitle>
            <AlertDescription>
              The global suppression list holds opt-outs, legal requests and complaints that apply to every client. Viewing and changing it requires the &quot;Manage suppression
              rules&quot; permission. Every lead-list check already includes these rules.
            </AlertDescription>
          </Alert>
        )}
      </TabsContent>
      <TabsContent value="clients">
        <ClientLinks />
      </TabsContent>
    </Tabs>
  );
}

function ClientLinks() {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput);
  const params = { page, per_page: 25, search: search || undefined };
  const query = useQuery({
    queryKey: ["clients", params],
    queryFn: () => api.get<Paginated<ClientSummary>>("/clients", params),
    placeholderData: keepPreviousData,
  });
  const clients = query.data?.data ?? [];
  const meta = query.data?.meta;

  return (
    <section className="space-y-3" aria-label="Client blocklists">
      <p className="text-sm text-muted-foreground">Each client has its own blocklist with imports, exports and lead-list checks.</p>
      <div className="relative w-full sm:w-72">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={searchInput}
          onChange={(e) => {
            setSearchInput(e.target.value);
            setPage(1);
          }}
          placeholder="Search clients"
          aria-label="Search clients"
          className="pl-8"
        />
      </div>
      {query.isLoading ? (
        <SkeletonRows rows={5} />
      ) : query.error ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : clients.length === 0 ? (
        <EmptyState icon={Building2} title={search ? "No matching clients" : "No clients yet"} />
      ) : (
        <ul className="divide-y rounded-lg border">
          {clients.map((c) => (
            <li key={c.id}>
              <Link
                href={`/admin/clients/${c.id}/blocklists`}
                className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span>
                  <span className="font-medium">{c.company_name}</span>
                  <span className="ml-2 text-muted-foreground">{c.reference}</span>
                </span>
                <span className="flex items-center gap-1 text-muted-foreground">
                  Blocklist
                  <ChevronRight className="size-4" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {meta && meta.last_page > 1 ? (
        <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
          <span>
            Page {meta.current_page} of {meta.last_page}
          </span>
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <Button size="sm" variant="outline" disabled={page >= meta.last_page} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      ) : null}
    </section>
  );
}
