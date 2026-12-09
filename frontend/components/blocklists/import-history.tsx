"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Eye, History } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/format";
import { ImportRowsTable } from "./import-wizard";
import type { BlocklistImport } from "./types";

export function ImportHistory({ clientId }: { clientId: string }) {
  const [viewing, setViewing] = useState<BlocklistImport | null>(null);
  const query = useQuery({
    queryKey: ["client", clientId, "blocklist", "imports"],
    queryFn: () => api.get<{ data: BlocklistImport[] }>(`/clients/${clientId}/blocklist/imports`),
  });

  if (query.isLoading) return <SkeletonRows rows={4} />;
  if (query.error) return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  const imports = query.data?.data ?? [];
  if (!imports.length) return <EmptyState icon={History} title="No imports yet" description="Uploads and pasted lists appear here with their results." />;

  return (
    <>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <caption className="sr-only">Blocklist import history (latest 100)</caption>
          <TableHeader className="bg-secondary/60">
            <TableRow>
              <TableHead>Started</TableHead>
              <TableHead>Method</TableHead>
              <TableHead>File</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Rows</TableHead>
              <TableHead className="text-right">Imported</TableHead>
              <TableHead className="text-right">Invalid</TableHead>
              <TableHead className="text-right">Duplicates</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {imports.map((i) => (
              <TableRow key={i.id}>
                <TableCell className="whitespace-nowrap">{formatDateTime(i.created_at)}</TableCell>
                <TableCell>
                  {humanize(i.method)}
                  {i.created_by_type === "client" ? <span className="text-xs text-muted-foreground"> (client)</span> : null}
                </TableCell>
                <TableCell className="max-w-48 truncate">{i.original_filename ?? "—"}</TableCell>
                <TableCell>
                  <StatusBadge status={i.status} tone={i.status === "confirmed" ? "success" : i.status === "cancelled" ? "neutral" : "warning"} />
                </TableCell>
                <TableCell className="text-right tabular-nums">{i.total_rows ?? 0}</TableCell>
                <TableCell className="text-right tabular-nums">{i.imported_rows ?? 0}</TableCell>
                <TableCell className="text-right tabular-nums">{i.invalid_rows ?? 0}</TableCell>
                <TableCell className="text-right tabular-nums">{i.duplicate_rows ?? 0}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button variant="ghost" size="icon-sm" aria-label="View rows" onClick={() => setViewing(i)}>
                    <Eye aria-hidden />
                  </Button>
                  {(i.invalid_rows ?? 0) + (i.duplicate_rows ?? 0) > 0 ? (
                    <Button variant="ghost" size="icon-sm" asChild>
                      <a href={`/api/v1/clients/${clientId}/blocklist/imports/${i.id}/invalid`} download aria-label="Download invalid rows">
                        <Download aria-hidden />
                      </a>
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Import rows</DialogTitle>
            <DialogDescription>
              {viewing ? `${humanize(viewing.method)} import from ${formatDateTime(viewing.created_at)}` : null}
            </DialogDescription>
          </DialogHeader>
          {viewing ? <ImportRowsTable clientId={clientId} importId={viewing.id} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
